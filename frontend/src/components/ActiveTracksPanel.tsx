import React, { useState } from 'react';
import { Filter, Layers, MapPin, ShieldCheck } from 'lucide-react';
import type { AppSettings, DetectionItem } from '../types';
import { formatTitleCase, getClassColor } from '../utils/colors';

interface ActiveTracksPanelProps {
  detections: DetectionItem[];
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  quickClasses?: string[];
  className?: string;
}

const DEFAULT_QUICK_CLASSES = [
  'person',
  'car',
  'bus',
  'truck',
  'bicycle',
  'motorcycle',
  'dog',
  'cat',
  'bird',
  'traffic light',
  'backpack',
  'laptop',
  'cell phone',
  'bottle',
  'cup',
  'chair',
];

export function ActiveTracksPanel({
  detections,
  settings,
  onUpdateSettings,
  quickClasses = DEFAULT_QUICK_CLASSES,
  className = '',
}: ActiveTracksPanelProps) {
  const [showFilters, setShowFilters] = useState(false);

  const toggleClass = (cls: string) => {
    const cur = settings.enabled_classes || [];
    const next = cur.includes(cls) ? cur.filter((c) => c !== cls) : [...cur, cls];
    onUpdateSettings({ enabled_classes: next });
  };

  return (
    <aside className={`glass-card rounded-2xl p-5 flex flex-col gap-5 h-full ${className}`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Active tracks</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Current frame detections
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-electric-500/12 border border-electric-500/25 px-2.5 py-1 text-[11px] font-semibold text-electric-600 dark:text-sky-300">
          <Layers className="h-3 w-3" />
          {detections.length}
        </span>
      </div>

      {/* Live Track Cards */}
      <div className="space-y-2.5 max-h-[270px] overflow-y-auto pr-1">
        {detections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300/70 dark:border-slate-700/80 p-5 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              No active detections
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Start detection or lower the confidence threshold.
            </p>
          </div>
        ) : (
          detections.map((det, idx) => {
            const pct = Math.round(det.confidence * 100);
            const color = det.color || getClassColor(det.class_name);
            return (
              <div
                key={`${det.track_id ?? 'x'}-${det.class_name}-${idx}`}
                className="group relative flex items-center gap-3 rounded-xl border border-slate-200/70 dark:border-slate-700/60 bg-slate-50/70 dark:bg-navy-800/75 p-3 transition-all hover:border-electric-500/40"
              >
                <div
                  className="h-10 w-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: color, boxShadow: `0 0 12px ${color}80` }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold truncate">
                      {formatTitleCase(det.class_name)}
                      {det.track_id !== null && det.track_id !== undefined && (
                        <span className="ml-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                          #{String(det.track_id).padStart(2, '0')}
                        </span>
                      )}
                    </div>
                    <span
                      className="text-xs font-mono font-semibold"
                      style={{ color }}
                    >
                      {pct}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pct}% confidence
                    </span>
                    {det.zones && det.zones.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-300">
                        <MapPin className="h-2.5 w-2.5" />
                        {det.zones[0]}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-700/70 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{ width: `${pct}%`, backgroundColor: color }}
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Confidence Threshold Slider */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
        <div className="flex items-center justify-between mb-2.5">
          <label
            htmlFor="confidence-slider"
            className="text-sm font-semibold"
          >
            Confidence threshold
          </label>
          <span className="text-xs font-mono font-semibold text-electric-500 dark:text-sky-300">
            {Math.round(settings.confidence_threshold * 100)}%
          </span>
        </div>
        <input
          id="confidence-slider"
          type="range"
          min={0.15}
          max={0.95}
          step={0.05}
          value={settings.confidence_threshold}
          onChange={(e) => onUpdateSettings({ confidence_threshold: parseFloat(e.target.value) })}
          className="vt-slider w-full"
        />
        <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
          <span>{Math.round(settings.confidence_threshold * 100)}% confidence</span>
          <span>{settings.tracker_type === 'bytetrack' ? 'ByteTrack' : 'BoT-SORT'}</span>
        </div>
      </div>

      {/* Smart Object Filter */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-electric-400" />
            Smart Object Filter ({settings.enabled_classes.length || 'All'})
          </span>
          <span className="text-electric-400">{showFilters ? 'Hide' : 'Edit'}</span>
        </button>

        {showFilters && (
          <div className="mt-3 space-y-2.5 animate-fade-in">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ enabled_classes: quickClasses })}
                className="text-[11px] font-medium text-electric-500 hover:underline"
              >
                Select all
              </button>
              <span className="text-slate-500">·</span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ enabled_classes: [] })}
                className="text-[11px] font-medium text-slate-400 hover:underline"
              >
                Detect all COCO
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
              {quickClasses.map((cls) => {
                const active = settings.enabled_classes.includes(cls);
                const c = getClassColor(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => toggleClass(cls)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium border transition-all ${
                      active
                        ? 'bg-slate-800/80 dark:bg-navy-750 border-electric-500/40 text-white'
                        : 'bg-slate-500/5 border-slate-300/60 dark:border-slate-700/60 text-slate-500 dark:text-slate-400 hover:bg-slate-500/10'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? c : '#64748b' }}
                    />
                    {formatTitleCase(cls)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Privacy mode status note */}
      {settings.privacy_mode && (
        <div className="mt-auto rounded-xl bg-violetx-500/12 border border-violetx-500/30 px-3 py-2 flex items-center gap-2 text-xs text-violetx-600 dark:text-violetx-200">
          <ShieldCheck className="h-4 w-4 shrink-0 text-violetx-400" />
          <span>Privacy blur active for detected faces</span>
        </div>
      )}
    </aside>
  );
}
