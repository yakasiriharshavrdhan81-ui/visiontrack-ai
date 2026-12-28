import React from 'react';
import { Activity, Crosshair, Gauge, Scan } from 'lucide-react';

interface StatCardsProps {
  totalDetections: number;
  activeTracks: number;
  fps: number;
  avgConfidence: number; // 0..1
  subtitleOverride?: {
    total?: string;
    active?: string;
    fps?: string;
    conf?: string;
  };
}

export function StatCards({
  totalDetections,
  activeTracks,
  fps,
  avgConfidence,
  subtitleOverride,
}: StatCardsProps) {
  const cards = [
    {
      label: 'Total detections',
      value: totalDetections.toLocaleString(),
      sub: subtitleOverride?.total ?? 'This session',
      accent: 'text-emerald-400',
      icon: Scan,
      iconBg: 'bg-emerald-500/12 text-emerald-400',
    },
    {
      label: 'Active tracks',
      value: activeTracks.toLocaleString(),
      sub: subtitleOverride?.active ?? 'Tracking live',
      accent: 'text-sky-400',
      icon: Crosshair,
      iconBg: 'bg-sky-500/12 text-sky-400',
    },
    {
      label: 'Frame rate',
      value: fps > 0 ? Math.round(fps).toString() : '0',
      sub: subtitleOverride?.fps ?? 'FPS',
      accent: 'text-violetx-400',
      icon: Gauge,
      iconBg: 'bg-violetx-500/12 text-violetx-400',
    },
    {
      label: 'Avg. confidence',
      value: `${Math.round(avgConfidence * 100)}%`,
      sub: subtitleOverride?.conf ?? 'Model confidence',
      accent: 'text-emerald-400',
      icon: Activity,
      iconBg: 'bg-teal-500/12 text-teal-400',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="glass-card rounded-2xl p-4 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-electric-500/35"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                {card.label}
              </span>
              <span className={`h-8 w-8 rounded-lg flex items-center justify-center ${card.iconBg}`}>
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold tracking-tight font-mono mt-2.5">
              {card.value}
            </div>
            <div className={`text-xs font-medium mt-1.5 ${card.accent}`}>
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
}
