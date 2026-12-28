import React, { useEffect, useState } from 'react';
import {
  Cpu,
  Filter,
  Loader2,
  RotateCcw,
  Shield,
  Sliders,
} from 'lucide-react';
import { api } from '../api';
import { useToast } from '../components/ToastProvider';
import type { AppSettings, ModelInfo } from '../types';
import { formatTitleCase, getClassColor } from '../utils/colors';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => Promise<void>;
  backendOnline: boolean;
}

const FALLBACK_MODELS: Record<string, ModelInfo> = {
  'yolov8n.pt': {
    label: 'YOLOv8 Nano',
    speed: 'Fastest',
    accuracy: 'Good',
    description: 'Ultra-fast real-time model ideal for CPU & live webcam tracking.',
  },
  'yolov8s.pt': {
    label: 'YOLOv8 Small',
    speed: 'Balanced',
    accuracy: 'Better',
    description: 'Great balance between detection accuracy and real-time FPS.',
  },
  'yolov8m.pt': {
    label: 'YOLOv8 Medium',
    speed: 'Moderate',
    accuracy: 'High',
    description: 'High-accuracy model for detailed video upload analysis.',
  },
  'yolo11n.pt': {
    label: 'YOLO11 Nano',
    speed: 'Fastest',
    accuracy: 'Good+',
    description: 'Latest-generation compact YOLO architecture for real-time tracking.',
  },
};

const FALLBACK_GROUPS: Record<string, string[]> = {
  People: ['person'],
  Vehicles: ['bicycle', 'car', 'motorcycle', 'bus', 'truck'],
  Animals: ['bird', 'cat', 'dog', 'horse', 'sheep', 'cow'],
  Street: ['traffic light', 'stop sign', 'fire hydrant', 'bench'],
  Everyday: ['backpack', 'handbag', 'bottle', 'cup', 'chair', 'laptop', 'cell phone', 'book'],
};

export function SettingsPage({
  settings,
  onUpdateSettings,
  onResetSettings,
  backendOnline,
}: SettingsPageProps) {
  const { notify } = useToast();
  const [models, setModels] = useState<Record<string, ModelInfo>>(FALLBACK_MODELS);
  const [groups, setGroups] = useState<Record<string, string[]>>(FALLBACK_GROUPS);
  const [loadingModel, setLoadingModel] = useState<string | null>(null);

  useEffect(() => {
    if (!backendOnline) return;
    api
      .getModels()
      .then((res) => {
        setModels(res.models);
        setGroups(res.category_groups);
      })
      .catch(() => {});
  }, [backendOnline]);

  const handleSelectModel = async (name: string) => {
    onUpdateSettings({ model_name: name });
    if (!backendOnline) {
      notify(`Selected ${name} (will load when backend connects).`, 'info');
      return;
    }
    setLoadingModel(name);
    try {
      const res = await api.loadModel(name);
      if (res.loaded) {
        notify(`${name} loaded and ready for detection.`, 'success');
      } else {
        notify(res.status.model_error || `Failed to load ${name}.`, 'error');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Model load error.', 'error');
    } finally {
      setLoadingModel(null);
    }
  };

  const toggleClass = (cls: string) => {
    const next = settings.enabled_classes.includes(cls)
      ? settings.enabled_classes.filter((c) => c !== cls)
      : [...settings.enabled_classes, cls];
    onUpdateSettings({ enabled_classes: next });
  };

  const toggleSwitch = (key: keyof AppSettings, label: string, desc: string) => {
    const val = Boolean(settings[key]);
    return (
      <div className="flex items-center justify-between gap-4 py-3">
        <div>
          <div className="text-sm font-semibold">{label}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{desc}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={val}
          onClick={() => onUpdateSettings({ [key]: !val })}
          className={`relative h-6 w-11 rounded-full transition-colors shrink-0 ${
            val ? 'bg-gradient-to-r from-electric-500 to-violetx-500' : 'bg-slate-600/40'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              val ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-extrabold tracking-tight">Model &amp; display settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Configure YOLO weights, ByteTrack parameters, smart filters &amp; privacy options
          </p>
        </div>

        <button
          type="button"
          onClick={async () => {
            await onResetSettings();
            notify('Settings restored to defaults.', 'info');
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/70 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-500/10"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Defaults
        </button>
      </div>

      {/* Model Selection */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-5 w-5 text-electric-400" />
          <h2 className="text-base font-bold">Pretrained YOLO Model</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Object.entries(models).map(([key, info]) => {
            const active = settings.model_name === key;
            const busy = loadingModel === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectModel(key)}
                className={`text-left rounded-xl border p-4 transition-all ${
                  active
                    ? 'border-electric-500/60 bg-electric-500/12 shadow-glow'
                    : 'border-slate-300/60 dark:border-slate-700/70 hover:bg-slate-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-sm">{info.label}</div>
                  {busy ? (
                    <Loader2 className="h-4 w-4 text-electric-400 animate-spin" />
                  ) : (
                    <span className="font-mono text-[10px] uppercase rounded-full bg-slate-500/15 px-2 py-0.5 text-slate-400">
                      {info.speed} · {info.accuracy}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{info.description}</p>
                <div className="text-[11px] font-mono text-electric-400 mt-2">{key}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Inference & Tracking Sliders */}
      <section className="glass-card rounded-2xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="h-5 w-5 text-violetx-400" />
          <h2 className="text-base font-bold">Detection &amp; Tracking Parameters</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="flex justify-between text-sm font-semibold mb-2">
              <span>Confidence threshold</span>
              <span className="font-mono text-electric-400">{Math.round(settings.confidence_threshold * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.95}
              step={0.05}
              value={settings.confidence_threshold}
              onChange={(e) => onUpdateSettings({ confidence_threshold: parseFloat(e.target.value) })}
              className="vt-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-sm font-semibold mb-2">
              <span>IoU threshold (NMS)</span>
              <span className="font-mono text-electric-400">{Math.round(settings.iou_threshold * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              value={settings.iou_threshold}
              onChange={(e) => onUpdateSettings({ iou_threshold: parseFloat(e.target.value) })}
              className="vt-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-sm font-semibold mb-2">
              <span>Movement trail length</span>
              <span className="font-mono text-violetx-400">{settings.trail_length} frames</span>
            </div>
            <input
              type="range"
              min={6}
              max={60}
              step={2}
              value={settings.trail_length}
              onChange={(e) => onUpdateSettings({ trail_length: parseInt(e.target.value, 10) })}
              className="vt-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-sm font-semibold mb-2">
              <span>Object Tracker</span>
            </div>
            <div className="flex gap-2">
              {(['bytetrack', 'botsort'] as const).map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => onUpdateSettings({ tracker_type: tr })}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-all ${
                    settings.tracker_type === tr
                      ? 'bg-electric-500/15 border-electric-500/50 text-electric-400'
                      : 'border-slate-300/60 dark:border-slate-700 hover:bg-slate-500/10'
                  }`}
                >
                  {tr === 'bytetrack' ? 'ByteTrack (Fast)' : 'BoT-SORT (Accurate)'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Display & Privacy Toggles */}
      <section className="glass-card rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-2">
          <Shield className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-bold">Display &amp; Privacy</h2>
        </div>
        <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
          {toggleSwitch('show_boxes', 'Bounding boxes', 'Render colored rounded rectangles around detected objects.')}
          {toggleSwitch('show_labels', 'Object labels & Track IDs', 'Show class name and persistent ByteTrack ID badge.')}
          {toggleSwitch('show_confidence', 'Confidence percentages', 'Include model confidence score inside each label.')}
          {toggleSwitch('show_trails', 'Movement trails', 'Draw smooth trajectory trails behind tracked objects.')}
          {toggleSwitch('show_heatmap', 'Heatmap overlay', 'Visualize high-frequency detection regions over the feed.')}
          {toggleSwitch('privacy_mode', 'Privacy mode (face blur)', 'Automatically blur detected faces using OpenCV Haar cascade (with person head fallback).')}
        </div>
      </section>

      {/* Smart Object Filter */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-bold">Smart Object Filter</h2>
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ enabled_classes: [] })}
            className="text-xs font-medium text-electric-400 hover:underline"
          >
            Allow all COCO classes
          </button>
        </div>

        <div className="space-y-4">
          {Object.entries(groups).map(([groupName, classes]) => (
            <div key={groupName}>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                {groupName}
              </div>
              <div className="flex flex-wrap gap-2">
                {classes.map((cls) => {
                  const active = settings.enabled_classes.includes(cls);
                  const col = getClassColor(cls);
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => toggleClass(cls)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all ${
                        active
                          ? 'bg-navy-800 border-electric-500/45 text-white'
                          : 'border-slate-300/60 dark:border-slate-700/70 text-slate-500 dark:text-slate-400 hover:bg-slate-500/10'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: active ? col : '#64748b' }}
                      />
                      {formatTitleCase(cls)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
