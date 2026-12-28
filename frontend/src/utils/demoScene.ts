import type { DetectionItem, ZoneDefinition } from '../types';
import { getClassColor } from './colors';

export function pointInPolygon(x: number, y: number, polygon: Array<[number, number]>): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

interface DemoActor {
  trackId: number;
  className: string;
  baseConf: number;
  getState: (t: number) => { cx: number; cy: number; w: number; h: number; facing: number; shirt: string };
}

const DEMO_ACTORS: DemoActor[] = [
  {
    trackId: 3,
    className: 'person',
    baseConf: 0.98,
    getState: (t) => ({
      cx: 0.30 + Math.sin(t * 0.42) * 0.055,
      cy: 0.56 + Math.cos(t * 0.35) * 0.015,
      w: 0.088,
      h: 0.25,
      facing: Math.cos(t * 0.42) >= 0 ? 1 : -1,
      shirt: '#e8986b',
    }),
  },
  {
    trackId: 7,
    className: 'car',
    baseConf: 0.96,
    getState: (t) => {
      const p = (t * 0.065 + 0.38) % 1.0;
      const cx = 0.54 + Math.sin(t * 0.55) * 0.095;
      const cy = 0.69 + Math.cos(t * 0.3) * 0.025;
      void p;
      return { cx, cy, w: 0.22, h: 0.165, facing: 1, shirt: '#4f8fcb' };
    },
  },
  {
    trackId: 9,
    className: 'person',
    baseConf: 0.94,
    getState: (t) => ({
      cx: 0.72 + Math.cos(t * 0.38) * 0.048,
      cy: 0.55 + Math.sin(t * 0.42) * 0.014,
      w: 0.078,
      h: 0.225,
      facing: Math.sin(t * 0.38) <= 0 ? 1 : -1,
      shirt: '#6e8fbd',
    }),
  },
  {
    trackId: 12,
    className: 'bicycle',
    baseConf: 0.89,
    getState: (t) => {
      const loop = ((t * 0.08) % 1.3) - 0.15;
      return {
        cx: loop,
        cy: 0.63 + Math.sin(t * 1.4) * 0.008,
        w: 0.095,
        h: 0.13,
        facing: 1,
        shirt: '#f59e0b',
      };
    },
  },
  {
    trackId: 15,
    className: 'dog',
    baseConf: 0.86,
    getState: (t) => ({
      cx: 0.19 + Math.sin(t * 0.58 + 1.2) * 0.042,
      cy: 0.64,
      w: 0.068,
      h: 0.085,
      facing: Math.cos(t * 0.58 + 1.2) >= 0 ? 1 : -1,
      shirt: '#f472b6',
    }),
  },
];

export interface DemoFrameResult {
  detections: DetectionItem[];
  faceBoxes: Array<[number, number, number, number]>;
}

/**
 * Draws a crisp, modern stylized street scene matching the VisionTrack aesthetic
 * and returns normalized detections + trails + zone hits for live Demo Mode.
 */
export function renderDemoScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  trailsMap: Map<number, Array<[number, number]>>,
  enabledClasses: string[],
  confThreshold: number,
  zones: ZoneDefinition[],
  trailLength: number,
): DemoFrameResult {
  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.52);
  skyGrad.addColorStop(0, '#78889a');
  skyGrad.addColorStop(0.55, '#95a5b6');
  skyGrad.addColorStop(1, '#aebbc8');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h * 0.52);

  // Ground / sidewalk base
  ctx.fillStyle = '#8b96a3';
  ctx.fillRect(0, h * 0.52, w, h * 0.48);

  // Perspective asphalt road
  const roadGrad = ctx.createLinearGradient(0, h * 0.52, 0, h);
  roadGrad.addColorStop(0, '#626c78');
  roadGrad.addColorStop(1, '#4b5563');
  ctx.fillStyle = roadGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h * 0.52);
  ctx.lineTo(w * 0.64, h * 0.52);
  ctx.lineTo(w * 0.90, h);
  ctx.lineTo(w * 0.10, h);
  ctx.closePath();
  ctx.fill();

  // Sidewalk lane lines
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
  ctx.lineWidth = Math.max(2, w * 0.003);
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h * 0.52);
  ctx.lineTo(w * 0.10, h);
  ctx.moveTo(w * 0.64, h * 0.52);
  ctx.lineTo(w * 0.90, h);
  ctx.stroke();

  // Subtle dashed lane divider markings (yellowish-white like reference)
  ctx.strokeStyle = 'rgba(235, 224, 168, 0.72)';
  ctx.lineWidth = Math.max(2, w * 0.0032);
  const dashShift = (t * 0.18) % 0.14;
  for (let i = 0; i < 6; i++) {
    const p1 = i * 0.14 + dashShift - 0.1;
    const p2 = p1 + 0.068;
    if (p2 < 0 || p1 > 1) continue;
    const a = Math.max(0, p1);
    const b = Math.min(1, p2);
    const y1 = h * (0.52 + a * 0.48);
    const y2 = h * (0.52 + b * 0.48);
    // Left divider
    ctx.beginPath();
    ctx.moveTo(w * (0.43 - a * 0.13), y1);
    ctx.lineTo(w * (0.43 - b * 0.13), y2);
    ctx.stroke();
    // Right divider
    ctx.beginPath();
    ctx.moveTo(w * (0.57 + a * 0.13), y1);
    ctx.lineTo(w * (0.57 + b * 0.13), y2);
    ctx.stroke();
  }

  // Left & Right urban buildings
  const drawBuilding = (bx: number, by: number, bw: number, bh: number, color: string, winRows: number, winCols: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(220, 232, 244, 0.42)';
    const padX = bw * 0.14;
    const padY = bh * 0.09;
    const ww = (bw - padX * (winCols + 1)) / winCols;
    const wh = Math.min(bh * 0.14, (bh - padY * (winRows + 1)) / winRows);
    for (let r = 0; r < winRows; r++) {
      for (let c = 0; c < winCols; c++) {
        ctx.fillRect(bx + padX + c * (ww + padX), by + padY + r * (wh + padY), ww, wh);
      }
    }
  };

  drawBuilding(0, h * 0.02, w * 0.16, h * 0.56, '#6e7784', 3, 2);
  drawBuilding(w * 0.15, h * 0.19, w * 0.10, h * 0.34, '#7f8996', 2, 2);
  drawBuilding(w * 0.24, h * 0.32, w * 0.09, h * 0.20, '#8f99a6', 1, 2);

  drawBuilding(w * 0.84, h * 0.02, w * 0.16, h * 0.56, '#6e7784', 3, 2);
  drawBuilding(w * 0.75, h * 0.17, w * 0.10, h * 0.36, '#7f8996', 2, 2);
  drawBuilding(w * 0.67, h * 0.31, w * 0.09, h * 0.21, '#8f99a6', 1, 2);

  // Stylized trees
  const drawTree = (tx: number, ty: number, tr: number) => {
    ctx.fillStyle = '#5c524a';
    ctx.fillRect(tx - tr * 0.14, ty, tr * 0.28, tr * 1.65);
    ctx.fillStyle = '#4e7660';
    ctx.beginPath();
    ctx.arc(tx, ty - tr * 0.15, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5e8c72';
    ctx.beginPath();
    ctx.arc(tx - tr * 0.22, ty - tr * 0.3, tr * 0.68, 0, Math.PI * 2);
    ctx.fill();
  };
  drawTree(w * 0.285, h * 0.44, w * 0.036);
  drawTree(w * 0.725, h * 0.45, w * 0.032);

  const detections: DetectionItem[] = [];
  const faceBoxes: Array<[number, number, number, number]> = [];
  const enabledSet = enabledClasses.length > 0 ? new Set(enabledClasses.map((c) => c.toLowerCase())) : null;

  for (const actor of DEMO_ACTORS) {
    const state = actor.getState(t);
    if (state.cx < -0.08 || state.cx > 1.08) continue;

    const px = state.cx * w;
    const py = state.cy * h;
    const pw = state.w * w;
    const ph = state.h * h;

    // Draw actor graphic
    if (actor.className === 'person') {
      const stride = Math.sin(t * 5.2 + actor.trackId) * (pw * 0.14);
      // Shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.beginPath();
      ctx.ellipse(px, py + ph * 0.48, pw * 0.36, ph * 0.04, 0, 0, Math.PI * 2);
      ctx.fill();
      // Legs
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(4, pw * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - pw * 0.12, py + ph * 0.06);
      ctx.lineTo(px - pw * 0.16 + stride, py + ph * 0.44);
      ctx.moveTo(px + pw * 0.12, py + ph * 0.06);
      ctx.lineTo(px + pw * 0.16 - stride, py + ph * 0.44);
      ctx.stroke();
      // Torso
      ctx.fillStyle = state.shirt;
      ctx.beginPath();
      ctx.roundRect(px - pw * 0.25, py - ph * 0.26, pw * 0.5, ph * 0.36, pw * 0.14);
      ctx.fill();
      // Head
      ctx.fillStyle = '#e7c3a8';
      const headR = pw * 0.19;
      ctx.beginPath();
      ctx.arc(px, py - ph * 0.36, headR, 0, Math.PI * 2);
      ctx.fill();
      // Store face box for Privacy Mode blur
      faceBoxes.push([
        (px - headR * 1.15) / w,
        (py - ph * 0.36 - headR * 1.15) / h,
        (px + headR * 1.15) / w,
        (py - ph * 0.36 + headR * 1.15) / h,
      ]);
    } else if (actor.className === 'car') {
      // Shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      ctx.beginPath();
      ctx.ellipse(px, py + ph * 0.42, pw * 0.48, ph * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      // Body
      ctx.fillStyle = '#3b82b6';
      ctx.beginPath();
      ctx.roundRect(px - pw * 0.46, py - ph * 0.02, pw * 0.92, ph * 0.42, ph * 0.14);
      ctx.fill();
      // Cabin
      ctx.fillStyle = '#4a95cc';
      ctx.beginPath();
      ctx.moveTo(px - pw * 0.30, py + ph * 0.02);
      ctx.lineTo(px - pw * 0.18, py - ph * 0.38);
      ctx.lineTo(px + pw * 0.18, py - ph * 0.38);
      ctx.lineTo(px + pw * 0.32, py + ph * 0.02);
      ctx.closePath();
      ctx.fill();
      // Windshield glass
      ctx.fillStyle = '#b9d8f0';
      ctx.beginPath();
      ctx.moveTo(px - pw * 0.24, py - ph * 0.03);
      ctx.lineTo(px - pw * 0.14, py - ph * 0.31);
      ctx.lineTo(px + pw * 0.14, py - ph * 0.31);
      ctx.lineTo(px + pw * 0.25, py - ph * 0.03);
      ctx.closePath();
      ctx.fill();
      // Headlights
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(px - pw * 0.42, py + ph * 0.12, pw * 0.10, ph * 0.10);
      ctx.fillRect(px + pw * 0.32, py + ph * 0.12, pw * 0.10, ph * 0.10);
      // Wheels
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(px - pw * 0.28, py + ph * 0.38, ph * 0.14, 0, Math.PI * 2);
      ctx.arc(px + pw * 0.28, py + ph * 0.38, ph * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (actor.className === 'bicycle') {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(2, w * 0.003);
      ctx.beginPath();
      ctx.arc(px - pw * 0.26, py + ph * 0.20, ph * 0.22, 0, Math.PI * 2);
      ctx.arc(px + pw * 0.26, py + ph * 0.20, ph * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(2, w * 0.0035);
      ctx.beginPath();
      ctx.moveTo(px - pw * 0.26, py + ph * 0.20);
      ctx.lineTo(px, py - ph * 0.06);
      ctx.lineTo(px + pw * 0.26, py + ph * 0.20);
      ctx.moveTo(px, py - ph * 0.06);
      ctx.lineTo(px + pw * 0.18, py - ph * 0.12);
      ctx.stroke();
    } else if (actor.className === 'dog') {
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.roundRect(px - pw * 0.3, py - ph * 0.1, pw * 0.6, ph * 0.38, ph * 0.16);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px + pw * 0.32 * state.facing, py - ph * 0.16, ph * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - pw * 0.22, py + ph * 0.22, pw * 0.1, ph * 0.22);
      ctx.fillRect(px + pw * 0.12, py + ph * 0.22, pw * 0.1, ph * 0.22);
    }

    // Confidence fluctuates naturally slightly
    const conf = Math.min(0.99, Math.max(0.45, actor.baseConf + Math.sin(t * 1.1 + actor.trackId) * 0.02));
    if (conf < confThreshold) continue;
    if (enabledSet && !enabledSet.has(actor.className)) continue;

    const nx1 = Math.max(0, state.cx - state.w / 2);
    const ny1 = Math.max(0, state.cy - state.h / 2);
    const nx2 = Math.min(1, state.cx + state.w / 2);
    const ny2 = Math.min(1, state.cy + state.h / 2);

    const trail = trailsMap.get(actor.trackId) || [];
    const lastPt = trail[trail.length - 1];
    if (!lastPt || Math.hypot(state.cx - lastPt[0], state.cy - lastPt[1]) > 0.004) {
      trail.push([state.cx, state.cy]);
      if (trail.length > trailLength) trail.shift();
      trailsMap.set(actor.trackId, trail);
    }

    const zoneHits = zones
      .filter((z) => z.enabled && (pointInPolygon(state.cx, state.cy, z.points) || pointInPolygon(state.cx, ny2, z.points)))
      .map((z) => z.name);

    detections.push({
      track_id: actor.trackId,
      class_name: actor.className,
      confidence: Number(conf.toFixed(2)),
      bbox: [nx1, ny1, nx2, ny2],
      color: getClassColor(actor.className),
      center: [state.cx, state.cy],
      trail: [...trail],
      zones: zoneHits,
    });
  }

  return { detections, faceBoxes };
}
