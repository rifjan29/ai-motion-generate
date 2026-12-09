export const CONTENT_CATEGORIES = [
  'AI Technology',
  'Science',
  'Education',
  'Business',
  'History',
  'Interesting Facts',
  'Productivity',
  'Entertainment',
] as const;

export type ContentCategory = (typeof CONTENT_CATEGORIES)[number];

export const MOTION_STYLES = [
  'Kinetic Typography',
  '2D Explainer',
  'Cinematic',
  'Infographic',
  '3D-inspired',
  'Animated UI',
  'Mixed Motion Graphics',
] as const;

export type MotionStyle = (typeof MOTION_STYLES)[number];

export type NavPageId =
  | 'dashboard'
  | 'generator'
  | 'library'
  | 'queue'
  | 'sheets'
  | 'database'
  | 'settings';

export const CONTENT_QUEUE_WORKSHEET = 'CONTENT_QUEUE';

export const CONTENT_QUEUE_COLUMNS = [
  'content_id',
  'created_at',
  'topic',
  'category',
  'duration',
  'language',
  'hook',
  'narration',
  'storyboard_json',
  'motion_style',
  'youtube_title',
  'youtube_description',
  'youtube_tags',
  'thumbnail_prompt',
  'status',
  'video_path',
  'youtube_url',
  'error_message',
] as const;

export interface StoryboardScene {
  scene_id: number;
  start_time: number;
  end_time: number;
  narration: string;
  main_text: string;
  supporting_text: string;
  visual_description: string;
  animation_style: string;
  transition: string;
  background: string;
  sound_effect: string;
}

/**
 * Exact Gemini JSON output schema required by the local Linux rendering pipeline.
 */
export interface GeneratedScript {
  content_id: string;
  topic: string;
  category: ContentCategory;
  duration: number;
  language: string;
  hook: string;
  narration: string;
  scenes: StoryboardScene[];
  youtube_title: string;
  youtube_description: string;
  youtube_tags: string[];
  thumbnail_prompt: string;
}

export type ScriptSource = 'queue' | 'db' | 'template';

export interface ScriptRecord extends GeneratedScript {
  motion_style: MotionStyle;
  target_audience: string;
  tone: string;
  created_at: string;
  updated_at: string;
  created_by: string;
  synced_to_sheet: boolean;
  synced_at?: string;
  source?: ScriptSource;
  sheet_status?: string;
}

export interface QueueRow {
  rowNumber: number;
  content_id: string;
  created_at: string;
  topic: string;
  category: string;
  duration: number;
  language: string;
  hook: string;
  narration: string;
  storyboard_json: string;
  motion_style: string;
  youtube_title: string;
  youtube_description: string;
  youtube_tags: string[];
  thumbnail_prompt: string;
  status: string;
  video_path: string;
  youtube_url: string;
  error_message: string;
  parsedScenes: StoryboardScene[];
  workerOwned: boolean;
  editableByWeb: boolean;
  deletableByWeb: boolean;
}

export interface AppSettings {
  sheetsWebAppUrl: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  authorName: string;
  defaultLanguage: string;
  defaultDuration: number;
  defaultMotionStyle: MotionStyle;
  defaultCategory: ContentCategory;
  defaultAudience: string;
  defaultTone: string;
  targetPlatform: string;
  resolution: string;
  updatedAt: string;
}

export interface SheetConnectionInfo {
  webAppUrl: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  worksheetName: string;
  headerValid: boolean;
  rowCount: number;
  verifiedAt: string;
}

export interface SheetSyncSummary {
  importedFromSheet: number;
  updatedFromSheet: number;
  pushedToSheet: number;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  syncedAt: string;
}

export interface LocalDbInfo {
  engine: string;
  dbPath: string;
  absolutePath: string;
  walMode: boolean;
  fileSizeBytes: number;
  scriptsCount: number;
  queueCount: number;
  pendingCount: number;
  completedCount: number;
  checkedAt: string;
}

