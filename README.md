# VisionTrack AI — Real-Time Object Detection & Tracking Platform

A modern, full-stack **AI Computer Vision** web application built with **React, TypeScript, Tailwind CSS, Recharts**, **FastAPI, WebSocket, SQLite**, and **OpenCV + Ultralytics YOLO + ByteTrack**.

## ✨ Features

- **Real-Time Live Webcam Detection** — Browser camera selector, graceful permission error handling, WebSocket frame streaming to YOLO + ByteTrack, colored bounding boxes, confidence percentages, Start / Pause / Stop controls.
- **Video Upload & Processing** — Drag & drop **MP4, AVI, and MOV** files, real-time progress bar, interactive canvas playback overlays, **downloadable processed MP4**, and a built-in **1-click Sample Traffic Video**.
- **Object Tracking & Movement Trails** — Persistent **ByteTrack** (or BoT-SORT) track IDs across frames with optional smooth motion trails.
- **Smart Object Filter** — Select specific COCO object categories (People, Vehicles, Animals, Street, Everyday).
- **Custom Detection Zones** — Draw polygon regions directly over the video feed, persist in SQLite, toggle visibility, and highlight active objects inside each zone.
- **Heatmap View** — Live & historical spatial detection density heatmap overlay.
- **Privacy Mode** — Automatic face blurring using OpenCV Haar Cascade (with head-region fallback for detected persons).
- **Snapshot Capture** — Save annotated frames as PNG directly to disk and SQLite History.
- **Live Analytics Dashboard & Charts** — Total detections, active tracks, FPS counter, average confidence, animated Recharts category distribution, detection timeline, and class share pie chart.
- **Detection History & Reports** — SQLite-backed session browser, detail inspector, snapshot gallery, and **CSV / JSON report export**.
- **Demo Mode** — Clearly labeled live animated sample feed so the dashboard is immediately engaging even without a webcam.
- **Model & Display Settings** — Switch between `yolov8n`, `yolov8s`, `yolov8m`, `yolo11n`, adjust confidence/IoU thresholds, dark/light theme toggle, fullscreen mode, and keyboard navigation (`Alt+1` through `Alt+6`).

---

## 📁 Project Structure

```text
├── backend/
│   ├── main.py              # FastAPI REST + WebSocket server (/ws/detect)
│   ├── detector.py          # Ultralytics YOLO + ByteTrack + face blur engine
│   ├── video_processor.py   # Background MP4/AVI/MOV processor & exporter
│   ├── sample_generator.py  # Generates sample_traffic.mp4 automatically
│   ├── database.py          # SQLite schema, CRUD, and seeded demo sessions
│   ├── config.py            # Models, COCO classes, defaults, colors
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/           # Dashboard, Live Camera, Upload Video, Analytics, History, Settings
│   │   ├── components/      # Sidebar, TopBar, ActiveTracksPanel, StatCards, Charts, OverlayRenderer
│   │   └── utils/           # Colors, CSV/JSON export, animated Demo scene
│   └── package.json
└── start.ps1                # One-command Windows launcher
```

---

## 🚀 Quick Start (Windows PowerShell)

### Option 1: One-command launch

```powershell
.\start.ps1
```

### Option 2: Manual startup

**1. Start the Backend (FastAPI + YOLO + ByteTrack):**

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

> **Note:** On the very first run, Ultralytics automatically downloads `yolov8n.pt` (~6 MB). A realistic `sample_traffic.mp4` video and two clearly labeled demo sessions are auto-generated on startup.

**2. Start the Frontend (React + Vite):**

```powershell
cd frontend
npm.cmd run dev
```

Open **http://localhost:5173** in your browser.

---

## 🛠 Troubleshooting

- **PowerShell `npm.ps1` execution policy error:** Run `npm.cmd run dev` instead of `npm run dev`.
- **Camera permission denied:** Click the camera icon in your browser's address bar, allow camera access for `localhost`, and press **Retry**.
- **No webcam attached:** Use the built-in **Demo Mode** on the Dashboard or upload/process the **Sample Traffic Video** under **Upload Video**.
- **Backend API docs:** Interactive OpenAPI docs are available at **http://127.0.0.1:8000/docs**.
