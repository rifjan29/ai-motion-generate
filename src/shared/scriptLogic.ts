import {
  CONTENT_CATEGORIES,
  CONTENT_QUEUE_COLUMNS,
  MOTION_STYLES,
  type ContentCategory,
  type GeneratedScript,
  type MotionStyle,
  type QueueRow,
  type ScriptRecord,
  type StoryboardScene,
} from './types.js';

export function isSafeContentId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{3,80}$/.test(value.trim());
}

/**
 * Generates a collision-resistant content_id safe for Google Sheets & Linux file paths.
 */
export function generateUniqueContentId(prefix = 'SCR'): string {
  const now = new Date();
  const y = now.getUTCFullYear().toString().slice(-2);
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, 'X');
  return `${prefix}-${y}${m}${d}-${rand}`;
}

/**
 * Strict validation for Google Apps Script Web App URLs.
 * Only permits https://script.google.com/macros/s/<deploymentId>/exec (no credentials, no custom ports, no arbitrary hosts).
 */
export function isValidAppsScriptWebAppUrl(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'script.google.com') return false;
    if (parsed.port !== '') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    return /^\/macros\/s\/[a-zA-Z0-9_-]{10,220}\/exec$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Normalizes a valid Google Apps Script Web App URL by stripping any query string or fragment.
 */
export function normalizeAppsScriptWebAppUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!isValidAppsScriptWebAppUrl(trimmed)) return '';
  const parsed = new URL(trimmed);
  return `https://script.google.com${parsed.pathname}`;
}

/**
 * Allowlist for Google Apps Script redirect targets (302 redirects go to script.googleusercontent.com).
 */
export function isAllowedAppsScriptRedirectUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

/**
 * Guards external links rendered in anchor hrefs against javascript: or data: URI injection.
 */
export function isSafeExternalHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Safely parses storyboard_json string into StoryboardScene[].
 */
export function parseStoryboardJson(raw: string): StoryboardScene[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (parsed && Array.isArray(parsed.scenes)) {
      return parsed.scenes;
    }
  } catch {
    return [];
  }
  return [];
}

/**
 * Converts a local SQLite production_queue row into a ScriptRecord for preview/editing.
 */
export function queueRowToScriptRecord(
  row: QueueRow,
  defaults?: { defaultCategory?: ContentCategory; defaultMotionStyle?: MotionStyle; defaultAudience?: string; defaultTone?: string }
): ScriptRecord {
  const category = CONTENT_CATEGORIES.includes(row.category as ContentCategory)
    ? (row.category as ContentCategory)
    : defaults?.defaultCategory || 'AI Technology';
  const motionStyle = MOTION_STYLES.includes(row.motion_style as MotionStyle)
    ? (row.motion_style as MotionStyle)
    : defaults?.defaultMotionStyle || 'Mixed Motion Graphics';

  return {
    content_id: row.content_id,
    topic: row.topic,
    category,
    duration: row.duration || 60,
    language: row.language || 'Indonesian',
    hook: row.hook,
    narration: row.narration,
    scenes: row.parsedScenes,
    youtube_title: row.youtube_title,
    youtube_description: row.youtube_description,
    youtube_tags: row.youtube_tags,
    thumbnail_prompt: row.thumbnail_prompt,
    motion_style: motionStyle,
    target_audience: defaults?.defaultAudience || 'Kreator digital & audiens muda Indonesia',
    tone: defaults?.defaultTone || 'Informatif, padat, dan menarik',
    created_at: row.created_at,
    updated_at: row.created_at,
    created_by: 'Local Production Queue',
    synced_to_sheet: true,
    synced_at: row.created_at,
    source: 'queue',
    sheet_status: row.status,
  };
}

/**
 * Normalizes scenes so start_time..end_time are contiguous integers from 0 to targetDuration,
 * ensuring the combined scene duration always matches the target video duration exactly.
 */
export function rebalanceSceneTimings(
  scenes: StoryboardScene[],
  targetDuration: number
): StoryboardScene[] {
  const safeTarget = Math.max(15, Math.min(180, Math.round(Number(targetDuration) || 60)));
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return [];
  }

  const rawWeights = scenes.map((s) => {
    const span = Number(s.end_time) - Number(s.start_time);
    return Number.isFinite(span) && span > 0 ? span : 1;
  });
  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0) || scenes.length;

  const durations = rawWeights.map((w) => Math.max(2, Math.round((w / weightSum) * safeTarget)));

  // Adjust rounding drift so sum(durations) === safeTarget exactly
  let currentTotal = durations.reduce((acc, d) => acc + d, 0);
  let safetyCounter = 0;
  while (currentTotal !== safeTarget && safetyCounter < 500) {
    safetyCounter += 1;
    if (currentTotal < safeTarget) {
      const idx = safetyCounter % durations.length;
      durations[idx] += 1;
      currentTotal += 1;
    } else {
      // Trim from the longest scene > 2s
      let longestIdx = 0;
      for (let i = 1; i < durations.length; i += 1) {
        if (durations[i] > durations[longestIdx]) longestIdx = i;
      }
      if (durations[longestIdx] <= 1) break;
      durations[longestIdx] -= 1;
      currentTotal -= 1;
    }
  }

  let cursor = 0;
  return scenes.map((scene, index) => {
    const start_time = cursor;
    const end_time = index === scenes.length - 1 ? safeTarget : cursor + durations[index];
    cursor = end_time;
    return {
      ...scene,
      scene_id: index + 1,
      start_time,
      end_time,
    };
  });
}

export function calculateStoryboardDuration(scenes: StoryboardScene[]): number {
  if (!Array.isArray(scenes) || scenes.length === 0) return 0;
  return scenes.reduce((sum, s) => {
    const span = Number(s.end_time) - Number(s.start_time);
    return sum + (Number.isFinite(span) && span > 0 ? span : 0);
  }, 0);
}

export interface ScriptValidationResult {
  valid: boolean;
  errors: string[];
  totalDuration: number;
}

/**
 * Validates that a generated script is complete, non-empty, and matches its target duration
 * before writing to Google Sheets CONTENT_QUEUE.
 */
export function validateScriptForQueue(script: Partial<ScriptRecord>): ScriptValidationResult {
  const errors: string[] = [];
  const targetDuration = Number(script.duration || 0);
  const scenes = Array.isArray(script.scenes) ? script.scenes : [];
  const totalDuration = calculateStoryboardDuration(scenes);

  if (!script.content_id || !/^[a-zA-Z0-9_-]{3,80}$/.test(script.content_id.trim())) {
    errors.push('A valid unique content_id is required.');
  }
  if (!script.topic || script.topic.trim().length < 3) {
    errors.push('Topic must be at least 3 characters.');
  }
  if (!script.hook || script.hook.trim().length < 3) {
    errors.push('Hook cannot be empty.');
  }
  if (!script.narration || script.narration.trim().length < 10) {
    errors.push('Full narration cannot be empty.');
  }
  if (!script.youtube_title || script.youtube_title.trim().length < 3) {
    errors.push('YouTube title is required.');
  }
  if (!Number.isFinite(targetDuration) || targetDuration < 15 || targetDuration > 180) {
    errors.push('Target duration must be between 15 and 180 seconds.');
  }
  if (scenes.length === 0) {
    errors.push('Storyboard must include at least one scene.');
  } else {
    for (let i = 0; i < scenes.length; i += 1) {
      const s = scenes[i];
      if (!Number.isFinite(s.start_time) || !Number.isFinite(s.end_time) || s.end_time <= s.start_time) {
        errors.push(`Scene ${i + 1} must have end_time greater than start_time.`);
      }
      if (!s.narration?.trim() && !s.main_text?.trim()) {
        errors.push(`Scene ${i + 1} needs narration or main_text.`);
      }
    }
    if (totalDuration !== targetDuration) {
      errors.push(
        `Combined scene duration (${totalDuration}s) must match target duration (${targetDuration}s).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    totalDuration,
  };
}

/**
 * Extracts pure Gemini output JSON (without local UI metadata fields) for export & preview.
 */
export function toExportableScriptJson(script: GeneratedScript): GeneratedScript {
  return {
    content_id: script.content_id,
    topic: script.topic,
    category: script.category,
    duration: script.duration,
    language: script.language,
    hook: script.hook,
    narration: script.narration,
    scenes: script.scenes.map((scene, idx) => ({
      scene_id: idx + 1,
      start_time: Number(scene.start_time),
      end_time: Number(scene.end_time),
      narration: scene.narration || '',
      main_text: scene.main_text || '',
      supporting_text: scene.supporting_text || '',
      visual_description: scene.visual_description || '',
      animation_style: scene.animation_style || '',
      transition: scene.transition || '',
      background: scene.background || '',
      sound_effect: scene.sound_effect || '',
    })),
    youtube_title: script.youtube_title,
    youtube_description: script.youtube_description,
    youtube_tags: Array.isArray(script.youtube_tags) ? script.youtube_tags : [],
    thumbnail_prompt: script.thumbnail_prompt || '',
  };
}

/**
 * Status ownership rules:
 * - PENDING rows were created by the web app and not yet picked up by the local Linux worker.
 * - Any active/terminal worker status (CLAIMED, DOWNLOADING, RENDERING, UPLOADING, COMPLETED,
 *   UPLOADED, PUBLISHED, PROCESSING, etc.) is owned by the local Linux worker and MUST NOT be overwritten.
 */
export function normalizeQueueStatus(status: string): string {
  return (status || 'PENDING').trim().toUpperCase();
}

export function isWorkerOwnedStatus(status: string): boolean {
  const s = normalizeQueueStatus(status);
  return s !== 'PENDING';
}

export function canWebEditRow(status: string): boolean {
  return normalizeQueueStatus(status) === 'PENDING';
}

export function canWebDeleteRow(status: string): boolean {
  const s = normalizeQueueStatus(status);
  return s === 'PENDING' || s === 'FAILED' || s === 'ERROR';
}

export function hasDuplicateContentId(existingIds: string[], contentId: string): boolean {
  const target = contentId.trim().toLowerCase();
  if (!target) return false;
  return existingIds.some((id) => id.trim().toLowerCase() === target);
}

/**
 * Converts a validated ScriptRecord into the exact 18-column row for Google Sheets CONTENT_QUEUE.
 * Always writes status = 'PENDING' and leaves worker-owned columns empty.
 */
export function toContentQueueRow(script: ScriptRecord, createdAtIso?: string): string[] {
  const tagsJoined = (Array.isArray(script.youtube_tags) ? script.youtube_tags : [])
    .map((t) => t.trim())
    .filter(Boolean)
    .join(', ');

  const row = [
    script.content_id.trim(),
    createdAtIso || script.created_at || new Date().toISOString(),
    script.topic.trim(),
    script.category,
    String(Math.round(Number(script.duration) || 60)),
    script.language.trim() || 'Indonesian',
    script.hook.trim(),
    script.narration.trim(),
    JSON.stringify(toExportableScriptJson(script).scenes),
    script.motion_style || 'Mixed Motion Graphics',
    script.youtube_title.trim(),
    script.youtube_description.trim(),
    tagsJoined,
    script.thumbnail_prompt.trim(),
    'PENDING',
    '',
    '',
    '',
  ];

  // Compile-time / runtime invariant check against the 18-column contract
  if (row.length !== CONTENT_QUEUE_COLUMNS.length) {
    throw new Error(`Row column count mismatch: expected ${CONTENT_QUEUE_COLUMNS.length}, got ${row.length}`);
  }
  return row;
}

/**
 * Returns columns C..N (topic through thumbnail_prompt) for updating an existing PENDING row
 * without ever touching content_id (A), created_at (B), or Linux worker columns O..R.
 */
export function toContentQueueEditableSlice(script: ScriptRecord): string[] {
  const full = toContentQueueRow(script);
  return full.slice(2, 14);
}

/**
 * Parses a raw Google Sheets row from CONTENT_QUEUE!A2:R into a strongly-typed QueueRow.
 */
export function parseContentQueueRow(raw: unknown[], rowNumber: number): QueueRow {
  const cell = (idx: number) => (raw[idx] == null ? '' : String(raw[idx]));
  const status = normalizeQueueStatus(cell(14) || 'PENDING');
  const storyboardRaw = cell(8);

  const parsedScenes = parseStoryboardJson(storyboardRaw);

  const tagsRaw = cell(12);
  let youtubeTags: string[] = [];
  if (tagsRaw.trim()) {
    if (tagsRaw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(tagsRaw);
        if (Array.isArray(parsed)) youtubeTags = parsed.map(String);
      } catch {
        youtubeTags = tagsRaw.split(',').map((t) => t.trim()).filter(Boolean);
      }
    } else {
      youtubeTags = tagsRaw.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }

  return {
    rowNumber,
    content_id: cell(0).trim(),
    created_at: cell(1).trim(),
    topic: cell(2).trim(),
    category: cell(3).trim() || 'AI Technology',
    duration: Number(cell(4)) || 60,
    language: cell(5).trim() || 'Indonesian',
    hook: cell(6).trim(),
    narration: cell(7).trim(),
    storyboard_json: storyboardRaw,
    motion_style: cell(9).trim() || 'Mixed Motion Graphics',
    youtube_title: cell(10).trim(),
    youtube_description: cell(11).trim(),
    youtube_tags: youtubeTags,
    thumbnail_prompt: cell(13).trim(),
    status,
    video_path: cell(15).trim(),
    youtube_url: cell(16).trim(),
    error_message: cell(17).trim(),
    parsedScenes,
    workerOwned: isWorkerOwnedStatus(status),
    editableByWeb: canWebEditRow(status),
    deletableByWeb: canWebDeleteRow(status),
  };
}

function escapeCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports local SQLite production_queue rows as an 18-column CSV matching CONTENT_QUEUE_COLUMNS.
 */
export function queueRowsToCsv(rows: QueueRow[]): string {
  const header = CONTENT_QUEUE_COLUMNS.join(',');
  const lines = rows.map((r) =>
    [
      r.content_id,
      r.created_at,
      r.topic,
      r.category,
      r.duration,
      r.language,
      r.hook,
      r.narration,
      r.storyboard_json,
      r.motion_style,
      r.youtube_title,
      r.youtube_description,
      (r.youtube_tags || []).join(', '),
      r.thumbnail_prompt,
      r.status,
      r.video_path,
      r.youtube_url,
      r.error_message,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [header, ...lines].join('\n');
}
