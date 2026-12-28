from __future__ import annotations

import json
import logging
import shutil
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

try:
    import cv2  # type: ignore

    CV2_AVAILABLE = True
except Exception:  # pragma: no cover
    cv2 = None  # type: ignore
    CV2_AVAILABLE = False
import numpy as np

from config import PROCESSED_DIR
from database import (
    create_session,
    get_settings,
    get_video,
    insert_detection_events,
    list_zones,
    update_session_metrics,
    update_video,
    utc_now_iso,
)
from detector import VisionDetector

logger = logging.getLogger("visiontrack.video_processor")


class VideoProcessor:
    def __init__(self, detector: VisionDetector) -> None:
        self._detector = detector
        self._active_jobs: Dict[str, threading.Thread] = {}

    def start_job(self, video_id: str) -> None:
        if video_id in self._active_jobs and self._active_jobs[video_id].is_alive():
            return
        t = threading.Thread(target=self._run_job, args=(video_id,), daemon=True)
        self._active_jobs[video_id] = t
        t.start()

    def _run_job(self, video_id: str) -> None:
        video = get_video(video_id)
        if not video:
            return

        if not CV2_AVAILABLE or cv2 is None:
            update_video(
                video_id,
                status="failed",
                error_message="OpenCV (opencv-python) is not installed in backend/.venv yet. Install backend requirements to process videos.",
            )
            return

        src_path = Path(video["original_path"])
        if not src_path.exists():
            update_video(video_id, status="failed", error_message="Source video file not found.")
            return

        settings = get_settings()
        zones = list_zones()
        model_name = str(settings.get("model_name", "yolov8n.pt"))
        conf = float(settings.get("confidence_threshold", 0.45))
        iou = float(settings.get("iou_threshold", 0.5))
        tracker_type = str(settings.get("tracker_type", "bytetrack"))
        enabled_classes = list(settings.get("enabled_classes", [])) or None
        show_boxes = bool(settings.get("show_boxes", True))
        show_labels = bool(settings.get("show_labels", True))
        show_confidence = bool(settings.get("show_confidence", True))
        show_trails = bool(settings.get("show_trails", True))
        trail_length = int(settings.get("trail_length", 24))
        show_heatmap = bool(settings.get("show_heatmap", False))
        heatmap_opacity = float(settings.get("heatmap_opacity", 0.45))
        privacy_mode = bool(settings.get("privacy_mode", False))

        session_id = video.get("session_id")
        if not session_id:
            session = create_session(
                name=f"Video: {video['filename']}",
                source_type="video",
                model_name=model_name,
                tracker_type=tracker_type,
                confidence_threshold=conf,
                is_demo=bool(video.get("is_sample")),
                video_id=video_id,
            )
            session_id = session["id"]
            update_video(video_id, session_id=session_id)

        update_video(video_id, status="processing", progress=1.0, error_message=None)

        cap = cv2.VideoCapture(str(src_path))
        if not cap.isOpened():
            update_video(video_id, status="failed", error_message="Unable to open video file. Unsupported or corrupted codec.")
            return

        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 360
        fps = float(cap.get(cv2.CAP_PROP_FPS)) or 24.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        duration_sec = total_frames / max(1.0, fps)

        update_video(
            video_id,
            width=width,
            height=height,
            fps=round(fps, 2),
            frame_count=total_frames,
            duration_seconds=round(duration_sec, 2),
        )

        out_raw_path = PROCESSED_DIR / f"{video_id}_processed_raw.mp4"
        out_final_path = PROCESSED_DIR / f"{video_id}_processed.mp4"
        overlay_json_path = PROCESSED_DIR / f"{video_id}_overlays.json"

        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(out_raw_path), fourcc, fps, (width, height))
        if not writer.isOpened():
            cap.release()
            update_video(video_id, status="failed", error_message="Failed to initialize output video encoder.")
            return

        session_key = f"video-{video_id}"
        self._detector.reset_trails(session_key)

        heatmap_grid = np.zeros((36, 64), dtype=np.float32)
        category_counts: Dict[str, int] = {}
        unique_track_ids = set()
        conf_sum = 0.0
        total_detections = 0
        timeline_data: List[Dict[str, Any]] = []
        overlay_frames: List[Dict[str, Any]] = []
        events_buffer: List[Dict[str, Any]] = []
        t_start = time.perf_counter()

        # Process every Nth frame for huge videos if needed, keeping smooth playback
        stride = 1 if total_frames <= 450 else 2
        last_detections: List[Dict[str, Any]] = []
        last_faces: List[List[float]] = []

        frame_idx = 0
        try:
            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                if frame_idx % stride == 0:
                    res = self._detector.process_frame(
                        frame,
                        session_key=session_key,
                        model_name=model_name,
                        conf=conf,
                        iou=iou,
                        tracker_type=tracker_type,
                        enabled_classes=enabled_classes,
                        zones=zones,
                        trail_length=trail_length,
                        privacy_mode=privacy_mode,
                        imgsz=640,
                        persist_track=True,
                    )
                    last_detections = res["detections"]
                    last_faces = res["face_boxes"]

                    # Accumulate stats
                    frame_conf_sum = 0.0
                    for det in last_detections:
                        total_detections += 1
                        cls_name = det["class_name"]
                        category_counts[cls_name] = category_counts.get(cls_name, 0) + 1
                        if det.get("track_id") is not None:
                            unique_track_ids.add(det["track_id"])
                        c_val = float(det["confidence"])
                        conf_sum += c_val
                        frame_conf_sum += c_val
                        cx, cy = det["center"]
                        gx = min(63, max(0, int(cx * 64)))
                        gy = min(35, max(0, int(cy * 36)))
                        heatmap_grid[gy, gx] += 1.0

                        if frame_idx % max(1, int(fps)) == 0:
                            events_buffer.append(
                                {
                                    "frame_index": frame_idx,
                                    "timestamp": utc_now_iso(),
                                    "track_id": det.get("track_id"),
                                    "class_name": cls_name,
                                    "confidence": c_val,
                                    "bbox": det["bbox"],
                                    "zone_name": det["zones"][0] if det["zones"] else None,
                                }
                            )

                    sec_mark = round(frame_idx / max(1.0, fps), 2)
                    overlay_frames.append(
                        {
                            "frame": frame_idx,
                            "time": sec_mark,
                            "detections": last_detections,
                            "face_boxes": last_faces,
                        }
                    )

                    if frame_idx % max(1, int(fps)) == 0:
                        avg_c = (frame_conf_sum / len(last_detections)) if last_detections else 0.0
                        timeline_data.append(
                            {
                                "time": f"{int(sec_mark // 60):02d}:{int(sec_mark % 60):02d}",
                                "detections": len(last_detections),
                                "activeTracks": len({d["track_id"] for d in last_detections if d.get("track_id") is not None}),
                                "avgConfidence": round(avg_c, 2),
                            }
                        )

                annotated = self._detector.draw_annotations(
                    frame,
                    last_detections,
                    face_boxes=last_faces,
                    zones=zones,
                    show_boxes=show_boxes,
                    show_labels=show_labels,
                    show_confidence=show_confidence,
                    show_trails=show_trails,
                    privacy_mode=privacy_mode,
                    heatmap_grid=heatmap_grid,
                    show_heatmap=show_heatmap,
                    heatmap_opacity=heatmap_opacity,
                )
                writer.write(annotated)

                frame_idx += 1
                if frame_idx % 8 == 0 or frame_idx == total_frames:
                    pct = min(98.0, round((frame_idx / max(1, total_frames)) * 96.0 + 1.0, 1))
                    update_video(video_id, progress=pct)

            writer.release()
            cap.release()

            # Try remuxing with ffmpeg to H.264 for universal browser <video> playback
            final_path = out_raw_path
            if shutil.which("ffmpeg"):
                try:
                    subprocess.run(
                        [
                            "ffmpeg", "-y", "-i", str(out_raw_path),
                            "-c:v", "libx264", "-preset", "fast", "-crf", "24",
                            "-movflags", "+faststart", "-pix_fmt", "yuv420p",
                            str(out_final_path),
                        ],
                        check=True,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    out_raw_path.unlink(missing_ok=True)
                    final_path = out_final_path
                except Exception:
                    shutil.move(str(out_raw_path), str(out_final_path))
                    final_path = out_final_path
            else:
                shutil.move(str(out_raw_path), str(out_final_path))
                final_path = out_final_path

            # Convert top heatmap cells for DB
            heatmap_points: List[Dict[str, float]] = []
            max_val = float(heatmap_grid.max())
            if max_val > 0:
                ys, xs = np.where(heatmap_grid > 0)
                cells = sorted(
                    ((float(heatmap_grid[y, x]) / max_val, x, y) for y, x in zip(ys, xs)),
                    reverse=True,
                )[:120]
                heatmap_points = [
                    {"x": round((x + 0.5) / 64.0, 4), "y": round((y + 0.5) / 36.0, 4), "intensity": round(v, 3)}
                    for v, x, y in cells
                ]

            overlay_payload = {
                "video_id": video_id,
                "width": width,
                "height": height,
                "fps": fps,
                "duration_seconds": duration_sec,
                "frames": overlay_frames,
                "heatmap": heatmap_points,
            }
            overlay_json_path.write_text(json.dumps(overlay_payload), encoding="utf-8")

            elapsed = max(0.01, time.perf_counter() - t_start)
            proc_fps = frame_idx / elapsed
            avg_conf = (conf_sum / total_detections) if total_detections > 0 else 0.0

            update_session_metrics(
                session_id=session_id,
                total_detections=total_detections,
                unique_tracks=len(unique_track_ids),
                avg_confidence=avg_conf,
                avg_fps=proc_fps,
                duration_seconds=duration_sec,
                category_counts=category_counts,
                timeline_data=timeline_data,
                heatmap_data=heatmap_points,
                status="completed",
                ended=True,
            )
            if events_buffer:
                insert_detection_events(session_id, events_buffer[:300])

            update_video(
                video_id,
                status="completed",
                progress=100.0,
                processed_path=str(final_path),
                overlay_json_path=str(overlay_json_path),
                completed_at=datetime.now(timezone.utc).isoformat(),
            )
            self._detector.reset_trails(session_key)
        except Exception as exc:
            logger.exception("Video processing failed for %s", video_id)
            try:
                writer.release()
                cap.release()
            except Exception:
                pass
            update_video(video_id, status="failed", error_message=str(exc))
            if session_id:
                update_session_metrics(
                    session_id=session_id,
                    total_detections=total_detections,
                    unique_tracks=len(unique_track_ids),
                    avg_confidence=(conf_sum / total_detections) if total_detections > 0 else 0.0,
                    avg_fps=0.0,
                    duration_seconds=0.0,
                    category_counts=category_counts,
                    timeline_data=timeline_data,
                    status="failed",
                    ended=True,
                )
