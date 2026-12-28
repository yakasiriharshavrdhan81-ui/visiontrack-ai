from __future__ import annotations

import base64
import csv
import io
import json
import logging
import mimetypes
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    import cv2  # type: ignore

    CV2_AVAILABLE = True
except Exception:  # pragma: no cover
    cv2 = None  # type: ignore
    CV2_AVAILABLE = False
import numpy as np
from fastapi import (
    FastAPI,
    File,
    HTTPException,
    Query,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from config import (
    AVAILABLE_MODELS,
    CATEGORY_GROUPS,
    COCO_CLASSES,
    SNAPSHOTS_DIR,
    UPLOADS_DIR,
)
from database import (
    create_session,
    create_snapshot,
    create_video_record,
    create_zone,
    delete_session,
    delete_snapshot,
    delete_zone,
    get_analytics_summary,
    get_session,
    get_session_events,
    get_settings,
    get_video,
    init_db,
    insert_detection_events,
    list_sessions,
    list_snapshots,
    list_videos,
    list_zones,
    reset_settings,
    update_session_metrics,
    update_settings,
    update_zone,
    utc_now_iso,
)
from detector import VisionDetector
from sample_generator import generate_sample_traffic_video
from video_processor import VideoProcessor

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("visiontrack.api")

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".avi", ".mov"}
SAMPLE_VIDEO_PATH = UPLOADS_DIR / "sample_traffic.mp4"

init_db()
detector = VisionDetector(model_name=str(get_settings().get("model_name", "yolov8n.pt")))
video_processor = VideoProcessor(detector)

app = FastAPI(title="VisionTrack AI API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    if not SAMPLE_VIDEO_PATH.exists():
        try:
            generate_sample_traffic_video(SAMPLE_VIDEO_PATH)
            logger.info("Generated sample traffic video at %s", SAMPLE_VIDEO_PATH)
        except Exception as exc:
            logger.warning("Could not generate sample video: %s", exc)
    # Warm up YOLO in background so API responds immediately
    detector.preload_async()


# ---------------- Pydantic Schemas ----------------


class ZoneCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    points: List[List[float]] = Field(..., min_length=3)
    color: str = "#38bdf8"
    enabled: bool = True


class ZoneUpdate(BaseModel):
    name: Optional[str] = None
    enabled: Optional[bool] = None
    color: Optional[str] = None


class SnapshotCreate(BaseModel):
    title: str = "Detection Snapshot"
    image_data_url: str
    detection_count: int = 0
    session_id: Optional[str] = None
    is_demo: bool = False
    metadata: Dict[str, Any] = Field(default_factory=dict)


class SessionFinalize(BaseModel):
    name: Optional[str] = None
    source_type: str = "demo"
    is_demo: bool = True
    total_detections: int = 0
    unique_tracks: int = 0
    avg_confidence: float = 0.0
    avg_fps: float = 0.0
    duration_seconds: float = 0.0
    category_counts: Dict[str, int] = Field(default_factory=dict)
    timeline_data: List[Dict[str, Any]] = Field(default_factory=list)
    heatmap_data: List[Dict[str, float]] = Field(default_factory=list)
    events: List[Dict[str, Any]] = Field(default_factory=list)


# ---------------- Health & Metadata ----------------


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "VisionTrack AI",
        "timestamp": utc_now_iso(),
        "detector": detector.status,
    }


@app.get("/api/models")
def get_models() -> Dict[str, Any]:
    return {
        "models": AVAILABLE_MODELS,
        "active_model": get_settings().get("model_name", "yolov8n.pt"),
        "classes": COCO_CLASSES,
        "category_groups": CATEGORY_GROUPS,
        "detector": detector.status,
    }


@app.post("/api/models/load")
def load_model(payload: Dict[str, str]) -> Dict[str, Any]:
    model_name = payload.get("model_name", "yolov8n.pt")
    if model_name not in AVAILABLE_MODELS:
        raise HTTPException(status_code=400, detail=f"Unsupported model: {model_name}")
    ok = detector.ensure_model(model_name)
    if ok:
        update_settings({"model_name": model_name})
    return {"loaded": ok, "status": detector.status}


# ---------------- Settings ----------------


@app.get("/api/settings")
def api_get_settings() -> Dict[str, Any]:
    return get_settings()


@app.put("/api/settings")
def api_update_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    saved = update_settings(updates)
    return saved


@app.post("/api/settings/reset")
def api_reset_settings() -> Dict[str, Any]:
    return reset_settings()


# ---------------- Zones ----------------


@app.get("/api/zones")
def api_list_zones() -> List[Dict[str, Any]]:
    return list_zones()


@app.post("/api/zones")
def api_create_zone(payload: ZoneCreate) -> Dict[str, Any]:
    return create_zone(payload.name, payload.points, payload.color, payload.enabled)


@app.patch("/api/zones/{zone_id}")
def api_update_zone(zone_id: str, payload: ZoneUpdate) -> Dict[str, Any]:
    updated = update_zone(zone_id, name=payload.name, enabled=payload.enabled, color=payload.color)
    if not updated:
        raise HTTPException(status_code=404, detail="Zone not found")
    return updated


@app.delete("/api/zones/{zone_id}")
def api_delete_zone(zone_id: str) -> Dict[str, bool]:
    if not delete_zone(zone_id):
        raise HTTPException(status_code=404, detail="Zone not found")
    return {"deleted": True}


# ---------------- Analytics & Sessions ----------------


@app.get("/api/analytics/summary")
def api_analytics_summary() -> Dict[str, Any]:
    return get_analytics_summary()


@app.get("/api/sessions")
def api_list_sessions(limit: int = Query(100, ge=1, le=500)) -> List[Dict[str, Any]]:
    return list_sessions(limit=limit)


@app.get("/api/sessions/{session_id}")
def api_get_session(session_id: str) -> Dict[str, Any]:
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    events = get_session_events(session_id, limit=300)
    return {**session, "events": events}


@app.post("/api/sessions/record")
def api_record_session(payload: SessionFinalize) -> Dict[str, Any]:
    settings = get_settings()
    session = create_session(
        name=payload.name or f"{payload.source_type.title()} Session",
        source_type=payload.source_type,
        model_name=str(settings.get("model_name", "yolov8n.pt")),
        tracker_type=str(settings.get("tracker_type", "bytetrack")),
        confidence_threshold=float(settings.get("confidence_threshold", 0.45)),
        is_demo=payload.is_demo,
    )
    update_session_metrics(
        session_id=session["id"],
        total_detections=payload.total_detections,
        unique_tracks=payload.unique_tracks,
        avg_confidence=payload.avg_confidence,
        avg_fps=payload.avg_fps,
        duration_seconds=payload.duration_seconds,
        category_counts=payload.category_counts,
        timeline_data=payload.timeline_data,
        heatmap_data=payload.heatmap_data,
        status="completed",
        ended=True,
    )
    if payload.events:
        insert_detection_events(session["id"], payload.events[:250])
    return get_session(session["id"])  # type: ignore[return-value]


@app.delete("/api/sessions/{session_id}")
def api_delete_session(session_id: str) -> Dict[str, bool]:
    if not delete_session(session_id):
        raise HTTPException(status_code=404, detail="Session not found")
    return {"deleted": True}


@app.get("/api/sessions/{session_id}/export")
def api_export_session(session_id: str, fmt: str = Query("json", pattern="^(json|csv)$")) -> Response:
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    events = get_session_events(session_id, limit=2000)

    if fmt == "json":
        payload = json.dumps({"session": session, "events": events}, indent=2)
        return Response(
            content=payload,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="visiontrack-{session_id}.json"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["session_id", "session_name", "frame_index", "timestamp", "track_id", "class_name", "confidence", "zone_name", "bbox"])
    for ev in events:
        writer.writerow([
            session_id,
            session["name"],
            ev["frame_index"],
            ev["timestamp"],
            ev.get("track_id", ""),
            ev["class_name"],
            ev["confidence"],
            ev.get("zone_name") or "",
            json.dumps(ev["bbox"]),
        ])
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="visiontrack-{session_id}.csv"'},
    )


# ---------------- Snapshots ----------------


@app.get("/api/snapshots")
def api_list_snapshots() -> List[Dict[str, Any]]:
    snaps = list_snapshots()
    for s in snaps:
        s["url"] = f"/api/snapshots/{s['id']}/image"
    return snaps


@app.post("/api/snapshots")
def api_create_snapshot(payload: SnapshotCreate) -> Dict[str, Any]:
    raw = payload.image_data_url
    if "," in raw:
        raw = raw.split(",", 1)[1]
    try:
        img_bytes = base64.b64decode(raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 snapshot data") from exc

    filename = f"snap_{uuid.uuid4().hex[:10]}.png"
    target = SNAPSHOTS_DIR / filename
    target.write_bytes(img_bytes)

    snap = create_snapshot(
        title=payload.title,
        filename=filename,
        detection_count=payload.detection_count,
        metadata=payload.metadata,
        session_id=payload.session_id,
        is_demo=payload.is_demo,
    )
    snap["url"] = f"/api/snapshots/{snap['id']}/image"
    return snap


@app.get("/api/snapshots/{snap_id}/image")
def api_get_snapshot_image(snap_id: str) -> FileResponse:
    snaps = list_snapshots(limit=200)
    match = next((s for s in snaps if s["id"] == snap_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    path = SNAPSHOTS_DIR / match["filename"]
    if not path.exists():
        raise HTTPException(status_code=404, detail="Snapshot image missing on disk")
    return FileResponse(str(path), media_type="image/png")


@app.delete("/api/snapshots/{snap_id}")
def api_delete_snapshot(snap_id: str) -> Dict[str, bool]:
    filename = delete_snapshot(snap_id)
    if not filename:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    (SNAPSHOTS_DIR / filename).unlink(missing_ok=True)
    return {"deleted": True}


# ---------------- Videos ----------------


@app.get("/api/videos")
def api_list_videos() -> List[Dict[str, Any]]:
    return list_videos()


@app.post("/api/videos/upload")
async def api_upload_video(file: UploadFile = File(...)) -> Dict[str, Any]:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename")
    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Supported formats: MP4, AVI, MOV.",
        )

    video_id = f"vid-{uuid.uuid4().hex[:10]}"
    safe_name = f"{video_id}{ext}"
    dest = UPLOADS_DIR / safe_name

    size = 0
    try:
        with dest.open("wb") as out:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > 300 * 1024 * 1024:
                    out.close()
                    dest.unlink(missing_ok=True)
                    raise HTTPException(status_code=413, detail="Video exceeds 300 MB limit.")
                out.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Failed to save upload: {exc}") from exc

    settings = get_settings()
    session = create_session(
        name=f"Video: {file.filename}",
        source_type="video",
        model_name=str(settings.get("model_name", "yolov8n.pt")),
        tracker_type=str(settings.get("tracker_type", "bytetrack")),
        confidence_threshold=float(settings.get("confidence_threshold", 0.45)),
        is_demo=False,
        video_id=video_id,
    )
    record = create_video_record(
        video_id=video_id,
        filename=file.filename,
        original_path=str(dest),
        content_type=file.content_type or mimetypes.guess_type(file.filename)[0] or "video/mp4",
        file_size=size,
        session_id=session["id"],
        is_sample=False,
    )
    video_processor.start_job(video_id)
    return record


@app.post("/api/videos/sample")
def api_process_sample_video() -> Dict[str, Any]:
    if not SAMPLE_VIDEO_PATH.exists():
        generate_sample_traffic_video(SAMPLE_VIDEO_PATH)

    video_id = f"vid-{uuid.uuid4().hex[:8]}"
    copy_path = UPLOADS_DIR / f"{video_id}.mp4"
    copy_path.write_bytes(SAMPLE_VIDEO_PATH.read_bytes())

    settings = get_settings()
    session = create_session(
        name="Sample Traffic Video (Demo)",
        source_type="video",
        model_name=str(settings.get("model_name", "yolov8n.pt")),
        tracker_type=str(settings.get("tracker_type", "bytetrack")),
        confidence_threshold=float(settings.get("confidence_threshold", 0.45)),
        is_demo=True,
        video_id=video_id,
    )
    record = create_video_record(
        video_id=video_id,
        filename="sample_traffic.mp4",
        original_path=str(copy_path),
        content_type="video/mp4",
        file_size=copy_path.stat().st_size,
        session_id=session["id"],
        is_sample=True,
    )
    video_processor.start_job(video_id)
    return record


@app.get("/api/videos/sample-file")
def api_get_sample_file() -> FileResponse:
    if not SAMPLE_VIDEO_PATH.exists():
        generate_sample_traffic_video(SAMPLE_VIDEO_PATH)
    return FileResponse(str(SAMPLE_VIDEO_PATH), media_type="video/mp4", filename="sample_traffic.mp4")


@app.get("/api/videos/{video_id}")
def api_get_video(video_id: str) -> Dict[str, Any]:
    vid = get_video(video_id)
    if not vid:
        raise HTTPException(status_code=404, detail="Video not found")
    session = get_session(vid["session_id"]) if vid.get("session_id") else None
    return {**vid, "session": session}


@app.get("/api/videos/{video_id}/overlays")
def api_get_video_overlays(video_id: str) -> JSONResponse:
    vid = get_video(video_id)
    if not vid or not vid.get("overlay_json_path"):
        raise HTTPException(status_code=404, detail="Overlays not ready")
    p = Path(vid["overlay_json_path"])
    if not p.exists():
        raise HTTPException(status_code=404, detail="Overlay file missing")
    return JSONResponse(json.loads(p.read_text(encoding="utf-8")))


@app.get("/api/videos/{video_id}/stream")
def api_stream_video(video_id: str, variant: str = Query("original", pattern="^(original|processed)$")) -> FileResponse:
    vid = get_video(video_id)
    if not vid:
        raise HTTPException(status_code=404, detail="Video not found")
    path_str = vid["processed_path"] if variant == "processed" else vid["original_path"]
    if not path_str or not Path(path_str).exists():
        raise HTTPException(status_code=404, detail=f"{variant} video not available")
    return FileResponse(path_str, media_type="video/mp4")


@app.get("/api/videos/{video_id}/download")
def api_download_video(video_id: str) -> FileResponse:
    vid = get_video(video_id)
    if not vid or not vid.get("processed_path"):
        raise HTTPException(status_code=404, detail="Processed video not ready")
    p = Path(vid["processed_path"])
    if not p.exists():
        raise HTTPException(status_code=404, detail="Processed file missing")
    stem = Path(vid["filename"]).stem
    return FileResponse(str(p), media_type="video/mp4", filename=f"{stem}_visiontrack.mp4")


# ---------------- Real-time WebSocket Detection ----------------


@app.websocket("/ws/detect")
async def ws_detect(websocket: WebSocket) -> None:
    await websocket.accept()
    session_id: Optional[str] = None
    session_key = f"ws-{uuid.uuid4().hex[:8]}"
    started_at = time.perf_counter()

    total_detections = 0
    unique_track_ids = set()
    category_counts: Dict[str, int] = {}
    conf_sum = 0.0
    frame_counter = 0
    fps_window: List[float] = []
    timeline_data: List[Dict[str, Any]] = []
    heatmap_grid = np.zeros((24, 40), dtype=np.float32)
    events_buffer: List[Dict[str, Any]] = []
    last_db_flush = time.perf_counter()
    last_frame_time = time.perf_counter()

    # Live per-connection config
    cfg: Dict[str, Any] = get_settings()
    zones = list_zones()

    await websocket.send_json({
        "type": "ready",
        "detector": detector.status,
        "session_key": session_key,
    })

    try:
        while True:
            raw_msg = await websocket.receive_text()
            msg = json.loads(raw_msg)
            msg_type = msg.get("type", "frame")

            if msg_type == "start":
                source_type = str(msg.get("source_type", "webcam"))
                is_demo = bool(msg.get("is_demo", False))
                name = str(msg.get("name", "Live Camera Session"))
                if msg.get("config"):
                    cfg.update(msg["config"])
                if "zones" in msg:
                    zones = msg["zones"]
                else:
                    zones = list_zones()
                detector.reset_trails(session_key)
                total_detections = 0
                unique_track_ids.clear()
                category_counts.clear()
                conf_sum = 0.0
                frame_counter = 0
                timeline_data.clear()
                heatmap_grid[:] = 0
                events_buffer.clear()
                started_at = time.perf_counter()

                session = create_session(
                    name=name,
                    source_type=source_type,
                    model_name=str(cfg.get("model_name", "yolov8n.pt")),
                    tracker_type=str(cfg.get("tracker_type", "bytetrack")),
                    confidence_threshold=float(cfg.get("confidence_threshold", 0.45)),
                    is_demo=is_demo,
                )
                session_id = session["id"]
                await websocket.send_json({"type": "session_started", "session_id": session_id})
                continue

            if msg_type == "config":
                if msg.get("config"):
                    cfg.update(msg["config"])
                if "zones" in msg:
                    zones = msg["zones"]
                await websocket.send_json({"type": "config_ack", "detector": detector.status})
                continue

            if msg_type == "stop":
                if session_id:
                    _flush_ws_session(
                        session_id, total_detections, unique_track_ids, conf_sum,
                        fps_window, started_at, category_counts, timeline_data,
                        heatmap_grid, events_buffer, ended=True,
                    )
                    await websocket.send_json({"type": "session_saved", "session_id": session_id})
                    session_id = None
                    events_buffer.clear()
                continue

            if msg_type != "frame":
                continue

            img_b64 = msg.get("image", "")
            if not img_b64:
                continue
            if "," in img_b64:
                img_b64 = img_b64.split(",", 1)[1]

            if not CV2_AVAILABLE or cv2 is None:
                await websocket.send_json({
                    "type": "detections",
                    "session_id": session_id,
                    "frame_index": frame_counter,
                    "detections": [],
                    "face_boxes": [],
                    "inference_ms": 0.0,
                    "fps": 0.0,
                    "total_detections": total_detections,
                    "unique_tracks": len(unique_track_ids),
                    "active_tracks": 0,
                    "avg_confidence": 0.0,
                    "category_counts": category_counts,
                    "timeline": timeline_data[-20:],
                    "model_loaded": False,
                    "model_error": "OpenCV + Ultralytics are not installed yet. Run pip install opencv-python ultralytics in backend/.venv.",
                })
                continue

            try:
                frame_bytes = base64.b64decode(img_b64)
                np_arr = np.frombuffer(frame_bytes, np.uint8)
                frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
                if frame is None:
                    continue
            except Exception:
                continue

            enabled_classes = cfg.get("enabled_classes")
            if isinstance(enabled_classes, list) and len(enabled_classes) == 0:
                enabled_classes = None

            result = detector.process_frame(
                frame,
                session_key=session_key,
                model_name=str(cfg.get("model_name", "yolov8n.pt")),
                conf=float(cfg.get("confidence_threshold", 0.45)),
                iou=float(cfg.get("iou_threshold", 0.5)),
                tracker_type=str(cfg.get("tracker_type", "bytetrack")),
                enabled_classes=enabled_classes,
                zones=zones,
                trail_length=int(cfg.get("trail_length", 24)),
                privacy_mode=bool(cfg.get("privacy_mode", False)),
                max_det=int(cfg.get("max_det", 50)),
                imgsz=int(cfg.get("imgsz", 640)),
                persist_track=True,
            )

            now = time.perf_counter()
            dt = max(0.001, now - last_frame_time)
            last_frame_time = now
            instant_fps = min(120.0, 1.0 / dt)
            fps_window.append(instant_fps)
            if len(fps_window) > 15:
                fps_window.pop(0)
            avg_fps = sum(fps_window) / len(fps_window)

            dets = result["detections"]
            frame_counter += 1
            frame_conf_sum = 0.0
            for d in dets:
                total_detections += 1
                cls_name = d["class_name"]
                category_counts[cls_name] = category_counts.get(cls_name, 0) + 1
                if d.get("track_id") is not None:
                    unique_track_ids.add(d["track_id"])
                c_val = float(d["confidence"])
                conf_sum += c_val
                frame_conf_sum += c_val
                cx, cy = d["center"]
                gx = min(39, max(0, int(cx * 40)))
                gy = min(23, max(0, int(cy * 24)))
                heatmap_grid[gy, gx] += 1.0
                if frame_counter % 5 == 0 and len(events_buffer) < 400:
                    events_buffer.append(
                        {
                            "frame_index": frame_counter,
                            "timestamp": utc_now_iso(),
                            "track_id": d.get("track_id"),
                            "class_name": cls_name,
                            "confidence": c_val,
                            "bbox": d["bbox"],
                            "zone_name": d["zones"][0] if d["zones"] else None,
                        }
                    )

            avg_conf_all = (conf_sum / total_detections) if total_detections > 0 else 0.0
            if frame_counter % 3 == 0:
                t_sec = int(now - started_at)
                timeline_data.append(
                    {
                        "time": f"{t_sec // 60:02d}:{t_sec % 60:02d}",
                        "detections": len(dets),
                        "activeTracks": len({d["track_id"] for d in dets if d.get("track_id") is not None}),
                        "avgConfidence": round((frame_conf_sum / len(dets)) if dets else 0.0, 2),
                    }
                )
                if len(timeline_data) > 40:
                    timeline_data.pop(0)

            if session_id and (now - last_db_flush > 4.0):
                _flush_ws_session(
                    session_id, total_detections, unique_track_ids, conf_sum,
                    fps_window, started_at, category_counts, timeline_data,
                    heatmap_grid, events_buffer, ended=False,
                )
                events_buffer.clear()
                last_db_flush = now

            await websocket.send_json(
                {
                    "type": "detections",
                    "session_id": session_id,
                    "frame_index": frame_counter,
                    "detections": dets,
                    "face_boxes": result["face_boxes"],
                    "inference_ms": result["inference_ms"],
                    "fps": round(avg_fps, 1),
                    "total_detections": total_detections,
                    "unique_tracks": len(unique_track_ids),
                    "active_tracks": len(dets),
                    "avg_confidence": round(avg_conf_all, 4),
                    "category_counts": category_counts,
                    "timeline": timeline_data[-20:],
                    "model_loaded": result["model_loaded"],
                    "model_error": result.get("model_error"),
                }
            )
    except WebSocketDisconnect:
        logger.info("WebSocket client disconnected: %s", session_key)
    except Exception as exc:
        logger.exception("WebSocket error: %s", exc)
    finally:
        if session_id:
            try:
                _flush_ws_session(
                    session_id, total_detections, unique_track_ids, conf_sum,
                    fps_window, started_at, category_counts, timeline_data,
                    heatmap_grid, events_buffer, ended=True,
                )
            except Exception:
                pass
        detector.reset_trails(session_key)


def _flush_ws_session(
    session_id: str,
    total_detections: int,
    unique_track_ids: set[int],
    conf_sum: float,
    fps_window: List[float],
    started_at: float,
    category_counts: Dict[str, int],
    timeline_data: List[Dict[str, Any]],
    heatmap_grid: np.ndarray,
    events_buffer: List[Dict[str, Any]],
    ended: bool,
) -> None:
    avg_conf = (conf_sum / total_detections) if total_detections > 0 else 0.0
    avg_fps = (sum(fps_window) / len(fps_window)) if fps_window else 0.0
    duration = max(0.0, time.perf_counter() - started_at)
    hm_points: List[Dict[str, float]] = []
    max_val = float(heatmap_grid.max())
    if max_val > 0:
        ys, xs = np.where(heatmap_grid > 0)
        cells = sorted(
            ((float(heatmap_grid[y, x]) / max_val, x, y) for y, x in zip(ys, xs)),
            reverse=True,
        )[:80]
        hm_points = [
            {"x": round((x + 0.5) / 40.0, 3), "y": round((y + 0.5) / 24.0, 3), "intensity": round(v, 3)}
            for v, x, y in cells
        ]
    update_session_metrics(
        session_id=session_id,
        total_detections=total_detections,
        unique_tracks=len(unique_track_ids),
        avg_confidence=avg_conf,
        avg_fps=avg_fps,
        duration_seconds=duration,
        category_counts=category_counts,
        timeline_data=timeline_data,
        heatmap_data=hm_points,
        status="completed" if ended else "active",
        ended=ended,
    )
    if events_buffer:
        insert_detection_events(session_id, events_buffer)
