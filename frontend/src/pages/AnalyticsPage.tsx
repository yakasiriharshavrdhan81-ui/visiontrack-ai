import React, { useEffect, useRef, useState } from 'react';
import { Download, Flame, RefreshCw } from 'lucide-react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { api } from '../api';
import { AnalyticsCharts } from '../components/AnalyticsCharts';
import { StatCards } from '../components/StatCards';
import { useToast } from '../components/ToastProvider';
import type { AnalyticsSummary } from '../types';
import { formatTitleCase, getClassColor } from '../utils/colors';
import { exportAsJSON } from '../utils/export';

interface AnalyticsPageProps {
  backendOnline: boolean;
}

const FALLBACK_SUMMARY: AnalyticsSummary = {
  total_sessions: 2,
  total_detections: 326,
  total_unique_tracks: 45,
  avg_confidence: 0.9,
  avg_fps: 25.3,
  snapshot_count: 0,
  video_count: 0,
  zone_count: 1,
  category_totals: {
    person: 106,
    car: 145,
    bicycle: 18,
    bus: 14,
    truck: 12,
    dog: 9,
    motorcycle: 9,
  },
  recent_timeline: [
    { time: '10:00:00', detections: 8, activeTracks: 4, avgConfidence: 0.89 },
    { time: '10:00:06', detections: 12, activeTracks: 5, avgConfidence: 0.92 },
    { time: '10:00:12', detections: 10, activeTracks: 4, avgConfidence: 0.91 },
    { time: '10:00:18', detections: 15, activeTracks: 6, avgConfidence: 0.94 },
    { time: '10:00:24', detections: 11, activeTracks: 5, avgConfidence: 0.88 },
    { time: '10:00:30', detections: 14, activeTracks: 5, avgConfidence: 0.93 },
  ],
  heatmap_points: [
    { x: 0.28, y: 0.56, intensity: 0.82 },
    { x: 0.52, y: 0.64, intensity: 0.95 },
    { x: 0.72, y: 0.55, intensity: 0.76 },
    { x: 0.36, y: 0.60, intensity: 0.58 },
    { x: 0.62, y: 0.62, intensity: 0.65 },
  ],
  recent_sessions: [],
};

export function AnalyticsPage({ backendOnline }: AnalyticsPageProps) {
  const { notify } = useToast();
  const [summary, setSummary] = useState<AnalyticsSummary>(FALLBACK_SUMMARY);
  const [loading, setLoading] = useState(false);
  const heatmapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const load = async () => {
    if (!backendOnline) {
      setSummary(FALLBACK_SUMMARY);
      return;
    }
    setLoading(true);
    try {
      const data = await api.getAnalyticsSummary();
      setSummary(data);
    } catch {
      setSummary(FALLBACK_SUMMARY);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendOnline]);

  // Render spatial heatmap preview
  useEffect(() => {
    const canvas = heatmapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(148,163,184,0.09)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    for (const pt of summary.heatmap_points) {
      const hx = pt.x * w;
      const hy = pt.y * h;
      const r = 48 + pt.intensity * 68;
      const g = ctx.createRadialGradient(hx, hy, 4, hx, hy, r);
      const a = Math.min(0.88, pt.intensity * 0.75);
      if (pt.intensity > 0.72) {
        g.addColorStop(0, `rgba(244,63,94,${a})`);
        g.addColorStop(0.5, `rgba(251,146,60,${a * 0.65})`);
        g.addColorStop(1, 'rgba(56,189,248,0)');
      } else {
        g.addColorStop(0, `rgba(139,92,246,${a})`);
        g.addColorStop(0.6, `rgba(56,189,248,${a * 0.45})`);
        g.addColorStop(1, 'rgba(56,189,248,0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [summary.heatmap_points]);

  const pieData = Object.entries(summary.category_totals)
    .slice(0, 6)
    .map(([name, value]) => ({
      name: formatTitleCase(name),
      value,
      color: getClassColor(name),
    }));

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-extrabold tracking-tight">Analytics &amp; insights</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Aggregated object detections, spatial density heatmap &amp; confidence telemetry across {summary.total_sessions} sessions
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/70 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-500/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              exportAsJSON(summary, `visiontrack-analytics-${Date.now()}`);
              notify('Analytics report exported as JSON.', 'success');
            }}
            className="btn-primary-grad inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report
          </button>
        </div>
      </div>

      <StatCards
        totalDetections={summary.total_detections}
        activeTracks={summary.total_unique_tracks}
        fps={summary.avg_fps}
        avgConfidence={summary.avg_confidence}
        subtitleOverride={{
          total: `Across ${summary.total_sessions} sessions`,
          active: 'Total unique tracks',
          fps: 'Average FPS',
          conf: 'Mean confidence',
        }}
      />

      <AnalyticsCharts
        categoryCounts={summary.category_totals}
        timeline={summary.recent_timeline}
      />

      {/* Heatmap + Category Share Pie */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3.5">
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <Flame className="h-4 w-4 text-rose-400" />
                Detection density heatmap
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hotspots across monitored frames
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {summary.heatmap_points.length} nodes
            </span>
          </div>
          <canvas
            ref={heatmapCanvasRef}
            width={640}
            height={300}
            className="w-full rounded-xl border border-slate-700/60"
          />
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Low activity</span>
            <div className="h-1.5 flex-1 mx-3 rounded-full bg-gradient-to-r from-sky-500 via-violetx-500 to-rose-500" />
            <span>High density</span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-base font-bold">Class share breakdown</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Top detected object categories
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="w-full sm:w-56 h-56">
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1120',
                      border: '1px solid rgba(148,163,184,0.2)',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 w-full space-y-2">
              {pieData.map((item) => (
                <div key={item.name} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                    <span>{item.name}</span>
                  </div>
                  <span className="font-mono font-semibold text-slate-400">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
