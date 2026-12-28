import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  Flame,
  Maximize2,
  Pause,
  Play,
  Route,
  Shield,
  Square,
  VideoOff,
  Waypoints,
} from 'lucide-react';
import { api, getWebSocketUrl } from '../api';
import { ActiveTracksPanel } from '../components/ActiveTracksPanel';
import { AnalyticsCharts } from '../components/AnalyticsCharts';
import { drawDetectionOverlays } from '../components/OverlayRenderer';
import { StatCards } from '../components/StatCards';
import { useToast } from '../components/ToastProvider';
import { ZoneManagerBar } from '../components/ZoneManagerBar';
import type {
  AppSettings,
  DetectionItem,
  HeatmapPoint,
  TimelinePoint,
  ZoneDefinition,
} from '../types';
import { exportAsJSON, exportDetectionsAsCSV } from '../utils/export';

interface LiveCameraPageProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  zones: ZoneDefinition[];
  onRefreshZones: () => Promise<void>;
  backendOnline: boolean;
}

export function LiveCameraPage({
  settings,
  onUpdateSettings,
  zones,
  onRefreshZones,
  backendOnline,
}: LiveCameraPageProps) {
  const { notify } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const sendCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sendTimerRef = useRef<number | null>(null);
  const inflightRef = useRef(false);

  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'paused' | 'error'>('idle');
  const [wsConnected, setWsConnected] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [showZoneBar, setShowZoneBar] = useState(false);
  const [isDrawingZone, setIsDrawingZone] = useState(false);
  const [drawingPoints, setDrawingPoints] = useState<Array<[number, number]>>([]);

  const [detections, setDetections] = useState<DetectionItem[]>([]);
  const [faceBoxes, setFaceBoxes] = useState<Array<[number, number, number, number]>>([]);
  const [totalDetections, setTotalDetections] = useState(0);
  const [fps, setFps] = useState(0);
  const [inferenceMs, setInferenceMs] = useState(0);
  const [avgConfidence, setAvgConfidence] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);

  const heatmapRef = useRef<HeatmapPoint[]>([]);
  const stateRef = useRef(cameraState);
  const settingsRef = useRef(settings);
  const zonesRef = useRef(zones);

  useEffect(() => {
    stateRef.current = cameraState;
  }, [cameraState]);
  useEffect(() => {
    settingsRef.current = settings;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'config', config: settings, zones: zonesRef.current }));
    }
  }, [settings]);
  useEffect(() => {
    zonesRef.current = zones;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'config', zones }));
    }
  }, [zones]);

  // Enumerate cameras if available
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        const cams = list.filter((d) => d.kind === 'videoinput');
        setDevices(cams);
        if (cams.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(cams[0].deviceId);
        }
      })
      .catch(() => {});
  }, [selectedDeviceId]);

  // Draw overlay loop synchronized to video
  useEffect(() => {
    let raf = 0;
    const render = () => {
      const video = videoRef.current;
      const canvas = overlayRef.current;
      if (canvas && video) {
        const w = canvas.width;
        const h = canvas.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          drawDetectionOverlays(ctx, w, h, {
            detections,
            faceBoxes,
            zones,
            drawingPoints,
            heatmapPoints: heatmapRef.current,
            showBoxes: settings.show_boxes,
            showLabels: settings.show_labels,
            showConfidence: settings.show_confidence,
            showTrails: settings.show_trails,
            showHeatmap: settings.show_heatmap,
            heatmapOpacity: settings.heatmap_opacity,
            privacyMode: settings.privacy_mode,
            sourceElement: video.readyState >= 2 ? video : null,
          });
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [detections, faceBoxes, zones, drawingPoints, settings]);

  const stopCamera = useCallback(() => {
    if (sendTimerRef.current) {
      window.clearInterval(sendTimerRef.current);
      sendTimerRef.current = null;
    }
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
      }
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWsConnected(false);
    inflightRef.current = false;
    setFps(0);
    setCameraState('idle');
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const startCamera = async () => {
    setErrorMessage(null);
    setModelError(null);
    setCameraState('starting');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setErrorMessage('Your browser does not support webcam capture (getUserMedia). Try Chrome, Edge, or Firefox.');
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      // Refresh device labels after permission grant
      navigator.mediaDevices.enumerateDevices().then((list) => {
        setDevices(list.filter((d) => d.kind === 'videoinput'));
      });

      setTotalDetections(0);
      setCategoryCounts({});
      setTimeline([]);
      setDetections([]);
      heatmapRef.current = [];

      if (!backendOnline) {
        setCameraState('active');
        notify('Webcam started — start the FastAPI backend for live YOLO inference.', 'info');
        return;
      }

      // Connect WebSocket to FastAPI backend
      const ws = new WebSocket(getWebSocketUrl('/ws/detect'));
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'start',
            source_type: 'webcam',
            is_demo: false,
            name: `Live Camera (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
            config: settingsRef.current,
            zones: zonesRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'session_started') {
            setSessionId(msg.session_id);
          } else if (msg.type === 'detections') {
            inflightRef.current = false;
            const dets: DetectionItem[] = msg.detections || [];
            setDetections(dets);
            setFaceBoxes(msg.face_boxes || []);
            setFps(msg.fps || 0);
            setInferenceMs(msg.inference_ms || 0);
            setTotalDetections(msg.total_detections || 0);
            setAvgConfidence(msg.avg_confidence || 0);
            setCategoryCounts(msg.category_counts || {});
            setTimeline(msg.timeline || []);
            if (msg.model_error) setModelError(msg.model_error);

            for (const d of dets) {
              const ex = heatmapRef.current.find(
                (p) => Math.hypot(p.x - d.center[0], p.y - d.center[1]) < 0.06,
              );
              if (ex) ex.intensity = Math.min(1, ex.intensity + 0.09);
              else if (heatmapRef.current.length < 100) {
                heatmapRef.current.push({ x: d.center[0], y: d.center[1], intensity: 0.4 });
              }
            }
          } else if (msg.type === 'session_saved') {
            notify('Live session saved to History.', 'success');
          }
        } catch {
          inflightRef.current = false;
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
        inflightRef.current = false;
        notify('WebSocket detection connection interrupted.', 'error');
      };

      ws.onclose = () => {
        setWsConnected(false);
        inflightRef.current = false;
      };

      setCameraState('active');

      // Send frames smoothly when previous inference finished
      sendTimerRef.current = window.setInterval(() => {
        if (stateRef.current !== 'active') return;
        const vid = videoRef.current;
        const sendC = sendCanvasRef.current;
        const sock = wsRef.current;
        if (!vid || !sendC || !sock || sock.readyState !== WebSocket.OPEN) return;
        if (vid.readyState < 2 || inflightRef.current) return;

        const targetW = 640;
        const scale = targetW / Math.max(1, vid.videoWidth || 640);
        const targetH = Math.round((vid.videoHeight || 360) * scale);
        sendC.width = targetW;
        sendC.height = targetH;
        const sctx = sendC.getContext('2d');
        if (!sctx) return;
        sctx.drawImage(vid, 0, 0, targetW, targetH);
        const dataUrl = sendC.toDataURL('image/jpeg', 0.72);
        inflightRef.current = true;
        sock.send(JSON.stringify({ type: 'frame', image: dataUrl }));
      }, 95);
    } catch (err: unknown) {
      setCameraState('error');
      const e = err as { name?: string; message?: string };
      if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') {
        setErrorMessage('Camera permission was denied. Please allow camera access in your browser address bar and try again.');
      } else if (e.name === 'NotFoundError') {
        setErrorMessage('No webcam device was detected on this system. Connect a camera or use Demo Mode / Upload Video.');
      } else {
        setErrorMessage(e.message || 'Could not start webcam stream.');
      }
    }
  };

  const togglePause = () => {
    if (cameraState === 'active') {
      videoRef.current?.pause();
      setCameraState('paused');
    } else if (cameraState === 'paused') {
      videoRef.current?.play().catch(() => {});
      setCameraState('active');
    }
  };

  const captureSnapshot = async () => {
    const vid = videoRef.current;
    const ov = overlayRef.current;
    if (!vid || !ov || vid.readyState < 2) {
      notify('Start the webcam first before taking a snapshot.', 'info');
      return;
    }
    const comp = document.createElement('canvas');
    comp.width = ov.width;
    comp.height = ov.height;
    const ctx = comp.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, comp.width, comp.height);
    ctx.drawImage(ov, 0, 0, comp.width, comp.height);
    const dataUrl = comp.toDataURL('image/png');

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `visiontrack-live-${Date.now()}.png`;
    a.click();

    if (backendOnline) {
      try {
        await api.createSnapshot({
          title: `Live Webcam Snapshot (${detections.length} objects)`,
          image_data_url: dataUrl,
          detection_count: detections.length,
          session_id: sessionId,
          is_demo: false,
        });
        notify('Snapshot saved to History & downloaded.', 'success');
        return;
      } catch {
        // fallback toast
      }
    }
    notify('Snapshot downloaded.', 'success');
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingZone || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDrawingPoints((p) => [...p, [Number(nx.toFixed(4)), Number(ny.toFixed(4))]]);
  };

  const handleSaveZone = async (name: string, color: string) => {
    await api.createZone({ name, points: drawingPoints, color, enabled: true });
    await onRefreshZones();
    setIsDrawingZone(false);
    setDrawingPoints([]);
    notify(`Zone "${name}" added.`, 'success');
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <canvas ref={sendCanvasRef} className="hidden" />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-extrabold tracking-tight">Live camera detection</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Real-time WebSocket streaming powered by {settings.model_name} &amp; {settings.tracker_type === 'bytetrack' ? 'ByteTrack' : 'BoT-SORT'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {devices.length > 0 && (
            <select
              aria-label="Select webcam"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-navy-800 px-3 py-2 text-xs font-medium focus:outline-none focus:border-electric-500"
            >
              {devices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border ${
              wsConnected
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
                : 'bg-slate-500/10 border-slate-500/30 text-slate-400'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'}`} />
            {wsConnected ? `WS Live · ${inferenceMs}ms` : 'WS Idle'}
          </span>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3 text-sm text-rose-200">
          <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="font-semibold">Camera Access Issue</div>
            <p className="text-xs text-rose-200/85 mt-1">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={startCamera}
            className="rounded-lg bg-rose-500/20 hover:bg-rose-500/30 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      )}

      {modelError && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <span>Backend model notice: {modelError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-stretch">
        <div className="flex flex-col gap-3.5 min-w-0">
          <div
            ref={stageRef}
            className="relative overflow-hidden rounded-2xl border border-slate-300/50 dark:border-slate-700/60 bg-navy-950 aspect-video shadow-card"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              className={`absolute inset-0 h-full w-full object-cover ${cameraState === 'active' || cameraState === 'paused' ? 'opacity-100' : 'opacity-0'}`}
            />
            <canvas
              ref={overlayRef}
              width={960}
              height={540}
              onClick={handleOverlayClick}
              className={`absolute inset-0 h-full w-full object-cover ${isDrawingZone ? 'cursor-crosshair' : ''} ${cameraState === 'active' || cameraState === 'paused' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            />

            {cameraState === 'idle' || cameraState === 'error' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-electric-500/20 to-violetx-500/20 border border-electric-500/30 flex items-center justify-center mb-4">
                  <VideoOff className="h-8 w-8 text-electric-400" />
                </div>
                <h3 className="text-lg font-bold">Ready for live detection</h3>
                <p className="text-sm text-slate-400 max-w-md mt-1.5">
                  Click <strong className="text-white">Start Camera</strong> to request webcam access and stream frames to YOLO + ByteTrack in real time.
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="btn-primary-grad mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <Camera className="h-4 w-4" />
                  Start Camera
                </button>
              </div>
            ) : cameraState === 'starting' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-navy-950/90">
                <div className="h-10 w-10 rounded-full border-2 border-electric-500 border-t-transparent animate-spin" />
                <p className="text-sm text-slate-300 font-medium">Requesting webcam access &amp; connecting…</p>
              </div>
            ) : (
              <div className="absolute top-3.5 left-3.5 z-10 inline-flex items-center gap-2 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                <span className={`h-2 w-2 rounded-full ${cameraState === 'paused' ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'}`} />
                {cameraState === 'paused' ? 'Paused' : 'Live Feed'}
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="glass-card rounded-2xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {cameraState === 'active' || cameraState === 'paused' ? (
                <>
                  <button
                    type="button"
                    onClick={togglePause}
                    className="btn-primary-grad inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold"
                  >
                    {cameraState === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {cameraState === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 px-3.5 py-2 text-xs sm:text-sm font-semibold"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={startCamera}
                  className="btn-primary-grad inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold"
                >
                  <Play className="h-4 w-4" />
                  Start Camera
                </button>
              )}

              <button
                type="button"
                onClick={captureSnapshot}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium hover:bg-slate-500/15"
              >
                <Camera className="h-4 w-4" />
                Snapshot
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ show_trails: !settings.show_trails })}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                  settings.show_trails ? 'bg-sky-500/15 border-sky-500/40 text-sky-400' : 'border-transparent hover:bg-slate-500/10'
                }`}
              >
                <Route className="h-3.5 w-3.5" />
                Trails
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ show_heatmap: !settings.show_heatmap })}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                  settings.show_heatmap ? 'bg-rose-500/15 border-rose-500/40 text-rose-400' : 'border-transparent hover:bg-slate-500/10'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                Heatmap
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ privacy_mode: !settings.privacy_mode })}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                  settings.privacy_mode ? 'bg-violetx-500/15 border-violetx-500/40 text-violetx-400' : 'border-transparent hover:bg-slate-500/10'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Privacy
              </button>
              <button
                type="button"
                onClick={() => setShowZoneBar((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                  showZoneBar ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400' : 'border-transparent hover:bg-slate-500/10'
                }`}
              >
                <Waypoints className="h-3.5 w-3.5" />
                Zones
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => exportDetectionsAsCSV(detections, `visiontrack-live-${Date.now()}`)}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium hover:bg-slate-500/15"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => exportAsJSON({ sessionId, detections, categoryCounts, timeline }, `visiontrack-live-${Date.now()}`)}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium hover:bg-slate-500/15"
              >
                JSON
              </button>
              <button
                type="button"
                onClick={() => stageRef.current?.requestFullscreen().catch(() => {})}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium hover:bg-slate-500/15"
              >
                <Maximize2 className="h-4 w-4" />
                Expand
              </button>
            </div>
          </div>

          {showZoneBar && (
            <ZoneManagerBar
              zones={zones}
              isDrawing={isDrawingZone}
              drawingPoints={drawingPoints}
              onStartDrawing={() => {
                setDrawingPoints([]);
                setIsDrawingZone(true);
              }}
              onCancelDrawing={() => {
                setIsDrawingZone(false);
                setDrawingPoints([]);
              }}
              onUndoPoint={() => setDrawingPoints((p) => p.slice(0, -1))}
              onSaveZone={handleSaveZone}
              onToggleZone={async (z) => {
                await api.updateZone(z.id, { enabled: !z.enabled });
                await onRefreshZones();
              }}
              onDeleteZone={async (id) => {
                await api.deleteZone(id);
                await onRefreshZones();
              }}
            />
          )}
        </div>

        <ActiveTracksPanel
          detections={detections}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
        />
      </div>

      <StatCards
        totalDetections={totalDetections}
        activeTracks={detections.length}
        fps={fps}
        avgConfidence={avgConfidence}
      />

      <AnalyticsCharts categoryCounts={categoryCounts} timeline={timeline} compact />
    </div>
  );
}
