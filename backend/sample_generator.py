from __future__ import annotations

import math
from pathlib import Path
from typing import Tuple

try:
    import cv2  # type: ignore

    CV2_AVAILABLE = True
except Exception:  # pragma: no cover
    cv2 = None  # type: ignore
    CV2_AVAILABLE = False
import numpy as np


def _draw_car(
    frame: np.ndarray,
    cx: float,
    cy: float,
    scale: float,
    body_color: Tuple[int, int, int],
    facing: int = 1,
) -> None:
    w = int(120 * scale)
    h = int(42 * scale)
    x1 = int(cx - w / 2)
    y1 = int(cy - h / 2)
    # Shadow
    cv2.ellipse(frame, (int(cx), y1 + h + 4), (int(w * 0.52), max(4, int(8 * scale))), 0, 0, 360, (32, 38, 46), -1)
    # Lower chassis
    cv2.rectangle(frame, (x1, y1 + int(h * 0.35)), (x1 + w, y1 + h), body_color, -1)
    # Cabin polygon
    cabin = np.array(
        [
            [x1 + int(w * 0.18), y1 + int(h * 0.36)],
            [x1 + int(w * 0.32), y1 - int(h * 0.18)],
            [x1 + int(w * 0.72), y1 - int(h * 0.18)],
            [x1 + int(w * 0.85), y1 + int(h * 0.36)],
        ],
        dtype=np.int32,
    )
    cv2.fillPoly(frame, [cabin], body_color)
    # Windows
    win_l = np.array(
        [
            [x1 + int(w * 0.24), y1 + int(h * 0.33)],
            [x1 + int(w * 0.35), y1 - int(h * 0.08)],
            [x1 + int(w * 0.49), y1 - int(h * 0.08)],
            [x1 + int(w * 0.49), y1 + int(h * 0.33)],
        ],
        dtype=np.int32,
    )
    win_r = np.array(
        [
            [x1 + int(w * 0.52), y1 + int(h * 0.33)],
            [x1 + int(w * 0.52), y1 - int(h * 0.08)],
            [x1 + int(w * 0.69), y1 - int(h * 0.08)],
            [x1 + int(w * 0.79), y1 + int(h * 0.33)],
        ],
        dtype=np.int32,
    )
    cv2.fillPoly(frame, [win_l], (200, 222, 240))
    cv2.fillPoly(frame, [win_r], (200, 222, 240))
    # Wheels
    wr = max(5, int(13 * scale))
    cv2.circle(frame, (x1 + int(w * 0.24), y1 + h), wr, (25, 28, 34), -1)
    cv2.circle(frame, (x1 + int(w * 0.24), y1 + h), max(2, wr // 2), (160, 170, 180), -1)
    cv2.circle(frame, (x1 + int(w * 0.76), y1 + h), wr, (25, 28, 34), -1)
    cv2.circle(frame, (x1 + int(w * 0.76), y1 + h), max(2, wr // 2), (160, 170, 180), -1)
    # Headlights
    hx = x1 + w - 4 if facing >= 0 else x1 + 4
    cv2.circle(frame, (hx, y1 + int(h * 0.6)), max(2, int(4 * scale)), (180, 245, 255), -1)


def _draw_person(
    frame: np.ndarray,
    cx: float,
    foot_y: float,
    scale: float,
    shirt_color: Tuple[int, int, int],
    phase: float,
) -> None:
    h = int(96 * scale)
    head_r = max(5, int(11 * scale))
    stride = math.sin(phase) * 9 * scale
    # Shadow
    cv2.ellipse(frame, (int(cx), int(foot_y) + 2), (int(16 * scale), max(3, int(5 * scale))), 0, 0, 360, (42, 48, 56), -1)
    # Legs
    hip_y = int(foot_y - h * 0.42)
    cv2.line(frame, (int(cx - 4 * scale), hip_y), (int(cx - 6 * scale + stride), int(foot_y)), (55, 65, 82), max(2, int(8 * scale)))
    cv2.line(frame, (int(cx + 4 * scale), hip_y), (int(cx + 6 * scale - stride), int(foot_y)), (55, 65, 82), max(2, int(8 * scale)))
    # Torso
    shoulder_y = int(foot_y - h * 0.78)
    cv2.rectangle(
        frame,
        (int(cx - 13 * scale), shoulder_y),
        (int(cx + 13 * scale), hip_y + 4),
        shirt_color,
        -1,
    )
    # Arms
    arm_swing = -stride * 0.8
    cv2.line(frame, (int(cx - 13 * scale), shoulder_y + 4), (int(cx - 18 * scale + arm_swing), hip_y - 2), shirt_color, max(2, int(6 * scale)))
    cv2.line(frame, (int(cx + 13 * scale), shoulder_y + 4), (int(cx + 18 * scale - arm_swing), hip_y - 2), shirt_color, max(2, int(6 * scale)))
    # Head
    cv2.circle(frame, (int(cx), shoulder_y - head_r - 2), head_r, (186, 206, 232), -1)


def generate_sample_traffic_video(output_path: Path, width: int = 960, height: int = 540, fps: int = 24, seconds: int = 8) -> Path:
    """Create a smooth urban street sample MP4 video for instant demo/testing."""
    if not CV2_AVAILABLE or cv2 is None:
        raise RuntimeError("OpenCV (opencv-python) is required to generate sample_traffic.mp4.")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(output_path), fourcc, float(fps), (width, height))
    if not writer.isOpened():
        raise RuntimeError(f"Could not open VideoWriter for {output_path}")

    total_frames = fps * seconds

    # Static background layer
    bg = np.zeros((height, width, 3), dtype=np.uint8)
    # Sky gradient
    for y in range(int(height * 0.52)):
        t = y / (height * 0.52)
        b = int(165 - 35 * t)
        g = int(152 - 28 * t)
        r = int(128 - 22 * t)
        bg[y, :] = (b, g, r)

    # Horizon ground & sidewalks
    cv2.rectangle(bg, (0, int(height * 0.52)), (width, height), (120, 128, 134), -1)
    # Asphalt road perspective trapezoid
    road = np.array(
        [
            [int(width * 0.36), int(height * 0.52)],
            [int(width * 0.64), int(height * 0.52)],
            [int(width * 0.94), height],
            [int(width * 0.06), height],
        ],
        dtype=np.int32,
    )
    cv2.fillPoly(bg, [road], (98, 102, 108))

    # Sidewalk curbs
    cv2.line(bg, (int(width * 0.36), int(height * 0.52)), (int(width * 0.06), height), (170, 176, 182), 4)
    cv2.line(bg, (int(width * 0.64), int(height * 0.52)), (int(width * 0.94), height), (170, 176, 182), 4)

    # Crosswalk stripes
    for i in range(6):
        cx1 = int(width * (0.24 + i * 0.09))
        cv2.rectangle(bg, (cx1, int(height * 0.72)), (cx1 + 42, int(height * 0.79)), (220, 226, 232), -1)

    # Buildings on left & right
    left_blds = [
        (0, 40, 150, 300, (108, 114, 122)),
        (135, 95, 225, 290, (124, 130, 138)),
        (215, 165, 295, 285, (140, 146, 154)),
    ]
    right_blds = [
        (width - 155, 50, width, 300, (108, 114, 122)),
        (width - 235, 110, width - 140, 290, (124, 130, 138)),
        (width - 305, 170, width - 220, 285, (140, 146, 154)),
    ]
    for x1, y1, x2, y2, col in left_blds + right_blds:
        cv2.rectangle(bg, (x1, y1), (x2, y2), col, -1)
        for wy in range(y1 + 22, y2 - 26, 44):
            for wx in range(x1 + 16, x2 - 22, 34):
                cv2.rectangle(bg, (wx, wy), (wx + 18, wy + 26), (168, 178, 190), -1)

    # Trees
    for tx, ty, tr in [(265, 270, 28), (width - 275, 265, 26)]:
        cv2.rectangle(bg, (tx - 6, ty + tr - 4), (tx + 6, ty + tr + 40), (70, 82, 92), -1)
        cv2.circle(bg, (tx, ty), tr, (78, 112, 82), -1)

    try:
        for i in range(total_frames):
            t = i / fps
            frame = bg.copy()

            # Animated dashed lane markings
            offset = (i * 4) % 60
            for d in range(6):
                y_start = int(height * 0.54) + d * 42 + int(offset * 0.7)
                y_end = y_start + 22
                if y_start < height:
                    cv2.line(frame, (width // 2, y_start), (width // 2, min(height, y_end)), (185, 212, 224), 4)

            # Moving car 1 (blue sedan)
            car1_x = 180 + (t / seconds) * 620
            car1_y = 355 + math.sin(t * 0.7) * 6
            _draw_car(frame, car1_x, car1_y, 1.05, (196, 132, 62), facing=1)

            # Moving car 2 (violet SUV going opposite)
            car2_x = width - 150 - ((t * 1.15) % seconds) / seconds * 680
            car2_y = 315
            _draw_car(frame, car2_x, car2_y, 0.78, (168, 92, 110), facing=-1)

            # Pedestrians crossing
            p1_x = 240 + t * 28
            p1_y = 420 + math.sin(t * 0.5) * 4
            _draw_person(frame, p1_x, p1_y, 0.95, (112, 148, 214), t * 6.0)

            p2_x = 710 - t * 24
            p2_y = 415
            _draw_person(frame, p2_x, p2_y, 0.92, (168, 132, 102), t * 5.4 + 1.2)

            p3_x = 110 + t * 18
            p3_y = 470
            _draw_person(frame, p3_x, p3_y, 1.12, (120, 178, 142), t * 5.8 + 2.0)

            # Subtle timestamp watermark
            cv2.putText(
                frame,
                f"SAMPLE TRAFFIC FEED  |  00:{int(t):02d}.{int((t % 1) * 100):02d}",
                (20, 34),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (235, 240, 248),
                1,
                cv2.LINE_AA,
            )

            writer.write(frame)
    finally:
        writer.release()

    return output_path
