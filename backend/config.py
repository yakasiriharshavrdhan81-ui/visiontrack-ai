from __future__ import annotations

from pathlib import Path
from typing import Dict, List

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOADS_DIR = BASE_DIR / "uploads"
PROCESSED_DIR = BASE_DIR / "processed"
SNAPSHOTS_DIR = BASE_DIR / "snapshots"
MODELS_DIR = BASE_DIR / "models"

for _d in (DATA_DIR, UPLOADS_DIR, PROCESSED_DIR, SNAPSHOTS_DIR, MODELS_DIR):
    _d.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "visiontrack.db"

AVAILABLE_MODELS: Dict[str, Dict[str, str]] = {
    "yolov8n.pt": {
        "label": "YOLOv8 Nano",
        "speed": "Fastest",
        "accuracy": "Good",
        "description": "Ultra-fast real-time model ideal for CPU & live webcam tracking.",
    },
    "yolov8s.pt": {
        "label": "YOLOv8 Small",
        "speed": "Balanced",
        "accuracy": "Better",
        "description": "Great balance between detection accuracy and real-time FPS.",
    },
    "yolov8m.pt": {
        "label": "YOLOv8 Medium",
        "speed": "Moderate",
        "accuracy": "High",
        "description": "High-accuracy model for detailed video upload analysis.",
    },
    "yolo11n.pt": {
        "label": "YOLO11 Nano",
        "speed": "Fastest",
        "accuracy": "Good+",
        "description": "Latest-generation compact YOLO architecture for real-time tracking.",
    },
}

COCO_CLASSES: List[str] = [
    "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat",
    "traffic light", "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat",
    "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack",
    "umbrella", "handbag", "tie", "suitcase", "frisbee", "skis", "snowboard", "sports ball",
    "kite", "baseball bat", "baseball glove", "skateboard", "surfboard", "tennis racket",
    "bottle", "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple",
    "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair",
    "couch", "potted plant", "bed", "dining table", "toilet", "tv", "laptop", "mouse",
    "remote", "keyboard", "cell phone", "microwave", "oven", "toaster", "sink", "refrigerator",
    "book", "clock", "vase", "scissors", "teddy bear", "hair drier", "toothbrush",
]

CATEGORY_GROUPS: Dict[str, List[str]] = {
    "People": ["person"],
    "Vehicles": ["bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat"],
    "Animals": ["bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe"],
    "Street": ["traffic light", "fire hydrant", "stop sign", "parking meter", "bench"],
    "Everyday": [
        "backpack", "umbrella", "handbag", "suitcase", "bottle", "cup", "bowl",
        "chair", "couch", "potted plant", "tv", "laptop", "mouse", "keyboard",
        "cell phone", "book", "clock", "vase", "scissors", "sports ball",
    ],
}

DEFAULT_SETTINGS: Dict[str, object] = {
    "model_name": "yolov8n.pt",
    "confidence_threshold": 0.45,
    "iou_threshold": 0.5,
    "tracker_type": "bytetrack",
    "enabled_classes": [
        "person", "bicycle", "car", "motorcycle", "bus", "truck",
        "traffic light", "stop sign", "dog", "cat", "bird",
        "backpack", "handbag", "bottle", "cup", "chair", "laptop", "cell phone",
    ],
    "show_boxes": True,
    "show_labels": True,
    "show_confidence": True,
    "show_trails": True,
    "trail_length": 24,
    "show_heatmap": False,
    "heatmap_opacity": 0.45,
    "privacy_mode": False,
    "theme": "dark",
    "max_det": 50,
    "imgsz": 640,
}

CLASS_COLORS: Dict[str, str] = {
    "person": "#34d399",
    "car": "#38bdf8",
    "bus": "#818cf8",
    "truck": "#a78bfa",
    "bicycle": "#f59e0b",
    "motorcycle": "#fb923c",
    "dog": "#f472b6",
    "cat": "#e879f9",
    "bird": "#2dd4bf",
    "traffic light": "#facc15",
    "stop sign": "#f87171",
    "backpack": "#60a5fa",
    "laptop": "#a855f7",
    "cell phone": "#22d3ee",
    "bottle": "#4ade80",
    "cup": "#fbbf24",
    "chair": "#94a3b8",
}


def get_class_color(class_name: str) -> str:
    if class_name in CLASS_COLORS:
        return CLASS_COLORS[class_name]
    palette = ["#38bdf8", "#818cf8", "#34d399", "#a78bfa", "#f472b6", "#fbbf24", "#2dd4bf", "#fb923c"]
    idx = sum(ord(ch) for ch in class_name) % len(palette)
    return palette[idx]
