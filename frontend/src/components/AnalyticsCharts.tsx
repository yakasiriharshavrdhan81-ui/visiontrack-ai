import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TimelinePoint } from '../types';
import { formatTitleCase, getClassColor } from '../utils/colors';

interface AnalyticsChartsProps {
  categoryCounts: Record<string, number>;
  timeline: TimelinePoint[];
  compact?: boolean;
}

export function AnalyticsCharts({
  categoryCounts,
  timeline,
  compact = false,
}: AnalyticsChartsProps) {
  const categoryData = Object.entries(categoryCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([name, count]) => ({
      name: formatTitleCase(name),
      count,
      color: getClassColor(name),
    }));

  const chartHeight = compact ? 210 : 270;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Category Distribution Chart */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm sm:text-base font-bold tracking-tight">
              Object category distribution
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cumulative detections by class
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {categoryData.length} classes
          </span>
        </div>

        {categoryData.length === 0 ? (
          <div className="flex items-center justify-center text-xs text-slate-500" style={{ height: chartHeight }}>
            Waiting for detections to plot category breakdown…
          </div>
        ) : (
          <div style={{ width: '100%', height: chartHeight }}>
            <ResponsiveContainer>
              <BarChart data={categoryData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(79,124,255,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0b1120',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[7, 7, 0, 0]} animationDuration={450}>
                  {categoryData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Detection Timeline Area Chart */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm sm:text-base font-bold tracking-tight">
              Detection timeline
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Objects & active tracks over time
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-electric-500" />
              Detections
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-violetx-400" />
              Tracks
            </span>
          </div>
        </div>

        {timeline.length === 0 ? (
          <div className="flex items-center justify-center text-xs text-slate-500" style={{ height: chartHeight }}>
            Waiting for timeline samples…
          </div>
        ) : (
          <div style={{ width: '100%', height: chartHeight }}>
            <ResponsiveContainer>
              <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="vtDetGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f7cff" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#4f7cff" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="vtTrackGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a78bfa" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#a78bfa" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1120',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="detections"
                  name="Detections"
                  stroke="#4f7cff"
                  strokeWidth={2.2}
                  fill="url(#vtDetGrad)"
                  animationDuration={350}
                />
                <Area
                  type="monotone"
                  dataKey="activeTracks"
                  name="Active Tracks"
                  stroke="#a78bfa"
                  strokeWidth={2}
                  fill="url(#vtTrackGrad)"
                  animationDuration={350}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
