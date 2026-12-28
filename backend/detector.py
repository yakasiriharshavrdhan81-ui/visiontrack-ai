from __future__ import annotations

import logging
import threading
import time
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple

logger = logging.getLogger("visiontrack.detector")

try:
    import cv2  # type: ignore

    CV2_AVAILABLE = True
except Exception as exc:  # pragma: no cover
    cv2 = None  # type: ignore
    CV2_AVAILABLE = False
    logger.warning("OpenCV (cv2) unavailable: %s", exc)
import numpy as np

from config import MODELS_DIR, get_class_color

try:
    from ultralytics import YOLO  # type: ignore

    ULTRALYTICS_AVAILABLE = True
except Exception as exc:  # pragma: no cover
    YOLO = None
    ULTRALYTICS_AVAILABLE = False
    logger.warning("Ultralytics YOLO unavailable: %s", exc)


def point_in_polygon(x: float, y: float, polygon: List[List[float]]) -> bool:
    if len(polygon) < 3:
        return False
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        intersects = ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi)
        if intersects:
            inside = not inside
        j = i
    return inside


def hex_to_bgr(hex_color: str) -> Tuple[int, int, int]:
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return (248, 189, 56)
    return (int(h[4:6], 16), int(h[2:4], 16), int(h[0:2], 16))


class VisionDetector:
    """Thread-safe YOLO + ByteTrack detector with trails, zones, heatmap, and face blur."""

    def __init__(self, model_name: str = "yolov8n.pt") -> None:
        self._lock = threading.Lock()
        self._model_name = model_name
        self._model: Any = None
        self._model_loaded = False
        self._model_loading = False
        self._model_error: Optional[str] = None
        self._face_cascade = self._load_face_cascade()

        # Per-session trail tracking: session_key -> track_id -> deque[(nx, ny)]
        self._trails: Dict[str, Dict[int, Deque[Tuple[float, float]]]] = {}
        # Lightweight fallback tracker for when ultralytics tracker isn't active
        self._next_fallback_id = 1
        self._last_centroids: Dict[str, Dict[int, Tuple[float, float, str, float]]] = {}

    @staticmethod
    def _load_face_cascade() -> Any:
        if not CV2_AVAILABLE or cv2 is None:
            return None
        try:
            cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            cascade = cv2.CascadeClassifier(cascade_path)
            return cascade if not cascade.empty() else None
        except Exception:
            return None

    @property
    def status(self) -> Dict[str, Any]:
        return {
            "opencv_available": CV2_AVAILABLE,
            "ultralytics_available": ULTRALYTICS_AVAILABLE,
            "model_name": self._model_name,
            "model_loaded": self._model_loaded,
            "model_loading": self._model_loading,
            "model_error": self._model_error,
            "face_blur_available": self._face_cascade is not None,
        }

    def ensure_model(self, model_name: Optional[str] = None) -> bool:
        target = model_name or self._model_name
        if not CV2_AVAILABLE:
            self._model_error = "OpenCV (opencv-python) is not installed yet in backend/.venv."
            return False
        if not ULTRALYTICS_AVAILABLE:
            self._model_error = "Ultralytics package is not installed in the backend environment."
            return False

        with self._lock:
            if self._model is not None and self._model_name == target and self._model_loaded:
                return True
            self._model_loading = True
            self._model_error = None
            try:
                model_path = MODELS_DIR / target
                load_arg = str(model_path) if model_path.exists() else target
                logger.info("Loading YOLO model: %s", load_arg)
                model = YOLO(load_arg)
                self._model = model
                self._model_name = target
                self._model_loaded = True
                return True
            except Exception as exc:
                self._model_error = str(exc)
                self._model_loaded = False
                logger.exception("Failed to load YOLO model %s", target)
                return False
            finally:
                self._model_loading = False

    def preload_async(self) -> None:
        thread = threading.Thread(target=self.ensure_model, daemon=True)
        thread.start()

    def reset_trails(self, session_key: str) -> None:
        self._trails.pop(session_key, None)
        self._last_centroids.pop(session_key, None)

    def detect_faces(self, frame_bgr: np.ndarray) -> List[List[float]]:
        if not CV2_AVAILABLE or cv2 is None or self._face_cascade is None:
            return []
        h, w = frame_bgr.shape[:2]
        scale = 1.0
        max_dim = max(h, w)
        small = frame_bgr
        if max_dim > 640:
            scale = 640.0 / max_dim
            small = cv2.resize(frame_bgr, (int(w * scale), int(h * scale)))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        faces = self._face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.15,
            minNeighbors=4,
            minSize=(22, 22),
        )
        boxes: List[List[float]] = []
        for (fx, fy, fw, fh) in faces:
            x1 = max(0.0, (fx / scale) / w)
            y1 = max(0.0, (fy / scale) / h)
            x2 = min(1.0, ((fx + fw) / scale) / w)
            y2 = min(1.0, ((fy + fh) / scale) / h)
            boxes.append([round(x1, 4), round(y1, 4), round(x2, 4), round(y2, 4)])
        return boxes

    def blur_regions(self, frame_bgr: np.ndarray, norm_boxes: List[List[float]]) -> np.ndarray:
        if not CV2_AVAILABLE or cv2 is None:
            return frame_bgr
        h, w = frame_bgr.shape[:2]
        for box in norm_boxes:
            x1 = max(0, int(box[0] * w))
            y1 = max(0, int(box[1] * h))
            x2 = min(w, int(box[2] * w))
            y2 = min(h, int(box[3] * h))
            if x2 - x1 > 4 and y2 - y1 > 4:
                roi = frame_bgr[y1:y2, x1:x2]
                k = max(15, ((min(roi.shape[0], roi.shape[1]) // 2) | 1))
                frame_bgr[y1:y2, x1:x2] = cv2.GaussianBlur(roi, (k, k), 0)
        return frame_bgr

    def _assign_fallback_id(self, session_key: str, cx: float, cy: float, cls_name: str) -> int:
        now = time.time()
        store = self._last_centroids.setdefault(session_key, {})
        # Remove stale tracks > 2.5s
        stale = [tid for tid, (_, _, _, ts) in store.items() if now - ts > 2.5]
        for tid in stale:
            store.pop(tid, None)

        best_id: Optional[int] = None
        best_dist = 0.14
        for tid, (px, py, pcls, _) in store.items():
            if pcls != cls_name:
                continue
            dist = float(np.hypot(cx - px, cy - py))
            if dist < best_dist:
                best_dist = dist
                best_id = tid

        if best_id is None:
            best_id = self._next_fallback_id
            self._next_fallback_id += 1
        store[best_id] = (cx, cy, cls_name, now)
        return best_id

    def process_frame(
        self,
        frame_bgr: np.ndarray,
        *,
        session_key: str = "default",
        model_name: str = "yolov8n.pt",
        conf: float = 0.45,
        iou: float = 0.5,
        tracker_type: str = "bytetrack",
        enabled_classes: Optional[List[str]] = None,
        zones: Optional[List[Dict[str, Any]]] = None,
        trail_length: int = 24,
        privacy_mode: bool = False,
        max_det: int = 50,
        imgsz: int = 640,
        persist_track: bool = True,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        h, w = frame_bgr.shape[:2]

        loaded = self.ensure_model(model_name)
        detections: List[Dict[str, Any]] = []
        face_boxes: List[List[float]] = []

        if privacy_mode:
            face_boxes = self.detect_faces(frame_bgr)

        if not loaded or self._model is None:
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            return {
                "detections": [],
                "face_boxes": face_boxes,
                "inference_ms": round(elapsed_ms, 2),
                "width": w,
                "height": h,
                "model_loaded": False,
                "model_error": self._model_error,
            }

        enabled_set = set(c.lower() for c in enabled_classes) if enabled_classes else None
        tracker_cfg = "bytetrack.yaml" if tracker_type == "bytetrack" else "botsort.yaml"

        with self._lock:
            if persist_track:
                results = self._model.track(
                    frame_bgr,
                    conf=max(0.05, min(0.99, float(conf))),
                    iou=max(0.1, min(0.95, float(iou))),
                    persist=True,
                    tracker=tracker_cfg,
                    max_det=max_det,
                    imgsz=imgsz,
                    verbose=False,
                )
            else:
                results = self._model.predict(
                    frame_bgr,
                    conf=max(0.05, min(0.99, float(conf))),
                    iou=max(0.1, min(0.95, float(iou))),
                    max_det=max_det,
                    imgsz=imgsz,
                    verbose=False,
                )

        trails_store = self._trails.setdefault(session_key, {})

        if results and len(results) > 0:
            r = results[0]
            boxes = r.boxes
            if boxes is not None and len(boxes) > 0:
                xyxy_list = boxes.xyxy.cpu().numpy()
                conf_list = boxes.conf.cpu().numpy()
                cls_list = boxes.cls.cpu().numpy().astype(int)
                id_list = boxes.id.cpu().numpy().astype(int) if boxes.id is not None else None
                names = r.names

                for idx in range(len(xyxy_list)):
                    cls_id = int(cls_list[idx])
                    cls_name = str(names.get(cls_id, f"class_{cls_id}")).lower()
                    if enabled_set is not None and cls_name not in enabled_set:
                        continue

                    score = float(conf_list[idx])
                    x1, y1, x2, y2 = xyxy_list[idx]
                    nx1 = max(0.0, min(1.0, float(x1) / w))
                    ny1 = max(0.0, min(1.0, float(y1) / h))
                    nx2 = max(0.0, min(1.0, float(x2) / w))
                    ny2 = max(0.0, min(1.0, float(y2) / h))
                    cx = (nx1 + nx2) / 2.0
                    cy = (ny1 + ny2) / 2.0

                    if id_list is not None:
                        track_id = int(id_list[idx])
                    else:
                        track_id = self._assign_fallback_id(session_key, cx, cy, cls_name)

                    # Update trail
                    trail_q = trails_store.setdefault(track_id, deque(maxlen=max(4, trail_length)))
                    trail_q.append((round(cx, 4), round(cy, 4)))

                    # Check detection zones
                    zone_hits: List[str] = []
                    if zones:
                        for z in zones:
                            if not z.get("enabled", True):
                                continue
                            pts = z.get("points", [])
                            if point_in_polygon(cx, cy, pts) or point_in_polygon(cx, ny2, pts):
                                zone_hits.append(str(z.get("name", "Zone")))

                    # Fallback head-region blur for privacy mode when person is detected
                    if privacy_mode and cls_name == "person" and not face_boxes:
                        ph = ny2 - ny1
                        pw = nx2 - nx1
                        fx1 = round(nx1 + pw * 0.22, 4)
                        fx2 = round(nx2 - pw * 0.22, 4)
                        fy1 = round(ny1, 4)
                        fy2 = round(min(ny2, ny1 + ph * 0.24), 4)
                        face_boxes.append([fx1, fy1, fx2, fy2])

                    detections.append(
                        {
                            "track_id": track_id,
                            "class_name": cls_name,
                            "confidence": round(score, 4),
                            "bbox": [round(nx1, 4), round(ny1, 4), round(nx2, 4), round(ny2, 4)],
                            "color": get_class_color(cls_name),
                            "center": [round(cx, 4), round(cy, 4)],
                            "trail": list(trail_q)[-trail_length:],
                            "zones": zone_hits,
                        }
                    )

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "detections": detections,
            "face_boxes": face_boxes,
            "inference_ms": round(elapsed_ms, 2),
            "width": w,
            "height": h,
            "model_loaded": True,
            "model_name": self._model_name,
            "model_error": None,
        }

    def draw_annotations(
        self,
        frame_bgr: np.ndarray,
        detections: List[Dict[str, Any]],
        *,
        face_boxes: Optional[List[List[float]]] = None,
        zones: Optional[List[Dict[str, Any]]] = None,
        show_boxes: bool = True,
        show_labels: bool = True,
        show_confidence: bool = True,
        show_trails: bool = True,
        privacy_mode: bool = False,
        heatmap_grid: Optional[np.ndarray] = None,
        show_heatmap: bool = False,
        heatmap_opacity: float = 0.45,
    ) -> np.ndarray:
        if not CV2_AVAILABLE or cv2 is None:
            return frame_bgr
        canvas = frame_bgr.copy()
        h, w = canvas.shape[:2]

        if privacy_mode and face_boxes:
            canvas = self.blur_regions(canvas, face_boxes)

        if show_heatmap and heatmap_grid is not None and heatmap_grid.max() > 0:
            norm = (heatmap_grid / heatmap_grid.max() * 255).astype(np.uint8)
            resized = cv2.resize(norm, (w, h), interpolation=cv2.INTER_CUBIC)
            colored = cv2.applyColorMap(resized, cv2.COLORMAP_TURBO)
            mask = (resized > 18).astype(np.float32)[..., None] * float(heatmap_opacity)
            canvas = (canvas.astype(np.float32) * (1 - mask) + colored.astype(np.float32) * mask).astype(np.uint8)

        if zones:
            overlay = canvas.copy()
            for z in zones:
                if not z.get("enabled", True):
                    continue
                pts = z.get("points", [])
                if len(pts) < 3:
                    continue
                arr = np.array([[int(p[0] * w), int(p[1] * h)] for p in pts], dtype=np.int32)
                color = hex_to_bgr(z.get("color", "#38bdf8"))
                cv2.fillPoly(overlay, [arr], color)
                cv2.polylines(canvas, [arr], True, color, 2, cv2.LINE_AA)
                cv2.putText(
                    canvas,
                    z.get("name", "Zone"),
                    (int(arr[0][0]) + 6, max(20, int(arr[0][1]) + 20)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    color,
                    2,
                    cv2.LINE_AA,
                )
            cv2.addWeighted(overlay, 0.14, canvas, 0.86, 0, canvas)

        for det in detections:
            color = hex_to_bgr(det.get("color", "#38bdf8"))
            x1 = int(det["bbox"][0] * w)
            y1 = int(det["bbox"][1] * h)
            x2 = int(det["bbox"][2] * w)
            y2 = int(det["bbox"][3] * h)

            if show_trails and det.get("trail"):
                trail = det["trail"]
                if len(trail) >= 2:
                    for i in range(1, len(trail)):
                        p1 = (int(trail[i - 1][0] * w), int(trail[i - 1][1] * h))
                        p2 = (int(trail[i][0] * w), int(trail[i][1] * h))
                        thickness = max(1, int(3 * (i / len(trail))))
                        cv2.line(canvas, p1, p2, color, thickness, cv2.LINE_AA)

            if show_boxes:
                cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2, cv2.LINE_AA)

            if show_labels:
                label = det["class_name"].title()
                if det.get("track_id") is not None:
                    label += f" #{det['track_id']:02d}"
                if show_confidence:
                    label += f" {int(round(det['confidence'] * 100))}%"
                (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
                ly = max(th + 8, y1)
                cv2.rectangle(canvas, (x1, ly - th - 10), (x1 + tw + 12, ly), color, -1)
                cv2.putText(
                    canvas,
                    label,
                    (x1 + 6, ly - 5),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    (10, 14, 24),
                    2,
                    cv2.LINE_AA,
                )

        return canvas
