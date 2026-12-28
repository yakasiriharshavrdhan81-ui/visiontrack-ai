import type { DetectionItem } from '../types';

export function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDetectionsAsCSV(
  detections: DetectionItem[],
  label = 'visiontrack-detections',
) {
  const header = ['timestamp', 'track_id', 'class_name', 'confidence', 'bbox_x1', 'bbox_y1', 'bbox_x2', 'bbox_y2', 'zones'];
  const now = new Date().toISOString();
  const rows = detections.map((d) => [
    now,
    d.track_id ?? '',
    d.class_name,
    d.confidence.toFixed(4),
    d.bbox[0].toFixed(4),
    d.bbox[1].toFixed(4),
    d.bbox[2].toFixed(4),
    d.bbox[3].toFixed(4),
    `"${(d.zones || []).join(', ')}"`,
  ]);
  const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadBlob(csv, `${label}.csv`, 'text/csv;charset=utf-8;');
}

export function exportAsJSON(data: unknown, label = 'visiontrack-report') {
  downloadBlob(JSON.stringify(data, null, 2), `${label}.json`, 'application/json');
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}m ${rem.toString().padStart(2, '0')}s` : `${rem}s`;
}
