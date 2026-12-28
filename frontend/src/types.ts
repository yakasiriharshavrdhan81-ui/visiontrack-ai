export type NavPage =
  | 'dashboard'
  | 'live'
  | 'upload'
  | 'analytics'
  | 'history'
  | 'settings';

export interface DetectionItem {
  track_id: number | null;
  class_name: string;
  confidence: number;
  bbox: [number, number, number, number]; // normalized [x1, y1, x2, y2]
  color: string;
  center: [number, number];
  trail?: Array<[number, number]>;
  zones?: string[];
}

export interface ZoneDefinition {
  id: string;
  name: string;
  points: Array<[number, number]>;
  color: string;
  enabled: boolean;
  created_at?: string;
}

export interface TimelinePoint {
  time: string;
  detections: number;
  activeTracks: number;
  avgConfidence: number;
}

export interface HeatmapPoint {
  x: number;
  y: number;
  intensity: number;
}

export interface ModelInfo {
  label: string;
  speed: string;
  accuracy: string;
  description: string;
}

export interface AppSettings {
  model_name: string;
  confidence_threshold: number;
  iou_threshold: number;
  tracker_type: 'bytetrack' | 'botsort';
  enabled_classes: string[];
  show_boxes: boolean;
  show_labels: boolean;
  show_confidence: boolean;
  show_trails: boolean;
  trail_length: number;
  show_heatmap: boolean;
  heatmap_opacity: number;
  privacy_mode: boolean;
  theme: 'dark' | 'light';
  max_det: number;
  imgsz: number;
}

export interface DetectorStatus {
  opencv_available?: boolean;
  ultralytics_available: boolean;
  model_name: string;
  model_loaded: boolean;
  model_loading: boolean;
  model_error: string | null;
  face_blur_available: boolean;
}

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  detector: DetectorStatus;
}

export interface SessionRecord {
  id: string;
  name: string;
  source_type: string;
  status: string;
  is_demo: boolean;
  model_name: string;
  tracker_type: string;
  confidence_threshold: number;
  total_detections: number;
  unique_tracks: number;
  avg_confidence: number;
  avg_fps: number;
  duration_seconds: number;
  category_counts: Record<string, number>;
  timeline_data: TimelinePoint[];
  heatmap_data: HeatmapPoint[];
  video_id?: string | null;
  created_at: string;
  ended_at?: string | null;
  events?: DetectionEvent[];
}

export interface DetectionEvent {
  id?: number;
  session_id?: string;
  frame_index: number;
  timestamp: string;
  track_id: number | null;
  class_name: string;
  confidence: number;
  bbox: number[];
  zone_name?: string | null;
}

export interface SnapshotRecord {
  id: string;
  session_id?: string | null;
  title: string;
  filename: string;
  url: string;
  detection_count: number;
  metadata: Record<string, unknown>;
  is_demo: boolean;
  created_at: string;
}

export interface VideoRecord {
  id: string;
  session_id?: string | null;
  filename: string;
  status: 'uploaded' | 'processing' | 'completed' | 'failed';
  progress: number;
  error_message?: string | null;
  width: number;
  height: number;
  fps: number;
  frame_count: number;
  duration_seconds: number;
  file_size: number;
  is_sample: boolean;
  created_at: string;
  completed_at?: string | null;
  session?: SessionRecord | null;
}

export interface VideoOverlays {
  video_id: string;
  width: number;
  height: number;
  fps: number;
  duration_seconds: number;
  frames: Array<{
    frame: number;
    time: number;
    detections: DetectionItem[];
    face_boxes: Array<[number, number, number, number]>;
  }>;
  heatmap: HeatmapPoint[];
}

export interface AnalyticsSummary {
  total_sessions: number;
  total_detections: number;
  total_unique_tracks: number;
  avg_confidence: number;
  avg_fps: number;
  snapshot_count: number;
  video_count: number;
  zone_count: number;
  category_totals: Record<string, number>;
  recent_timeline: TimelinePoint[];
  heatmap_points: HeatmapPoint[];
  recent_sessions: SessionRecord[];
}
