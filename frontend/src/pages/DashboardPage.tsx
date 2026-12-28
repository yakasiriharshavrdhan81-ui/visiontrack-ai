import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Route,
  Save,
  Shield,
  Square,
  Upload,
  Waypoints,
} from 'lucide-react';
import { api } from '../api';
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
  NavPage,
  TimelinePoint,
  ZoneDefinition,
} from '../types';
import { renderDemoScene } from '../utils/demoScene';
import { exportAsJSON, exportDetectionsAsCSV } from '../utils/export';

interface DashboardPageProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  zones: ZoneDefinition[];
  onRefreshZones: () => Promise<void>;
  onNavigate: (page: NavPage) => void;
  backendOnline: boolean;
  demoMode: boolean;
  onSetDemoMode: (val: boolean) => void;
}

export function DashboardPage({
  settings,
  onUpdateSettings,
  zones,
  onRefreshZones,
  onNavigate,
  backendOnline,
  demoMode,
  onSetDemoMode,
}: DashboardPageProps) {
  const { notify } = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [isRunning, setIsRunning] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showZoneBar, setShowZoneBar] = useState(false);
  const [isDrawingZone, setIsDrawingZone] = useState(false);
  const [drawingPoints, setDrawingPoints] = useState<Array<[number, number]>>([]);

  // Live metrics state
  const [detections, setDetections] = useState<DetectionItem[]>([]);
  const [totalDetections, setTotalDetections] = useState(128);
  const [fps, setFps] = useState(30);
  const [avgConfidence, setAvgConfidence] = useState(0.95);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({
    person: 54,
    car: 42,
    bicycle: 18,
    dog: 14,
  });
  const [timeline, setTimeline] = useState<TimelinePoint[]>([
    { time: '00:05', detections: 3, activeTracks: 3, avgConfidence: 0.94 },
    { time: '00:10', detections: 4, activeTracks: 4, avgConfidence: 0.95 },
    { time: '00:15', detections: 3, activeTracks: 3, avgConfidence: 0.96 },
    { time: '00:20', detections: 5, activeTracks: 4, avgConfidence: 0.93 },
    { time: '00:25', detections: 4, activeTracks: 4, avgConfidence: 0.95 },
  ]);

  // Persistent animation refs
  const trailsRef = useRef<Map<number, Array<[number, number]>>>(new Map());
  const heatmapRef = useRef<HeatmapPoint[]>([]);
  const simTimeRef = useRef(26);
  const lastSampleRef = useRef(0);
  const fpsCounterRef = useRef({ frames: 0, lastTs: performance.now() });
  const settingsRef = useRef(settings);
  const zonesRef = useRef(zones);
  const drawingRef = useRef(drawingPoints);
  const totalRef = useRef(totalDetections);
  const catRef = useRef<Record<string, number>>(categoryCounts);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    zonesRef.current = zones;
  }, [zones]);
  useEffect(() => {
    drawingRef.current = drawingPoints;
  }, [drawingPoints]);
  useEffect(() => {
    totalRef.current = totalDetections;
  }, [totalDetections]);
  useEffect(() => {
    catRef.current = categoryCounts;
  }, [categoryCounts]);

  // Smooth demo canvas loop
  useEffect(() => {
    let rafId = 0;
    let prevTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.max(0, Math.min(0.08, (now - prevTs) / 1000));
      prevTs = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          if (isRunning && !isPaused) {
            simTimeRef.current += dt;
          }

          const s = settingsRef.current;
          const { detections: frameDets, faceBoxes } = renderDemoScene(
            ctx,
            w,
            h,
            simTimeRef.current,
            trailsRef.current,
            s.enabled_classes,
            s.confidence_threshold,
            zonesRef.current,
            s.trail_length,
          );

          // Accumulate heatmap points lightly
          if (isRunning && !isPaused && frameDets.length > 0 && now - lastSampleRef.current > 240) {
            for (const d of frameDets) {
              const existing = heatmapRef.current.find(
                (p) => Math.hypot(p.x - d.center[0], p.y - d.center[1]) < 0.055,
              );
              if (existing) {
                existing.intensity = Math.min(1, existing.intensity + 0.08);
              } else if (heatmapRef.current.length < 90) {
                heatmapRef.current.push({ x: d.center[0], y: d.center[1], intensity: 0.35 });
              }
            }
          }

          drawDetectionOverlays(ctx, w, h, {
            detections: frameDets,
            faceBoxes,
            zones: zonesRef.current,
            drawingPoints: drawingRef.current,
            heatmapPoints: heatmapRef.current,
            showBoxes: s.show_boxes,
            showLabels: s.show_labels,
            showConfidence: s.show_confidence,
            showTrails: s.show_trails,
            showHeatmap: s.show_heatmap,
            heatmapOpacity: s.heatmap_opacity,
            privacyMode: s.privacy_mode,
            sourceElement: canvas,
          });

          // Track FPS & push throttled React state updates (~3x/sec)
          fpsCounterRef.current.frames += 1;
          if (now - fpsCounterRef.current.lastTs >= 450) {
            const measured =
              (fpsCounterRef.current.frames * 1000) / Math.max(1, now - fpsCounterRef.current.lastTs);
            fpsCounterRef.current.frames = 0;
            fpsCounterRef.current.lastTs = now;
            setFps(isRunning && !isPaused ? Math.min(60, Math.round(measured)) : 0);
            setDetections(frameDets);

            if (isRunning && !isPaused && frameDets.length > 0) {
              const avg =
                frameDets.reduce((acc, d) => acc + d.confidence, 0) / frameDets.length;
              setAvgConfidence(avg);
            }
          }

          // Timeline & cumulative counters (~every 1.4s)
          if (isRunning && !isPaused && now - lastSampleRef.current >= 1400) {
            lastSampleRef.current = now;
            const nextTotal = totalRef.current + frameDets.length;
            setTotalDetections(nextTotal);
            const nextCats = { ...catRef.current };
            for (const d of frameDets) {
              nextCats[d.class_name] = (nextCats[d.class_name] || 0) + 1;
            }
            setCategoryCounts(nextCats);

            const sec = Math.max(0, Math.floor(simTimeRef.current));
            const label = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
            const avgC = frameDets.length
              ? frameDets.reduce((a, b) => a + b.confidence, 0) / frameDets.length
              : 0;
            setTimeline((prev) => [
              ...prev.slice(-17),
              {
                time: label,
                detections: frameDets.length,
                activeTracks: frameDets.filter((d) => d.track_id !== null).length,
                avgConfidence: Number(avgC.toFixed(2)),
              },
            ]);
          }
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, isPaused]);

  // Sync fullscreen state
  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const toggleFullscreen = async () => {
    if (!stageRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await stageRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      notify('Fullscreen mode is not supported in this browser.', 'error');
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingZone || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDrawingPoints((prev) => [...prev, [Number(nx.toFixed(4)), Number(ny.toFixed(4))]]);
  };

  const handleSaveZone = async (name: string, color: string) => {
    try {
      await api.createZone({ name, points: drawingPoints, color, enabled: true });
      await onRefreshZones();
      setIsDrawingZone(false);
      setDrawingPoints([]);
      notify(`Detection zone "${name}" saved.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save zone.', 'error');
    }
  };

  const handleToggleZone = async (zone: ZoneDefinition) => {
    try {
      await api.updateZone(zone.id, { enabled: !zone.enabled });
      await onRefreshZones();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update zone.', 'error');
    }
  };

  const handleDeleteZone = async (id: string) => {
    try {
      await api.deleteZone(id);
      await onRefreshZones();
      notify('Zone removed.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete zone.', 'error');
    }
  };

  const captureSnapshot = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    // Download immediately
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `visiontrack-snapshot-${Date.now()}.png`;
    a.click();

    if (backendOnline) {
      try {
        await api.createSnapshot({
          title: `Dashboard Snapshot (${detections.length} objects)`,
          image_data_url: dataUrl,
          detection_count: detections.length,
          is_demo: demoMode,
          metadata: { classes: detections.map((d) => d.class_name), confidence: avgConfidence },
        });
        notify('Snapshot captured and saved to History.', 'success');
        return;
      } catch {
        // still downloaded locally
      }
    }
    notify('Snapshot downloaded as PNG.', 'success');
  }, [avgConfidence, backendOnline, demoMode, detections, notify]);

  const handleSaveSession = async () => {
    if (!backendOnline) {
      exportAsJSON({ totalDetections, avgConfidence, categoryCounts, timeline }, 'visiontrack-demo-session');
      notify('Backend offline — exported session JSON locally.', 'info');
      return;
    }
    try {
      await api.recordSession({
        name: `Demo Workspace Session (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        source_type: 'demo',
        is_demo: true,
        total_detections: totalDetections,
        unique_tracks: Object.keys(categoryCounts).length + 2,
        avg_confidence: avgConfidence,
        avg_fps: fps || 28,
        duration_seconds: Math.max(10, Math.round(simTimeRef.current)),
        category_counts: categoryCounts,
        timeline_data: timeline,
        heatmap_data: heatmapRef.current,
      });
      notify('Session saved to SQLite History.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save session.', 'error');
    }
  };

  const handleStop = () => {
    setIsRunning(false);
    setIsPaused(false);
    setFps(0);
    notify('Demo feed paused/stopped. Click Start to resume.', 'info');
  };

  const handleToggleRunPause = () => {
    if (!isRunning) {
      setIsRunning(true);
      setIsPaused(false);
    } else {
      setIsPaused((p) => !p);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[32px] font-extrabold tracking-tight leading-tight">
            Detection workspace
          </h1>
          <p className="text-sm sm:text-[15px] text-slate-500 dark:text-slate-400 mt-1">
            Monitor objects and tracks in real time
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSetDemoMode(false);
              onNavigate('live');
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300/70 dark:border-slate-700/80 bg-slate-500/5 hover:bg-electric-500/12 hover:border-electric-500/40 px-3.5 py-2 text-xs font-semibold transition-all"
          >
            <Camera className="h-3.5 w-3.5 text-electric-400" />
            Live Webcam
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300/70 dark:border-slate-700/80 bg-slate-500/5 hover:bg-violetx-500/12 hover:border-violetx-500/40 px-3.5 py-2 text-xs font-semibold transition-all"
          >
            <Upload className="h-3.5 w-3.5 text-violetx-400" />
            Upload Video
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Center Feed + Right Active Tracks Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-stretch">
        {/* Center Video Detection Workspace */}
        <div className="flex flex-col gap-3.5 min-w-0">
          <div
            ref={stageRef}
            className={`relative overflow-hidden rounded-2xl border border-slate-300/50 dark:border-slate-700/60 bg-navy-900 shadow-card ${
              isFullscreen ? 'flex items-center justify-center bg-black rounded-none border-none' : ''
            }`}
          >
            {/* Status Pill Overlay */}
            <div className="absolute top-3.5 left-3.5 z-10 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/10 px-3 py-1.5 text-[11px] font-bold tracking-wider uppercase text-white">
                <span
                  className={`h-2 w-2 rounded-full ${
                    !isRunning
                      ? 'bg-slate-400'
                      : isPaused
                      ? 'bg-amber-400'
                      : 'bg-rose-500 animate-pulse'
                  }`}
                />
                {!isRunning ? 'Stopped' : isPaused ? 'Paused' : 'Demo Feed'}
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-violetx-600/80 backdrop-blur-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                Sample Mode
              </div>
            </div>

            {/* Right top tiny telemetry chip */}
            <div className="hidden sm:flex absolute top-3.5 right-3.5 z-10 items-center gap-2 rounded-full bg-slate-950/70 backdrop-blur-md border border-white/10 px-3 py-1.5 text-[11px] font-mono text-sky-300">
              <span>{settings.tracker_type === 'bytetrack' ? 'ByteTrack' : 'BoT-SORT'}</span>
              <span className="text-slate-600">|</span>
              <span>{fps} FPS</span>
            </div>

            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              onClick={handleCanvasClick}
              className={`w-full aspect-video block object-cover ${
                isDrawingZone ? 'cursor-crosshair' : 'cursor-default'
              } ${isFullscreen ? 'max-h-screen max-w-full w-auto h-auto' : ''}`}
            />

            {isDrawingZone && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-violetx-600/90 text-white text-xs font-semibold px-4 py-1.5 shadow-lg pointer-events-none">
                Drawing mode: click at least 3 corners on the feed
              </div>
            )}
          </div>

          {/* Action Control Bar underneath video (matching reference image) */}
          <div className="glass-card rounded-2xl p-2 sm:p-2.5 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleRunPause}
                className="btn-primary-grad inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                {isRunning && !isPaused ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    {isPaused ? 'Resume' : 'Start'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-500/15 transition-colors"
              >
                <Square className="h-3 w-3" />
                Stop
              </button>

              <button
                type="button"
                onClick={captureSnapshot}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-500/15 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                Snapshot
              </button>

              <span className="hidden md:inline-block h-4 w-px bg-slate-500/25 mx-0.5" />

              {/* Toggle chips: Trails, Heatmap, Privacy, Zones */}
              <button
                type="button"
                onClick={() => onUpdateSettings({ show_trails: !settings.show_trails })}
                title="Toggle ByteTrack movement trails"
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium border transition-all ${
                  settings.show_trails
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300'
                    : 'border-transparent hover:bg-slate-500/10 text-slate-500 dark:text-slate-400'
                }`}
              >
                <Route className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Trails</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ show_heatmap: !settings.show_heatmap })}
                title="Toggle detection density heatmap"
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium border transition-all ${
                  settings.show_heatmap
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-500 dark:text-rose-300'
                    : 'border-transparent hover:bg-slate-500/10 text-slate-500 dark:text-slate-400'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Heatmap</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ privacy_mode: !settings.privacy_mode })}
                title="Toggle Privacy Mode face blur"
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium border transition-all ${
                  settings.privacy_mode
                    ? 'bg-violetx-500/15 border-violetx-500/40 text-violetx-600 dark:text-violetx-300'
                    : 'border-transparent hover:bg-slate-500/10 text-slate-500 dark:text-slate-400'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Privacy</span>
              </button>

              <button
                type="button"
                onClick={() => setShowZoneBar((v) => !v)}
                title="Manage custom detection zones"
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium border transition-all ${
                  showZoneBar
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                    : 'border-transparent hover:bg-slate-500/10 text-slate-500 dark:text-slate-400'
                }`}
              >
                <Waypoints className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Zones</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  exportDetectionsAsCSV(detections, `visiontrack-frame-${Date.now()}`);
                  notify('Exported current frame detections to CSV.', 'success');
                }}
                title="Export CSV"
                className="inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-500/15"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">CSV</span>
              </button>
              <button
                type="button"
                onClick={handleSaveSession}
                title="Save session snapshot to History"
                className="inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-500/15"
              >
                <Save className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Save</span>
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-500/15 transition-colors"
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span>{isFullscreen ? 'Exit' : 'Expand'}</span>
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
              onToggleZone={handleToggleZone}
              onDeleteZone={handleDeleteZone}
            />
          )}
        </div>

        {/* Right Panel: Active Tracks & Threshold Controls */}
        <ActiveTracksPanel
          detections={detections}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
        />
      </div>

      {/* Bottom: Session Overview KPI Cards */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">Session overview</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {demoMode ? 'Simulated live demo metrics' : 'Live telemetry'}
          </span>
        </div>
        <StatCards
          totalDetections={totalDetections}
          activeTracks={detections.length}
          fps={fps}
          avgConfidence={avgConfidence}
        />
      </section>

      {/* Bottom: Animated Recharts Analytics */}
      <AnalyticsCharts
        categoryCounts={categoryCounts}
        timeline={timeline}
        compact
      />
    </div>
  );
}
