from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterator, List, Optional

from config import DB_PATH, DEFAULT_SETTINGS

_db_lock = threading.Lock()


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db() -> None:
    with _db_lock, get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                source_type TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                is_demo INTEGER NOT NULL DEFAULT 0,
                model_name TEXT NOT NULL DEFAULT 'yolov8n.pt',
                tracker_type TEXT NOT NULL DEFAULT 'bytetrack',
                confidence_threshold REAL NOT NULL DEFAULT 0.45,
                total_detections INTEGER NOT NULL DEFAULT 0,
                unique_tracks INTEGER NOT NULL DEFAULT 0,
                avg_confidence REAL NOT NULL DEFAULT 0.0,
                avg_fps REAL NOT NULL DEFAULT 0.0,
                duration_seconds REAL NOT NULL DEFAULT 0.0,
                category_counts TEXT NOT NULL DEFAULT '{}',
                timeline_data TEXT NOT NULL DEFAULT '[]',
                heatmap_data TEXT NOT NULL DEFAULT '[]',
                video_id TEXT,
                created_at TEXT NOT NULL,
                ended_at TEXT
            );

            CREATE TABLE IF NOT EXISTS detection_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                frame_index INTEGER NOT NULL DEFAULT 0,
                timestamp TEXT NOT NULL,
                track_id INTEGER,
                class_name TEXT NOT NULL,
                confidence REAL NOT NULL,
                bbox TEXT NOT NULL,
                zone_name TEXT,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_detection_events_session
                ON detection_events(session_id);

            CREATE TABLE IF NOT EXISTS videos (
                id TEXT PRIMARY KEY,
                session_id TEXT,
                filename TEXT NOT NULL,
                original_path TEXT NOT NULL,
                processed_path TEXT,
                overlay_json_path TEXT,
                content_type TEXT,
                status TEXT NOT NULL DEFAULT 'uploaded',
                progress REAL NOT NULL DEFAULT 0.0,
                error_message TEXT,
                width INTEGER DEFAULT 0,
                height INTEGER DEFAULT 0,
                fps REAL DEFAULT 0.0,
                frame_count INTEGER DEFAULT 0,
                duration_seconds REAL DEFAULT 0.0,
                file_size INTEGER DEFAULT 0,
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                completed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS snapshots (
                id TEXT PRIMARY KEY,
                session_id TEXT,
                title TEXT NOT NULL,
                filename TEXT NOT NULL,
                detection_count INTEGER NOT NULL DEFAULT 0,
                metadata TEXT NOT NULL DEFAULT '{}',
                is_demo INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS zones (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                points TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT '#38bdf8',
                enabled INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )

        # Ensure default settings exist
        existing_settings = conn.execute("SELECT COUNT(*) AS c FROM settings").fetchone()["c"]
        if existing_settings == 0:
            now = utc_now_iso()
            for key, value in DEFAULT_SETTINGS.items():
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                    (key, json.dumps(value), now),
                )

        # Seed realistic demo sessions so Analytics & History are rich immediately
        existing_sessions = conn.execute("SELECT COUNT(*) AS c FROM sessions").fetchone()["c"]
        if existing_sessions == 0:
            _seed_demo_data(conn)


def _seed_demo_data(conn: sqlite3.Connection) -> None:
    now = datetime.now(timezone.utc)

    demo_sessions = [
        {
            "id": "demo-urban-crosswalk",
            "name": "Urban Crosswalk Monitoring (Demo)",
            "source_type": "demo",
            "status": "completed",
            "is_demo": 1,
            "model_name": "yolov8n.pt",
            "tracker_type": "bytetrack",
            "confidence_threshold": 0.45,
            "total_detections": 184,
            "unique_tracks": 26,
            "avg_confidence": 0.91,
            "avg_fps": 28.4,
            "duration_seconds": 95.0,
            "category_counts": {
                "person": 72,
                "car": 64,
                "bus": 14,
                "bicycle": 18,
                "dog": 9,
                "traffic light": 7,
            },
            "created_at": (now - timedelta(hours=3)).isoformat(),
            "ended_at": (now - timedelta(hours=2, minutes=58)).isoformat(),
        },
        {
            "id": "demo-parking-entry",
            "name": "Parking Lot Gate Feed (Demo)",
            "source_type": "demo",
            "status": "completed",
            "is_demo": 1,
            "model_name": "yolov8s.pt",
            "tracker_type": "bytetrack",
            "confidence_threshold": 0.50,
            "total_detections": 142,
            "unique_tracks": 19,
            "avg_confidence": 0.89,
            "avg_fps": 22.1,
            "duration_seconds": 120.0,
            "category_counts": {
                "car": 81,
                "person": 34,
                "truck": 12,
                "motorcycle": 9,
                "stop sign": 6,
            },
            "created_at": (now - timedelta(days=1, hours=2)).isoformat(),
            "ended_at": (now - timedelta(days=1, hours=1, minutes=58)).isoformat(),
        },
    ]

    for s in demo_sessions:
        timeline = []
        base_t = datetime.fromisoformat(s["created_at"])
        for i in range(16):
            t_label = (base_t + timedelta(seconds=i * 6)).strftime("%H:%M:%S")
            timeline.append(
                {
                    "time": t_label,
                    "detections": 6 + ((i * 5 + s["unique_tracks"]) % 14),
                    "activeTracks": 2 + ((i * 3) % 6),
                    "avgConfidence": round(0.84 + ((i * 7) % 13) / 100.0, 2),
                }
            )
        heatmap = [
            {"x": 0.28, "y": 0.56, "intensity": 0.82},
            {"x": 0.52, "y": 0.64, "intensity": 0.94},
            {"x": 0.72, "y": 0.55, "intensity": 0.76},
            {"x": 0.36, "y": 0.60, "intensity": 0.58},
            {"x": 0.62, "y": 0.62, "intensity": 0.65},
            {"x": 0.45, "y": 0.52, "intensity": 0.42},
        ]
        conn.execute(
            """
            INSERT INTO sessions (
                id, name, source_type, status, is_demo, model_name, tracker_type,
                confidence_threshold, total_detections, unique_tracks, avg_confidence,
                avg_fps, duration_seconds, category_counts, timeline_data, heatmap_data,
                created_at, ended_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                s["id"],
                s["name"],
                s["source_type"],
                s["status"],
                s["is_demo"],
                s["model_name"],
                s["tracker_type"],
                s["confidence_threshold"],
                s["total_detections"],
                s["unique_tracks"],
                s["avg_confidence"],
                s["avg_fps"],
                s["duration_seconds"],
                json.dumps(s["category_counts"]),
                json.dumps(timeline),
                json.dumps(heatmap),
                s["created_at"],
                s["ended_at"],
            ),
        )

        # Seed representative detection events for CSV/JSON export
        sample_classes = list(s["category_counts"].keys())
        for idx in range(28):
            cls_name = sample_classes[idx % len(sample_classes)]
            bx = round(0.12 + (idx * 0.09) % 0.65, 3)
            by = round(0.42 + (idx * 0.06) % 0.3, 3)
            conn.execute(
                """
                INSERT INTO detection_events (
                    session_id, frame_index, timestamp, track_id, class_name, confidence, bbox, zone_name
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    s["id"],
                    idx * 10,
                    (base_t + timedelta(seconds=idx * 3)).isoformat(),
                    1 + (idx % s["unique_tracks"]),
                    cls_name,
                    round(0.81 + (idx % 17) * 0.01, 2),
                    json.dumps([bx, by, round(bx + 0.11, 3), round(by + 0.18, 3)]),
                    "Crosswalk Zone" if idx % 3 == 0 else None,
                ),
            )

    # Seed one default detection zone
    conn.execute(
        """
        INSERT INTO zones (id, name, points, color, enabled, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            "zone-crosswalk",
            "Crosswalk Zone",
            json.dumps([[0.18, 0.45], [0.82, 0.45], [0.92, 0.88], [0.08, 0.88]]),
            "#38bdf8",
            1,
            now.isoformat(),
        ),
    )


def get_settings() -> Dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    result = dict(DEFAULT_SETTINGS)
    for row in rows:
        try:
            result[row["key"]] = json.loads(row["value"])
        except json.JSONDecodeError:
            result[row["key"]] = row["value"]
    return result


def update_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    now = utc_now_iso()
    with _db_lock, get_conn() as conn:
        for key, value in updates.items():
            if key in DEFAULT_SETTINGS:
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                    (key, json.dumps(value), now),
                )
    return get_settings()


def reset_settings() -> Dict[str, Any]:
    now = utc_now_iso()
    with _db_lock, get_conn() as conn:
        conn.execute("DELETE FROM settings")
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                (key, json.dumps(value), now),
            )
    return get_settings()


def create_session(
    name: str,
    source_type: str,
    model_name: str = "yolov8n.pt",
    tracker_type: str = "bytetrack",
    confidence_threshold: float = 0.45,
    is_demo: bool = False,
    video_id: Optional[str] = None,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    sid = session_id or f"sess-{uuid.uuid4().hex[:10]}"
    now = utc_now_iso()
    with _db_lock, get_conn() as conn:
        conn.execute(
            """
            INSERT INTO sessions (
                id, name, source_type, status, is_demo, model_name, tracker_type,
                confidence_threshold, video_id, created_at
            ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)
            """,
            (sid, name, source_type, 1 if is_demo else 0, model_name, tracker_type, confidence_threshold, video_id, now),
        )
    return get_session(sid)  # type: ignore[return-value]


def _row_to_session(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["is_demo"] = bool(d["is_demo"])
    for field, default in (("category_counts", {}), ("timeline_data", []), ("heatmap_data", [])):
        try:
            d[field] = json.loads(d[field]) if d[field] else default
        except json.JSONDecodeError:
            d[field] = default
    return d


def get_session(session_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    return _row_to_session(row) if row else None


def list_sessions(limit: int = 100) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM sessions ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [_row_to_session(r) for r in rows]


def update_session_metrics(
    session_id: str,
    total_detections: int,
    unique_tracks: int,
    avg_confidence: float,
    avg_fps: float,
    duration_seconds: float,
    category_counts: Dict[str, int],
    timeline_data: List[Dict[str, Any]],
    heatmap_data: Optional[List[Dict[str, float]]] = None,
    status: Optional[str] = None,
    ended: bool = False,
) -> None:
    with _db_lock, get_conn() as conn:
        if heatmap_data is not None:
            conn.execute(
                """
                UPDATE sessions
                SET total_detections = ?, unique_tracks = ?, avg_confidence = ?, avg_fps = ?,
                    duration_seconds = ?, category_counts = ?, timeline_data = ?, heatmap_data = ?,
                    status = COALESCE(?, status), ended_at = CASE WHEN ? THEN ? ELSE ended_at END
                WHERE id = ?
                """,
                (
                    total_detections,
                    unique_tracks,
                    round(avg_confidence, 4),
                    round(avg_fps, 2),
                    round(duration_seconds, 2),
                    json.dumps(category_counts),
                    json.dumps(timeline_data[-120:]),
                    json.dumps(heatmap_data[-200:]),
                    status,
                    1 if ended else 0,
                    utc_now_iso(),
                    session_id,
                ),
            )
        else:
            conn.execute(
                """
                UPDATE sessions
                SET total_detections = ?, unique_tracks = ?, avg_confidence = ?, avg_fps = ?,
                    duration_seconds = ?, category_counts = ?, timeline_data = ?,
                    status = COALESCE(?, status), ended_at = CASE WHEN ? THEN ? ELSE ended_at END
                WHERE id = ?
                """,
                (
                    total_detections,
                    unique_tracks,
                    round(avg_confidence, 4),
                    round(avg_fps, 2),
                    round(duration_seconds, 2),
                    json.dumps(category_counts),
                    json.dumps(timeline_data[-120:]),
                    status,
                    1 if ended else 0,
                    utc_now_iso(),
                    session_id,
                ),
            )


def insert_detection_events(session_id: str, events: List[Dict[str, Any]]) -> None:
    if not events:
        return
    with _db_lock, get_conn() as conn:
        conn.executemany(
            """
            INSERT INTO detection_events (
                session_id, frame_index, timestamp, track_id, class_name, confidence, bbox, zone_name
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    session_id,
                    ev.get("frame_index", 0),
                    ev.get("timestamp", utc_now_iso()),
                    ev.get("track_id"),
                    ev["class_name"],
                    round(float(ev["confidence"]), 4),
                    json.dumps(ev["bbox"]),
                    ev.get("zone_name"),
                )
                for ev in events
            ],
        )


def get_session_events(session_id: str, limit: int = 500) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM detection_events WHERE session_id = ? ORDER BY id DESC LIMIT ?",
            (session_id, limit),
        ).fetchall()
    result = []
    for r in rows:
        d = dict(r)
        try:
            d["bbox"] = json.loads(d["bbox"])
        except json.JSONDecodeError:
            d["bbox"] = [0, 0, 0, 0]
        result.append(d)
    return result


def delete_session(session_id: str) -> bool:
    with _db_lock, get_conn() as conn:
        cur = conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        return cur.rowcount > 0


def list_zones() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM zones ORDER BY created_at ASC").fetchall()
    res = []
    for r in rows:
        d = dict(r)
        d["enabled"] = bool(d["enabled"])
        d["points"] = json.loads(d["points"])
        res.append(d)
    return res


def create_zone(name: str, points: List[List[float]], color: str = "#38bdf8", enabled: bool = True) -> Dict[str, Any]:
    zid = f"zone-{uuid.uuid4().hex[:8]}"
    now = utc_now_iso()
    with _db_lock, get_conn() as conn:
        conn.execute(
            "INSERT INTO zones (id, name, points, color, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (zid, name, json.dumps(points), color, 1 if enabled else 0, now),
        )
    return {"id": zid, "name": name, "points": points, "color": color, "enabled": enabled, "created_at": now}


def update_zone(zone_id: str, name: Optional[str] = None, enabled: Optional[bool] = None, color: Optional[str] = None) -> Optional[Dict[str, Any]]:
    with _db_lock, get_conn() as conn:
        row = conn.execute("SELECT * FROM zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            return None
        new_name = name if name is not None else row["name"]
        new_enabled = (1 if enabled else 0) if enabled is not None else row["enabled"]
        new_color = color if color is not None else row["color"]
        conn.execute(
            "UPDATE zones SET name = ?, enabled = ?, color = ? WHERE id = ?",
            (new_name, new_enabled, new_color, zone_id),
        )
        updated = conn.execute("SELECT * FROM zones WHERE id = ?", (zone_id,)).fetchone()
    d = dict(updated)
    d["enabled"] = bool(d["enabled"])
    d["points"] = json.loads(d["points"])
    return d


def delete_zone(zone_id: str) -> bool:
    with _db_lock, get_conn() as conn:
        cur = conn.execute("DELETE FROM zones WHERE id = ?", (zone_id,))
        return cur.rowcount > 0


def create_snapshot(
    title: str,
    filename: str,
    detection_count: int,
    metadata: Dict[str, Any],
    session_id: Optional[str] = None,
    is_demo: bool = False,
) -> Dict[str, Any]:
    snap_id = f"snap-{uuid.uuid4().hex[:8]}"
    now = utc_now_iso()
    with _db_lock, get_conn() as conn:
        conn.execute(
            """
            INSERT INTO snapshots (id, session_id, title, filename, detection_count, metadata, is_demo, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (snap_id, session_id, title, filename, detection_count, json.dumps(metadata), 1 if is_demo else 0, now),
        )
    return {
        "id": snap_id,
        "session_id": session_id,
        "title": title,
        "filename": filename,
        "detection_count": detection_count,
        "metadata": metadata,
        "is_demo": is_demo,
        "created_at": now,
    }


def list_snapshots(limit: int = 50) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM snapshots ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    res = []
    for r in rows:
        d = dict(r)
        d["is_demo"] = bool(d["is_demo"])
        try:
            d["metadata"] = json.loads(d["metadata"])
        except json.JSONDecodeError:
            d["metadata"] = {}
        res.append(d)
    return res


def delete_snapshot(snap_id: str) -> Optional[str]:
    with _db_lock, get_conn() as conn:
        row = conn.execute("SELECT filename FROM snapshots WHERE id = ?", (snap_id,)).fetchone()
        if not row:
            return None
        conn.execute("DELETE FROM snapshots WHERE id = ?", (snap_id,))
        return row["filename"]


def create_video_record(
    video_id: str,
    filename: str,
    original_path: str,
    content_type: str,
    file_size: int,
    session_id: Optional[str] = None,
    is_sample: bool = False,
) -> Dict[str, Any]:
    now = utc_now_iso()
    with _db_lock, get_conn() as conn:
        conn.execute(
            """
            INSERT INTO videos (
                id, session_id, filename, original_path, content_type, status,
                progress, file_size, is_sample, created_at
            ) VALUES (?, ?, ?, ?, ?, 'uploaded', 0.0, ?, ?, ?)
            """,
            (video_id, session_id, filename, original_path, content_type, file_size, 1 if is_sample else 0, now),
        )
    return get_video(video_id)  # type: ignore[return-value]


def get_video(video_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    if not row:
        return None
    d = dict(row)
    d["is_sample"] = bool(d["is_sample"])
    return d


def list_videos(limit: int = 50) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM videos ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    res = []
    for r in rows:
        d = dict(r)
        d["is_sample"] = bool(d["is_sample"])
        res.append(d)
    return res


def update_video(video_id: str, **kwargs: Any) -> None:
    if not kwargs:
        return
    cols = ", ".join(f"{k} = ?" for k in kwargs.keys())
    vals = list(kwargs.values()) + [video_id]
    with _db_lock, get_conn() as conn:
        conn.execute(f"UPDATE videos SET {cols} WHERE id = ?", vals)


def get_analytics_summary() -> Dict[str, Any]:
    with get_conn() as conn:
        sessions = [_row_to_session(r) for r in conn.execute("SELECT * FROM sessions ORDER BY created_at DESC").fetchall()]
        snap_count = conn.execute("SELECT COUNT(*) AS c FROM snapshots").fetchone()["c"]
        video_count = conn.execute("SELECT COUNT(*) AS c FROM videos").fetchone()["c"]
        zone_count = conn.execute("SELECT COUNT(*) AS c FROM zones").fetchone()["c"]

    total_detections = sum(s["total_detections"] for s in sessions)
    total_unique_tracks = sum(s["unique_tracks"] for s in sessions)
    avg_conf = (
        sum(s["avg_confidence"] for s in sessions if s["avg_confidence"] > 0)
        / max(1, sum(1 for s in sessions if s["avg_confidence"] > 0))
    )
    avg_fps = (
        sum(s["avg_fps"] for s in sessions if s["avg_fps"] > 0)
        / max(1, sum(1 for s in sessions if s["avg_fps"] > 0))
    )

    category_totals: Dict[str, int] = {}
    combined_timeline: List[Dict[str, Any]] = []
    heatmap_points: List[Dict[str, float]] = []

    for s in sessions:
        for cat, cnt in s["category_counts"].items():
            category_totals[cat] = category_totals.get(cat, 0) + int(cnt)
        if not combined_timeline and s["timeline_data"]:
            combined_timeline = s["timeline_data"]
        if len(heatmap_points) < 120 and s["heatmap_data"]:
            heatmap_points.extend(s["heatmap_data"][:40])

    return {
        "total_sessions": len(sessions),
        "total_detections": total_detections,
        "total_unique_tracks": total_unique_tracks,
        "avg_confidence": round(avg_conf, 4),
        "avg_fps": round(avg_fps, 2),
        "snapshot_count": snap_count,
        "video_count": video_count,
        "zone_count": zone_count,
        "category_totals": dict(sorted(category_totals.items(), key=lambda x: x[1], reverse=True)),
        "recent_timeline": combined_timeline,
        "heatmap_points": heatmap_points,
        "recent_sessions": sessions[:10],
    }
