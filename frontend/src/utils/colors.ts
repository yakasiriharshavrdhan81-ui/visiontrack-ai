export const CLASS_COLORS: Record<string, string> = {
  person: '#34d399',
  car: '#38bdf8',
  bus: '#818cf8',
  truck: '#a78bfa',
  bicycle: '#f59e0b',
  motorcycle: '#fb923c',
  dog: '#f472b6',
  cat: '#e879f9',
  bird: '#2dd4bf',
  'traffic light': '#facc15',
  'stop sign': '#f87171',
  backpack: '#60a5fa',
  handbag: '#38bdf8',
  laptop: '#a855f7',
  'cell phone': '#22d3ee',
  bottle: '#4ade80',
  cup: '#fbbf24',
  chair: '#94a3b8',
};

const FALLBACK_PALETTE = [
  '#38bdf8',
  '#818cf8',
  '#34d399',
  '#a78bfa',
  '#f472b6',
  '#fbbf24',
  '#2dd4bf',
  '#fb923c',
];

export function getClassColor(className: string): string {
  const key = className.toLowerCase();
  if (CLASS_COLORS[key]) return CLASS_COLORS[key];
  let sum = 0;
  for (let i = 0; i < key.length; i++) sum += key.charCodeAt(i);
  return FALLBACK_PALETTE[sum % FALLBACK_PALETTE.length];
}

export function formatTitleCase(text: string): string {
  return text
    .split(/[\s_-]+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}
