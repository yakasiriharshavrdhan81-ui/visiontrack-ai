import type {
  AnalyticsSummary,
  AppSettings,
  HealthResponse,
  ModelInfo,
  SessionRecord,
  SnapshotRecord,
  VideoOverlays,
  VideoRecord,
  ZoneDefinition,
} from './types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      detail = data.detail || data.message || detail;
    } catch {
      // keep default
    }
    throw new Error(detail);
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Backend API unavailable (non-JSON response).');
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>('/health'),

  getModels: () =>
    request<{
      models: Record<string, ModelInfo>;
      active_model: string;
      classes: string[];
      category_groups: Record<string, string[]>;
    }>('/models'),

  loadModel: (model_name: string) =>
    request<{ loaded: boolean; status: HealthResponse['detector'] }>('/models/load', {
      method: 'POST',
      body: JSON.stringify({ model_name }),
    }),

  getSettings: () => request<AppSettings>('/settings'),

  updateSettings: (updates: Partial<AppSettings>) =>
    request<AppSettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  resetSettings: () => request<AppSettings>('/settings/reset', { method: 'POST' }),

  listZones: () => request<ZoneDefinition[]>('/zones'),

  createZone: (zone: Omit<ZoneDefinition, 'id' | 'created_at'>) =>
    request<ZoneDefinition>('/zones', {
      method: 'POST',
      body: JSON.stringify(zone),
    }),

  updateZone: (id: string, patch: Partial<Pick<ZoneDefinition, 'name' | 'enabled' | 'color'>>) =>
    request<ZoneDefinition>(`/zones/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteZone: (id: string) =>
    request<{ deleted: boolean }>(`/zones/${id}`, { method: 'DELETE' }),

  getAnalyticsSummary: () => request<AnalyticsSummary>('/analytics/summary'),

  listSessions: (limit = 100) => request<SessionRecord[]>(`/sessions?limit=${limit}`),

  getSession: (id: string) => request<SessionRecord>(`/sessions/${id}`),

  recordSession: (payload: Record<string, unknown>) =>
    request<SessionRecord>('/sessions/record', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSession: (id: string) =>
    request<{ deleted: boolean }>(`/sessions/${id}`, { method: 'DELETE' }),

  exportSessionUrl: (id: string, fmt: 'csv' | 'json') => `${API_BASE}/sessions/${id}/export?fmt=${fmt}`,

  listSnapshots: () => request<SnapshotRecord[]>('/snapshots'),

  createSnapshot: (payload: {
    title: string;
    image_data_url: string;
    detection_count: number;
    session_id?: string | null;
    is_demo?: boolean;
    metadata?: Record<string, unknown>;
  }) =>
    request<SnapshotRecord>('/snapshots', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSnapshot: (id: string) =>
    request<{ deleted: boolean }>(`/snapshots/${id}`, { method: 'DELETE' }),

  listVideos: () => request<VideoRecord[]>('/videos'),

  getVideo: (id: string) => request<VideoRecord>(`/videos/${id}`),

  getVideoOverlays: (id: string) => request<VideoOverlays>(`/videos/${id}/overlays`),

  uploadVideo: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<VideoRecord>('/videos/upload', {
      method: 'POST',
      body: fd,
    });
  },

  processSampleVideo: () => request<VideoRecord>('/videos/sample', { method: 'POST' }),

  videoStreamUrl: (id: string, variant: 'original' | 'processed' = 'original') =>
    `${API_BASE}/videos/${id}/stream?variant=${variant}`,

  videoDownloadUrl: (id: string) => `${API_BASE}/videos/${id}/download`,

  sampleVideoUrl: () => `${API_BASE}/videos/sample-file`,
};

export function getWebSocketUrl(path = '/ws/detect'): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}
