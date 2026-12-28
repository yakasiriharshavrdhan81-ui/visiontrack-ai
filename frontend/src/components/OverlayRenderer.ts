import type { DetectionItem, HeatmapPoint, ZoneDefinition } from '../types';
import { formatTitleCase } from '../utils/colors';

export interface OverlayDrawOptions {
  detections: DetectionItem[];
  faceBoxes?: Array<[number, number, number, number]>;
  zones?: ZoneDefinition[];
  drawingPoints?: Array<[number, number]>;
  heatmapPoints?: HeatmapPoint[];
  showBoxes?: boolean;
  showLabels?: boolean;
  showConfidence?: boolean;
  showTrails?: boolean;
  showHeatmap?: boolean;
  heatmapOpacity?: number;
  privacyMode?: boolean;
  /** Optional source video/canvas element to sample for real pixel-blur in privacy mode */
  sourceElement?: HTMLVideoElement | HTMLCanvasElement | null;
}

export function drawDetectionOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: OverlayDrawOptions,
) {
  const {
    detections,
    faceBoxes = [],
    zones = [],
    drawingPoints = [],
    heatmapPoints = [],
    showBoxes = true,
    showLabels = true,
    showConfidence = true,
    showTrails = true,
    showHeatmap = false,
    heatmapOpacity = 0.45,
    privacyMode = false,
    sourceElement = null,
  } = opts;

  // 1. Privacy Mode face blur
  if (privacyMode && faceBoxes.length > 0) {
    for (const [fx1, fy1, fx2, fy2] of faceBoxes) {
      const x = Math.max(0, fx1 * width);
      const y = Math.max(0, fy1 * height);
      const bw = Math.max(8, (fx2 - fx1) * width);
      const bh = Math.max(8, (fy2 - fy1) * height);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, Math.min(bw, bh) * 0.32);
      ctx.clip();

      if (sourceElement) {
        try {
          ctx.filter = 'blur(16px)';
          ctx.drawImage(sourceElement, 0, 0, width, height);
          ctx.filter = 'none';
        } catch {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(x, y, bw, bh);
        }
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(x, y, bw, bh);
      }

      ctx.fillStyle = 'rgba(30, 41, 59, 0.25)';
      ctx.fillRect(x, y, bw, bh);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, Math.min(bw, bh) * 0.32);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Heatmap overlay
  if (showHeatmap && heatmapPoints.length > 0) {
    ctx.save();
    for (const pt of heatmapPoints) {
      const hx = pt.x * width;
      const hy = pt.y * height;
      const radius = Math.max(38, width * 0.085) * (0.65 + pt.intensity * 0.55);
      const grad = ctx.createRadialGradient(hx, hy, 2, hx, hy, radius);
      const alpha = Math.min(0.85, pt.intensity * heatmapOpacity);
      if (pt.intensity > 0.75) {
        grad.addColorStop(0, `rgba(244, 63, 94, ${alpha})`);
        grad.addColorStop(0.45, `rgba(251, 146, 60, ${alpha * 0.7})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else if (pt.intensity > 0.45) {
        grad.addColorStop(0, `rgba(250, 204, 21, ${alpha})`);
        grad.addColorStop(0.55, `rgba(139, 92, 246, ${alpha * 0.5})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        grad.addColorStop(0, `rgba(56, 189, 248, ${alpha})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hx, hy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Saved custom detection zones
  for (const z of zones) {
    if (!z.enabled || z.points.length < 3) continue;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(z.points[0][0] * width, z.points[0][1] * height);
    for (let i = 1; i < z.points.length; i++) {
      ctx.lineTo(z.points[i][0] * width, z.points[i][1] * height);
    }
    ctx.closePath();

    const hits = detections.filter((d) => d.zones?.includes(z.name)).length;
    ctx.fillStyle = hits > 0 ? hexWithAlpha(z.color, 0.16) : hexWithAlpha(z.color, 0.08);
    ctx.fill();
    ctx.strokeStyle = z.color;
    ctx.lineWidth = hits > 0 ? 2.5 : 1.75;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Zone badge label
    const lx = z.points[0][0] * width + 6;
    const ly = Math.max(22, z.points[0][1] * height + 8);
    const label = hits > 0 ? `${z.name} (${hits})` : z.name;
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(6, 10, 20, 0.78)';
    ctx.beginPath();
    ctx.roundRect(lx, ly - 12, tw + 14, 22, 6);
    ctx.fill();
    ctx.fillStyle = z.color;
    ctx.fillText(label, lx + 7, ly + 3);
    ctx.restore();
  }

  // 4. In-progress polygon zone being drawn
  if (drawingPoints.length > 0) {
    ctx.save();
    ctx.strokeStyle = '#a78bfa';
    ctx.fillStyle = 'rgba(139, 92, 246, 0.18)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(drawingPoints[0][0] * width, drawingPoints[0][1] * height);
    for (let i = 1; i < drawingPoints.length; i++) {
      ctx.lineTo(drawingPoints[i][0] * width, drawingPoints[i][1] * height);
    }
    if (drawingPoints.length >= 3) ctx.closePath();
    ctx.stroke();
    if (drawingPoints.length >= 3) ctx.fill();
    ctx.setLineDash([]);
    for (const [px, py] of drawingPoints) {
      ctx.fillStyle = '#c4b5fd';
      ctx.beginPath();
      ctx.arc(px * width, py * height, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Tracking movement trails
  if (showTrails) {
    for (const det of detections) {
      if (!det.trail || det.trail.length < 2) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < det.trail.length; i++) {
        const alpha = i / det.trail.length;
        ctx.strokeStyle = hexWithAlpha(det.color, alpha * 0.85);
        ctx.lineWidth = 1.5 + alpha * 2.5;
        ctx.beginPath();
        ctx.moveTo(det.trail[i - 1][0] * width, det.trail[i - 1][1] * height);
        ctx.lineTo(det.trail[i][0] * width, det.trail[i][1] * height);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 6. Bounding boxes & labels
  for (const det of detections) {
    const [nx1, ny1, nx2, ny2] = det.bbox;
    const x1 = nx1 * width;
    const y1 = ny1 * height;
    const bw = (nx2 - nx1) * width;
    const bh = (ny2 - ny1) * height;
    const color = det.color || '#38bdf8';

    if (showBoxes) {
      ctx.save();
      // Subtle fill glow
      ctx.fillStyle = hexWithAlpha(color, 0.08);
      ctx.fillRect(x1, y1, bw, bh);

      // Crisp bounding box
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(x1, y1, bw, bh, 4);
      ctx.stroke();

      // Corner accent ticks
      const tick = Math.min(12, bw * 0.2, bh * 0.2);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.6;
      // TL
      ctx.beginPath();
      ctx.moveTo(x1, y1 + tick);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + tick, y1);
      // TR
      ctx.moveTo(x1 + bw - tick, y1);
      ctx.lineTo(x1 + bw, y1);
      ctx.lineTo(x1 + bw, y1 + tick);
      // BL
      ctx.moveTo(x1, y1 + bh - tick);
      ctx.lineTo(x1, y1 + bh);
      ctx.lineTo(x1 + tick, y1 + bh);
      // BR
      ctx.moveTo(x1 + bw - tick, y1 + bh);
      ctx.lineTo(x1 + bw, y1 + bh);
      ctx.lineTo(x1 + bw, y1 + bh - tick);
      ctx.stroke();
      ctx.restore();
    }

    if (showLabels) {
      ctx.save();
      const name = formatTitleCase(det.class_name);
      const idPart = det.track_id !== null && det.track_id !== undefined ? ` #${String(det.track_id).padStart(2, '0')}` : '';
      const confPart = showConfidence ? ` ${Math.round(det.confidence * 100)}%` : '';
      const text = `${name}${idPart}${confPart}`;

      const fontSize = Math.max(11, Math.min(14, Math.round(width * 0.0145)));
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(text).width;
      const pillH = fontSize + 10;
      const pillW = tw + 14;
      const px = Math.min(width - pillW - 2, Math.max(2, x1));
      const py = y1 - pillH - 4 >= 2 ? y1 - pillH - 4 : y1 + 4;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 6);
      ctx.fill();

      ctx.fillStyle = '#071019';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px + 7, py + pillH / 2 + 0.5);
      ctx.restore();
    }
  }
}

function hexWithAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
