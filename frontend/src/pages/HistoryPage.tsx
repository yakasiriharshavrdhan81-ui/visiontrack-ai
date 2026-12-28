import React, { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  History,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../components/ToastProvider';
import type { SessionRecord, SnapshotRecord } from '../types';
import { formatDuration } from '../utils/export';

interface HistoryPageProps {
  backendOnline: boolean;
}

export function HistoryPage({ backendOnline }: HistoryPageProps) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'sessions' | 'snapshots'>('sessions');
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const [query, setQuery] = useState('');
  const [selectedSession, setSelectedSession] = useState<SessionRecord | null>(null);
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    if (!backendOnline) return;
    setLoading(true);
    try {
      const [sessList, snapList] = await Promise.all([api.listSessions(), api.listSnapshots()]);
      setSessions(sessList);
      setSnapshots(snapList);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendOnline]);

  const openSession = async (s: SessionRecord) => {
    try {
      const detail = await api.getSession(s.id);
      setSelectedSession(detail);
    } catch {
      setSelectedSession(s);
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await api.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (selectedSession?.id === id) setSelectedSession(null);
      notify('Session deleted from history.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    try {
      await api.deleteSnapshot(id);
      setSnapshots((prev) => prev.filter((s) => s.id !== id));
      notify('Snapshot removed.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const filteredSessions = sessions.filter((s) =>
    s.name.toLowerCase().includes(query.toLowerCase()) ||
    s.source_type.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-extrabold tracking-tight">Detection history</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Review previous sessions, export CSV/JSON reports &amp; inspect saved snapshots
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
              tab === 'sessions'
                ? 'bg-electric-500/15 border-electric-500/40 text-electric-400'
                : 'border-slate-300/70 dark:border-slate-700 hover:bg-slate-500/10'
            }`}
          >
            Sessions ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('snapshots')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
              tab === 'snapshots'
                ? 'bg-violetx-500/15 border-violetx-500/40 text-violetx-300'
                : 'border-slate-300/70 dark:border-slate-700 hover:bg-slate-500/10'
            }`}
          >
            Snapshots ({snapshots.length})
          </button>
        </div>
      </div>

      {!backendOnline && (
        <EmptyState
          icon={<History className="h-7 w-7" />}
          title="Connect backend for persistent history"
          description="Start the FastAPI backend server to browse SQLite detection sessions, download exported reports, and view saved snapshots."
        />
      )}

      {backendOnline && tab === 'sessions' && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sessions by name or source…"
              className="w-full rounded-xl border border-slate-300/70 dark:border-slate-700/80 bg-white/70 dark:bg-navy-900/70 pl-10 pr-4 py-2 text-sm focus:outline-none focus:border-electric-500"
            />
          </div>

          {filteredSessions.length === 0 ? (
            <EmptyState
              icon={<History className="h-7 w-7" />}
              title={loading ? 'Loading sessions…' : 'No matching sessions found'}
              description="Run a live webcam session, upload a video, or save a demo session to populate history."
            />
          ) : (
            <div className="glass-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-500/5 border-b border-slate-200/70 dark:border-slate-700/70 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-3.5 px-4 font-semibold">Session</th>
                      <th className="py-3.5 px-4 font-semibold">Source</th>
                      <th className="py-3.5 px-4 font-semibold">Detections</th>
                      <th className="py-3.5 px-4 font-semibold">Tracks</th>
                      <th className="py-3.5 px-4 font-semibold">Avg. Conf</th>
                      <th className="py-3.5 px-4 font-semibold">Duration</th>
                      <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                    {filteredSessions.map((s) => (
                      <tr
                        key={s.id}
                        className="hover:bg-electric-500/5 transition-colors cursor-pointer"
                        onClick={() => openSession(s)}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">{s.name}</span>
                            {s.is_demo && (
                              <span className="rounded-full bg-violetx-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-violetx-300">
                                Demo
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {new Date(s.created_at).toLocaleString()} · {s.model_name}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 capitalize text-slate-500 dark:text-slate-300">
                          {s.source_type}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-semibold">{s.total_detections}</td>
                        <td className="py-3.5 px-4 font-mono">{s.unique_tracks}</td>
                        <td className="py-3.5 px-4 font-mono text-emerald-400">
                          {Math.round((s.avg_confidence || 0) * 100)}%
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-400">
                          {formatDuration(s.duration_seconds)}
                        </td>
                        <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={api.exportSessionUrl(s.id, 'csv')}
                              title="Export CSV"
                              className="rounded-lg border border-slate-500/25 px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/15"
                            >
                              CSV
                            </a>
                            <a
                              href={api.exportSessionUrl(s.id, 'json')}
                              title="Export JSON"
                              className="rounded-lg border border-slate-500/25 px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/15"
                            >
                              JSON
                            </a>
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(s.id)}
                              title="Delete session"
                              className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {backendOnline && tab === 'snapshots' && (
        snapshots.length === 0 ? (
          <EmptyState
            icon={<Camera className="h-7 w-7" />}
            title="No snapshots captured yet"
            description="Click Snapshot on the Dashboard or Live Camera page to save annotated frames with bounding boxes."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {snapshots.map((snap) => (
              <div key={snap.id} className="glass-card rounded-2xl overflow-hidden group">
                <div className="relative aspect-video bg-navy-950 overflow-hidden">
                  <img
                    src={snap.url}
                    alt={snap.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {snap.is_demo && (
                    <span className="absolute top-2.5 left-2.5 rounded-full bg-violetx-600/85 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      Demo
                    </span>
                  )}
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{snap.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {snap.detection_count} objects · {new Date(snap.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={snap.url}
                      download={`${snap.id}.png`}
                      aria-label="Download snapshot"
                      className="p-1.5 rounded-lg hover:bg-slate-500/15 text-slate-400 hover:text-sky-400"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteSnapshot(snap.id)}
                      aria-label="Delete snapshot"
                      className="p-1.5 rounded-lg hover:bg-rose-500/10 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Session Detail Drawer / Modal */}
      {selectedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="glass-card rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5 border border-electric-500/30 animate-slide-up">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{selectedSession.name}</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedSession.model_name} · {selectedSession.tracker_type} · {new Date(selectedSession.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                aria-label="Close session detail"
                className="p-1.5 rounded-lg hover:bg-slate-500/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl bg-slate-500/10 p-3">
                <div className="text-xl font-bold font-mono">{selectedSession.total_detections}</div>
                <div className="text-[11px] text-slate-400">Detections</div>
              </div>
              <div className="rounded-xl bg-slate-500/10 p-3">
                <div className="text-xl font-bold font-mono">{selectedSession.unique_tracks}</div>
                <div className="text-[11px] text-slate-400">Tracks</div>
              </div>
              <div className="rounded-xl bg-slate-500/10 p-3">
                <div className="text-xl font-bold font-mono text-emerald-400">
                  {Math.round(selectedSession.avg_confidence * 100)}%
                </div>
                <div className="text-[11px] text-slate-400">Avg. Conf</div>
              </div>
              <div className="rounded-xl bg-slate-500/10 p-3">
                <div className="text-xl font-bold font-mono">{Math.round(selectedSession.avg_fps)}</div>
                <div className="text-[11px] text-slate-400">FPS</div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Category Breakdown
              </h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(selectedSession.category_counts).map(([cls, count]) => (
                  <span
                    key={cls}
                    className="rounded-lg bg-electric-500/12 border border-electric-500/25 px-3 py-1 text-xs font-medium capitalize"
                  >
                    {cls}: <strong className="font-mono ml-1">{count}</strong>
                  </span>
                ))}
              </div>
            </div>

            {selectedSession.events && selectedSession.events.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Recent Logged Events ({selectedSession.events.length})
                </h3>
                <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-700/60 divide-y divide-slate-800/70 text-xs">
                  {selectedSession.events.slice(0, 30).map((ev, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="capitalize font-medium">
                        {ev.class_name} {ev.track_id ? `#${ev.track_id}` : ''}
                      </span>
                      <span className="text-slate-400">{ev.zone_name || 'Frame'}</span>
                      <span className="font-mono text-emerald-400">{Math.round(ev.confidence * 100)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-700/50">
              <a
                href={api.exportSessionUrl(selectedSession.id, 'csv')}
                className="rounded-xl border border-slate-500/30 px-4 py-2 text-xs font-semibold hover:bg-slate-500/15"
              >
                Export CSV
              </a>
              <a
                href={api.exportSessionUrl(selectedSession.id, 'json')}
                className="btn-primary-grad rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Export JSON
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
