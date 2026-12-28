import React, { useState } from 'react';
import { Check, Eye, EyeOff, Plus, Trash2, Undo2, X } from 'lucide-react';
import type { ZoneDefinition } from '../types';

interface ZoneManagerBarProps {
  zones: ZoneDefinition[];
  isDrawing: boolean;
  drawingPoints: Array<[number, number]>;
  onStartDrawing: () => void;
  onCancelDrawing: () => void;
  onUndoPoint: () => void;
  onSaveZone: (name: string, color: string) => Promise<void>;
  onToggleZone: (zone: ZoneDefinition) => Promise<void>;
  onDeleteZone: (id: string) => Promise<void>;
}

const ZONE_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6'];

export function ZoneManagerBar({
  zones,
  isDrawing,
  drawingPoints,
  onStartDrawing,
  onCancelDrawing,
  onUndoPoint,
  onSaveZone,
  onToggleZone,
  onDeleteZone,
}: ZoneManagerBarProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(ZONE_COLORS[0]);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (drawingPoints.length < 3) return;
    setSaving(true);
    try {
      await onSaveZone(name.trim() || `Zone ${zones.length + 1}`, color);
      setName('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="glass-card rounded-2xl p-3.5 sm:p-4 space-y-3 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Detection Zones ({zones.length})
        </div>
        {!isDrawing ? (
          <button
            type="button"
            onClick={onStartDrawing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-electric-500/15 hover:bg-electric-500/25 border border-electric-500/35 px-3 py-1.5 text-xs font-semibold text-electric-500 dark:text-sky-300 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Draw Zone
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-violetx-400 font-medium">
              Click video to place points ({drawingPoints.length}/3+ min)
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Zone name"
              className="h-7 w-32 rounded-lg bg-slate-900/60 border border-slate-700 px-2 text-xs text-white focus:outline-none focus:border-electric-500"
            />
            <div className="flex items-center gap-1">
              {ZONE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Select zone color ${c}`}
                  onClick={() => setColor(c)}
                  className={`h-4 w-4 rounded-full border ${
                    color === c ? 'border-white scale-110' : 'border-transparent opacity-70'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={onUndoPoint}
              disabled={drawingPoints.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-500/15 hover:bg-slate-500/25 disabled:opacity-40 px-2 py-1 text-xs"
            >
              <Undo2 className="h-3 w-3" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={drawingPoints.length < 3 || saving}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold px-2.5 py-1 text-xs"
            >
              <Check className="h-3 w-3" />
              Save
            </button>
            <button
              type="button"
              onClick={onCancelDrawing}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 px-2 py-1 text-xs"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
          </div>
        )}
      </div>

      {zones.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {zones.map((z) => (
            <div
              key={z.id}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                z.enabled
                  ? 'border-slate-500/30 bg-slate-500/10'
                  : 'border-slate-500/15 bg-slate-500/5 opacity-60'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: z.color }} />
              <span className="font-medium">{z.name}</span>
              <button
                type="button"
                onClick={() => onToggleZone(z)}
                title={z.enabled ? 'Disable zone' : 'Enable zone'}
                className="hover:text-sky-400 transition-colors"
              >
                {z.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => onDeleteZone(z.id)}
                title="Delete zone"
                className="hover:text-rose-400 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
