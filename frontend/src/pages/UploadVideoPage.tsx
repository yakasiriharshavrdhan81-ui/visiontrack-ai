import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileVideo,
  Flame,
  Loader2,
  Play,
  Route,
  Shield,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import { AnalyticsCharts } from '../components/AnalyticsCharts';
import { EmptyState } from '../components/EmptyState';
import { drawDetectionOverlays } from '../components/OverlayRenderer';
import { StatCards } from '../components/StatCards';
import { useToast } from '../components/ToastProvider';
import type {
  AppSettings,
  VideoOverlays,
  VideoRecord,
  ZoneDefinition,
} from '../types';
import { formatBytes, formatDuration } from '../utils/export';

interface UploadVideoPageProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  zones: ZoneDefinition[];
  backendOnline: boolean;
}

const ACCEPTED_EXT = ['.mp4', '.avi', '.mov'];

export function UploadVideoPage({
  settings,
  onUpdateSettings,
  zones,
  backendOnline,
}: UploadVideoPageProps) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<VideoRecord | null>(null);
  const [overlays, setOverlays] = useState<VideoOverlays | null>(null);
  const [playVariant, setPlayVariant] = useState<'original' | 'processed'>('original');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadVideos = useCallback(async () => {
    if (!backendOnline) return;
    try {
      const list = await api.listVideos();
      setVideos(list);
      if (list.length > 0 && !selectedVideo) {
        setSelectedVideo(list[0]);
      }
    } catch {
      // ignore
    }
  }, [backendOnline, selectedVideo]);

  useEffect(() => {
    loadVideos();
  }, [loadVideos]);

  // Poll currently selected video if it's still processing
  useEffect(() => {
    if (!selectedVideo || (selectedVideo.status !== 'processing' && selectedVideo.status !== 'uploaded')) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const updated = await api.getVideo(selectedVideo.id);
        setSelectedVideo(updated);
        setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
        if (updated.status === 'completed') {
          notify(`Video "${updated.filename}" processed successfully!`, 'success');
          window.clearInterval(timer);
        } else if (updated.status === 'failed') {
          notify(updated.error_message || 'Video processing failed.', 'error');
          window.clearInterval(timer);
        }
      } catch {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [selectedVideo, notify]);

  // Fetch overlays JSON when selected video completes
  useEffect(() => {
    if (!selectedVideo || selectedVideo.status !== 'completed') {
      setOverlays(null);
      return;
    }
    api
      .getVideoOverlays(selectedVideo.id)
      .then((data) => setOverlays(data))
      .catch(() => setOverlays(null));
  }, [selectedVideo]);

  // Sync canvas overlay drawing with <video> playback time
  useEffect(() => {
    let raf = 0;
    const render = () => {
      const vid = videoRef.current;
      const canvas = canvasRef.current;
      if (vid && canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (playVariant === 'original' && overlays && overlays.frames.length > 0) {
            const curTime = vid.currentTime || 0;
            // Find closest overlay frame
            let best = overlays.frames[0];
            let bestDiff = Math.abs(best.time - curTime);
            for (const f of overlays.frames) {
              const d = Math.abs(f.time - curTime);
              if (d < bestDiff) {
                bestDiff = d;
                best = f;
              } else if (f.time > curTime) {
                break;
              }
            }
            drawDetectionOverlays(ctx, canvas.width, canvas.height, {
              detections: best.detections || [],
              faceBoxes: best.face_boxes || [],
              zones,
              heatmapPoints: overlays.heatmap || [],
              showBoxes: settings.show_boxes,
              showLabels: settings.show_labels,
              showConfidence: settings.show_confidence,
              showTrails: settings.show_trails,
              showHeatmap: settings.show_heatmap,
              heatmapOpacity: settings.heatmap_opacity,
              privacyMode: settings.privacy_mode,
              sourceElement: vid.readyState >= 2 ? vid : null,
            });
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [overlays, playVariant, settings, zones]);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
    if (!ACCEPTED_EXT.includes(ext)) {
      setErrorMsg(`Unsupported file format "${ext}". Please upload MP4, AVI, or MOV video files.`);
      return;
    }
    if (!backendOnline) {
      setErrorMsg('FastAPI backend is offline. Start the backend server to upload and process videos with YOLO.');
      return;
    }
    setUploading(true);
    try {
      const rec = await api.uploadVideo(file);
      setVideos((prev) => [rec, ...prev]);
      setSelectedVideo(rec);
      setPlayVariant('original');
      notify(`Uploaded "${file.name}". YOLO + ByteTrack processing started.`, 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSampleVideo = async () => {
    setErrorMsg(null);
    if (!backendOnline) {
      setErrorMsg('FastAPI backend is offline. Start the backend to run YOLO on the sample traffic video.');
      return;
    }
    setUploading(true);
    try {
      const rec = await api.processSampleVideo();
      setVideos((prev) => [rec, ...prev]);
      setSelectedVideo(rec);
      setPlayVariant('original');
      notify('Sample traffic video queued for YOLO + ByteTrack processing.', 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load sample video.');
    } finally {
      setUploading(false);
    }
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const session = selectedVideo?.session;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-extrabold tracking-tight">Upload &amp; process video</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Drag &amp; drop MP4, AVI, or MOV files for full-frame YOLO detection, ByteTrack IDs &amp; downloadable output
          </p>
        </div>

        <button
          type="button"
          onClick={handleSampleVideo}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-xl bg-violetx-500/15 hover:bg-violetx-500/25 border border-violetx-500/40 px-4 py-2 text-xs font-semibold text-violetx-600 dark:text-violetx-300 transition-colors disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          Process Sample Traffic Video
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
        }}
        className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition-all ${
          dragActive
            ? 'border-electric-400 bg-electric-500/10 scale-[1.005]'
            : 'border-slate-300/80 dark:border-slate-700/80 bg-white/40 dark:bg-navy-900/50 hover:border-electric-500/50 hover:bg-electric-500/5'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp4,.avi,.mov,video/mp4,video/quicktime,video/x-msvideo"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-electric-500/20 to-violetx-500/20 border border-electric-500/30 flex items-center justify-center mb-3.5">
          {uploading ? (
            <Loader2 className="h-7 w-7 text-electric-400 animate-spin" />
          ) : (
            <Upload className="h-7 w-7 text-electric-400" />
          )}
        </div>
        <div className="text-base font-bold">
          {uploading ? 'Uploading video…' : 'Drop your video here or click to browse'}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
          Supports MP4, AVI, and MOV · Max 300 MB · Runs {settings.model_name} + {settings.tracker_type}
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-2.5 text-sm text-rose-300">
          <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Selected Video Player & Progress */}
      {selectedVideo ? (
        <div className="space-y-5">
          <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-electric-500/15 flex items-center justify-center text-electric-400 shrink-0">
                  <FileVideo className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold truncate">{selectedVideo.filename}</h2>
                    {selectedVideo.is_sample && (
                      <span className="rounded-full bg-violetx-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-violetx-300">
                        Sample Demo
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        selectedVideo.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : selectedVideo.status === 'failed'
                          ? 'bg-rose-500/15 text-rose-400'
                          : 'bg-sky-500/15 text-sky-400'
                      }`}
                    >
                      {selectedVideo.status === 'completed' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : selectedVideo.status === 'failed' ? (
                        <AlertCircle className="h-3 w-3" />
                      ) : (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      {selectedVideo.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {formatBytes(selectedVideo.file_size)}
                    {selectedVideo.duration_seconds > 0 && ` · ${formatDuration(selectedVideo.duration_seconds)}`}
                    {selectedVideo.width > 0 && ` · ${selectedVideo.width}×${selectedVideo.height}`}
                  </div>
                </div>
              </div>

              {selectedVideo.status === 'completed' && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={api.videoDownloadUrl(selectedVideo.id)}
                    download
                    className="btn-primary-grad inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <Download className="h-4 w-4" />
                    Download Processed Video
                  </a>
                  {selectedVideo.session_id && (
                    <>
                      <a
                        href={api.exportSessionUrl(selectedVideo.session_id, 'csv')}
                        className="rounded-xl border border-slate-300/70 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-500/10"
                      >
                        CSV
                      </a>
                      <a
                        href={api.exportSessionUrl(selectedVideo.session_id, 'json')}
                        className="rounded-xl border border-slate-300/70 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-500/10"
                      >
                        JSON
                      </a>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Processing Progress Bar */}
            {(selectedVideo.status === 'processing' || selectedVideo.status === 'uploaded') && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-sky-400 font-medium">Running YOLO + ByteTrack frame analysis…</span>
                  <span className="font-mono font-semibold">{Math.round(selectedVideo.progress)}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800/70 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-electric-500 to-violetx-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, selectedVideo.progress)}%` }}
                  />
                </div>
              </div>
            )}

            {selectedVideo.status === 'failed' && selectedVideo.error_message && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                {selectedVideo.error_message}
              </div>
            )}

            {/* Video Player + Canvas Overlays */}
            <div className="relative overflow-hidden rounded-2xl bg-black aspect-video border border-slate-700/50">
              <video
                ref={videoRef}
                key={`${selectedVideo.id}-${playVariant}`}
                controls
                playsInline
                src={api.videoStreamUrl(selectedVideo.id, playVariant)}
                className="absolute inset-0 h-full w-full object-contain"
              />
              {playVariant === 'original' && overlays && (
                <canvas
                  ref={canvasRef}
                  width={overlays.width || 960}
                  height={overlays.height || 540}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
              )}
            </div>

            {selectedVideo.status === 'completed' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlayVariant('original')}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors ${
                      playVariant === 'original'
                        ? 'bg-electric-500/15 border-electric-500/40 text-electric-400'
                        : 'border-slate-700/50 hover:bg-slate-500/10'
                    }`}
                  >
                    Interactive Overlays
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayVariant('processed')}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors ${
                      playVariant === 'processed'
                        ? 'bg-violetx-500/15 border-violetx-500/40 text-violetx-300'
                        : 'border-slate-700/50 hover:bg-slate-500/10'
                    }`}
                  >
                    Baked-In Export
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ show_trails: !settings.show_trails })}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                      settings.show_trails ? 'bg-sky-500/15 border-sky-500/40 text-sky-400' : 'border-transparent hover:bg-slate-500/10'
                    }`}
                  >
                    <Route className="h-3.5 w-3.5" /> Trails
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ show_heatmap: !settings.show_heatmap })}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                      settings.show_heatmap ? 'bg-rose-500/15 border-rose-500/40 text-rose-400' : 'border-transparent hover:bg-slate-500/10'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5" /> Heatmap
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ privacy_mode: !settings.privacy_mode })}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium border ${
                      settings.privacy_mode ? 'bg-violetx-500/15 border-violetx-500/40 text-violetx-400' : 'border-transparent hover:bg-slate-500/10'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" /> Privacy
                  </button>
                </div>
              </div>
            )}
          </div>

          {session && (
            <>
              <StatCards
                totalDetections={session.total_detections}
                activeTracks={session.unique_tracks}
                fps={session.avg_fps}
                avgConfidence={session.avg_confidence}
                subtitleOverride={{
                  total: 'Total detections',
                  active: 'Unique track IDs',
                  fps: 'Processing FPS',
                  conf: 'Avg. confidence',
                }}
              />
              <AnalyticsCharts
                categoryCounts={session.category_counts}
                timeline={session.timeline_data}
                compact
              />
            </>
          )}
        </div>
      ) : (
        <EmptyState
          icon={<FileVideo className="h-7 w-7" />}
          title="No video loaded yet"
          description="Drag and drop an MP4, AVI, or MOV file above — or click 'Process Sample Traffic Video' to test the complete YOLO + ByteTrack pipeline immediately."
          action={
            <button
              type="button"
              onClick={handleSampleVideo}
              className="btn-primary-grad inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Play className="h-4 w-4" />
              Run Sample Video
            </button>
          }
        />
      )}

      {/* Recent Processed Videos */}
      {videos.length > 0 && (
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-bold mb-3">Recent Videos ({videos.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {videos.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedVideo(v)}
                className={`text-left rounded-xl border p-3.5 transition-all ${
                  selectedVideo?.id === v.id
                    ? 'border-electric-500/60 bg-electric-500/10'
                    : 'border-slate-300/60 dark:border-slate-700/60 hover:bg-slate-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold truncate">{v.filename}</span>
                  <span className="text-[10px] font-bold uppercase text-emerald-400">{v.status}</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {formatBytes(v.file_size)} · {new Date(v.created_at).toLocaleDateString()}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
