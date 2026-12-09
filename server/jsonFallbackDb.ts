import fs from 'node:fs';
import path from 'node:path';
import {
  CONTENT_CATEGORIES,
  MOTION_STYLES,
  type AppSettings,
  type ContentCategory,
  type LocalDbInfo,
  type MotionStyle,
  type QueueRow,
  type ScriptRecord,
  type StoryboardScene,
} from '../src/shared/types.js';
import {
  canWebDeleteRow,
  canWebEditRow,
  generateUniqueContentId,
  isWorkerOwnedStatus,
  normalizeAppsScriptWebAppUrl,
  parseStoryboardJson,
  queueRowToScriptRecord,
  validateScriptForQueue,
} from '../src/shared/scriptLogic.js';
import { STARTER_TEMPLATES } from '../src/shared/starterTemplates.js';
import { LocalDbError, type StudioDb } from './storageTypes.js';

interface PersistedJsonState {
  nextQueueId: number;
  settings: AppSettings;
  scripts: ScriptRecord[];
  queue: QueueRow[];
}

const DEFAULT_SETTINGS: AppSettings = {
  sheetsWebAppUrl: '',
  spreadsheetTitle: '',
  spreadsheetUrl: '',
  authorName: 'Team Member',
  defaultLanguage: 'Indonesian',
  defaultDuration: 60,
  defaultMotionStyle: '3D-inspired',
  defaultCategory: 'Education',
  defaultAudience: 'Kreator digital & audiens muda Indonesia',
  defaultTone: 'Informatif, padat, dan menarik',
  targetPlatform: 'YouTube Shorts',
  resolution: '1080x1920',
  updatedAt: new Date().toISOString(),
};

function toValidCategory(value: unknown): ContentCategory {
  return CONTENT_CATEGORIES.includes(value as ContentCategory)
    ? (value as ContentCategory)
    : 'Education';
}

function toValidMotionStyle(value: unknown): MotionStyle {
  return MOTION_STYLES.includes(value as MotionStyle)
    ? (value as MotionStyle)
    : 'Mixed Motion Graphics';
}

function resolveJsonFallbackPath(
  requestedPath?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const raw = requestedPath?.trim() || '';
  if (raw === ':memory:') return ':memory:';
  if (env.VERCEL) {
    if (raw && raw.startsWith('/tmp/') && raw.endsWith('.json')) {
      return raw;
    }
    return '/tmp/content_studio.json';
  }
  if (raw) {
    return raw.endsWith('.json') ? raw : `${raw}.json`;
  }
  return path.resolve(process.cwd(), 'data', 'content_studio.json');
}

/**
 * Pure-JavaScript JSON file / in-memory storage fallback implementing StudioDb.
 * Guarantees zero crashes on serverless runtimes (such as Vercel Node 20/22) where
 * native node:sqlite is unavailable or disabled.
 */
export class JsonStudioDb implements StudioDb {
  readonly dbPath: string;
  private state: PersistedJsonState;
  private explicitlyDisconnectedSheet = false;

  constructor(dbPath?: string) {
    this.dbPath = resolveJsonFallbackPath(dbPath);
    this.state = this.loadInitialState();
    this.seedIfEmpty();
    this.persist();
  }

  private loadInitialState(): PersistedJsonState {
    const envSheetUrl = normalizeAppsScriptWebAppUrl(process.env.SHEETS_WEBAPP_URL || '');
    const emptyState: PersistedJsonState = {
      nextQueueId: 1,
      settings: {
        ...DEFAULT_SETTINGS,
        sheetsWebAppUrl: envSheetUrl,
        updatedAt: new Date().toISOString(),
      },
      scripts: [],
      queue: [],
    };

    if (this.dbPath === ':memory:') {
      return emptyState;
    }

    try {
      if (fs.existsSync(this.dbPath)) {
        const raw = fs.readFileSync(this.dbPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedJsonState>;
        return {
          nextQueueId: Number(parsed.nextQueueId) || 1,
          settings: {
            ...DEFAULT_SETTINGS,
            ...(parsed.settings || {}),
            sheetsWebAppUrl: String(parsed.settings?.sheetsWebAppUrl || envSheetUrl || ''),
          },
          scripts: Array.isArray(parsed.scripts) ? parsed.scripts : [],
          queue: Array.isArray(parsed.queue) ? parsed.queue : [],
        };
      }
    } catch {
      // Corrupt or unreadable /tmp file — start cleanly
    }

    return emptyState;
  }

  private seedIfEmpty() {
    if (this.state.scripts.length === 0 && STARTER_TEMPLATES[0]) {
      const now = new Date().toISOString();
      this.state.scripts.push({
        ...STARTER_TEMPLATES[0],
        content_id: generateUniqueContentId('CAM3D'),
        created_at: now,
        updated_at: now,
        created_by: DEFAULT_SETTINGS.authorName,
        synced_to_sheet: false,
        source: 'db',
      });
    }
  }

  private persist() {
    if (this.dbPath === ':memory:') return;
    try {
      const dir = path.dirname(this.dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.dbPath, JSON.stringify(this.state), 'utf8');
    } catch {
      // Non-fatal in read-only or ephemeral environments; keep in-memory state intact
    }
  }

  close() {
    // No open file handles to close
  }

  getSettings(): AppSettings {
    const envSheetUrl = !this.explicitlyDisconnectedSheet
      ? normalizeAppsScriptWebAppUrl(process.env.SHEETS_WEBAPP_URL || '')
      : '';
    return {
      ...DEFAULT_SETTINGS,
      ...this.state.settings,
      sheetsWebAppUrl: this.state.settings.sheetsWebAppUrl || envSheetUrl,
    };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    let nextSheetUrl = current.sheetsWebAppUrl;
    if (patch.sheetsWebAppUrl !== undefined) {
      const raw = String(patch.sheetsWebAppUrl || '').trim();
      if (!raw) {
        nextSheetUrl = '';
        this.explicitlyDisconnectedSheet = true;
      } else {
        const normalized = normalizeAppsScriptWebAppUrl(raw);
        if (!normalized) {
          throw new LocalDbError(
            'Google Apps Script Web App URL must start with https://script.google.com/macros/s/ and end with /exec.',
            400
          );
        }
        nextSheetUrl = normalized;
        this.explicitlyDisconnectedSheet = false;
      }
    }

    const next: AppSettings = {
      sheetsWebAppUrl: nextSheetUrl,
      spreadsheetTitle:
        patch.spreadsheetTitle !== undefined
          ? String(patch.spreadsheetTitle || '').trim()
          : nextSheetUrl
            ? current.spreadsheetTitle
            : '',
      spreadsheetUrl:
        patch.spreadsheetUrl !== undefined
          ? String(patch.spreadsheetUrl || '').trim()
          : nextSheetUrl
            ? current.spreadsheetUrl
            : '',
      authorName: String(patch.authorName ?? current.authorName).trim() || 'Team Member',
      defaultLanguage: String(patch.defaultLanguage ?? current.defaultLanguage).trim() || 'Indonesian',
      defaultDuration: Math.max(
        15,
        Math.min(180, Math.round(Number(patch.defaultDuration ?? current.defaultDuration) || 60))
      ),
      defaultMotionStyle: toValidMotionStyle(patch.defaultMotionStyle ?? current.defaultMotionStyle),
      defaultCategory: toValidCategory(patch.defaultCategory ?? current.defaultCategory),
      defaultAudience:
        String(patch.defaultAudience ?? current.defaultAudience).trim() ||
        DEFAULT_SETTINGS.defaultAudience,
      defaultTone:
        String(patch.defaultTone ?? current.defaultTone).trim() || DEFAULT_SETTINGS.defaultTone,
      targetPlatform: current.targetPlatform,
      resolution: current.resolution,
      updatedAt: new Date().toISOString(),
    };

    this.state.settings = next;
    this.persist();
    return next;
  }

  listScripts(): ScriptRecord[] {
    const statusMap = new Map(
      this.state.queue.map((q) => [q.content_id.toLowerCase(), q.status])
    );
    return [...this.state.scripts]
      .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
      .map((s) => {
        const queueStatus = statusMap.get(s.content_id.toLowerCase());
        return {
          ...s,
          synced_to_sheet: Boolean(s.synced_to_sheet) || Boolean(queueStatus),
          source: queueStatus ? 'queue' : 'db',
          sheet_status: queueStatus,
        };
      });
  }

  saveScript(script: ScriptRecord): ScriptRecord {
    const contentId = String(script.content_id || '').trim() || generateUniqueContentId('SCR');
    const now = new Date().toISOString();
    const scenes: StoryboardScene[] = Array.isArray(script.scenes) ? script.scenes : [];
    const tags = Array.isArray(script.youtube_tags) ? script.youtube_tags : [];

    const existingIdx = this.state.scripts.findIndex(
      (s) => s.content_id.toLowerCase() === contentId.toLowerCase()
    );
    const prev = existingIdx >= 0 ? this.state.scripts[existingIdx] : null;

    const saved: ScriptRecord = {
      content_id: contentId,
      topic: String(script.topic || '').trim(),
      category: toValidCategory(script.category),
      duration: Math.max(15, Math.min(180, Math.round(Number(script.duration) || 60))),
      language: String(script.language || 'Indonesian').trim(),
      hook: String(script.hook || '').trim(),
      narration: String(script.narration || '').trim(),
      scenes,
      motion_style: toValidMotionStyle(script.motion_style),
      target_audience: String(script.target_audience || '').trim(),
      tone: String(script.tone || '').trim(),
      youtube_title: String(script.youtube_title || script.topic || '').trim(),
      youtube_description: String(script.youtube_description || '').trim(),
      youtube_tags: tags,
      thumbnail_prompt: String(script.thumbnail_prompt || '').trim(),
      created_by: String(script.created_by || prev?.created_by || 'Team Member').trim(),
      created_at: script.created_at || prev?.created_at || now,
      updated_at: now,
      synced_to_sheet: Boolean(script.synced_to_sheet) || Boolean(prev?.synced_to_sheet),
      synced_at: script.synced_at || prev?.synced_at,
      source: 'db',
    };

    if (existingIdx >= 0) {
      this.state.scripts[existingIdx] = saved;
    } else {
      this.state.scripts.unshift(saved);
    }

    this.persist();
    const queueRow = this.state.queue.find(
      (q) => q.content_id.toLowerCase() === contentId.toLowerCase()
    );
    return {
      ...saved,
      synced_to_sheet: saved.synced_to_sheet || Boolean(queueRow),
      source: queueRow ? 'queue' : 'db',
      sheet_status: queueRow?.status,
    };
  }

  deleteScript(contentId: string): boolean {
    const cleanId = contentId.trim().toLowerCase();
    const before = this.state.scripts.length;
    this.state.scripts = this.state.scripts.filter((s) => s.content_id.toLowerCase() !== cleanId);
    const deleted = this.state.scripts.length < before;
    if (deleted) this.persist();
    return deleted;
  }

  private normalizeQueueRow(row: QueueRow): QueueRow {
    const status = String(row.status || 'PENDING').trim().toUpperCase() || 'PENDING';
    const storyboardJson = row.storyboard_json || JSON.stringify(row.parsedScenes || []);
    return {
      ...row,
      status,
      storyboard_json: storyboardJson,
      parsedScenes: Array.isArray(row.parsedScenes)
        ? row.parsedScenes
        : parseStoryboardJson(storyboardJson),
      workerOwned: isWorkerOwnedStatus(status),
      editableByWeb: canWebEditRow(status),
      deletableByWeb: canWebDeleteRow(status),
    };
  }

  listQueueRows(): QueueRow[] {
    return [...this.state.queue]
      .sort((a, b) => b.rowNumber - a.rowNumber)
      .map((r) => this.normalizeQueueRow(r));
  }

  appendQueueRow(script: ScriptRecord): { row: QueueRow; syncedAt: string } {
    const validation = validateScriptForQueue(script);
    if (!validation.valid) {
      throw new LocalDbError(validation.errors.join(' '), 400);
    }

    const contentId = script.content_id.trim();
    const exists = this.state.queue.some(
      (q) => q.content_id.toLowerCase() === contentId.toLowerCase()
    );
    if (exists) {
      throw new LocalDbError(
        `Duplicate content_id "${contentId}" already exists in the local production queue. Click "New ID" to generate a fresh ID.`,
        409
      );
    }

    const now = new Date().toISOString();
    const createdAt = script.created_at || now;
    const storyboardJson = JSON.stringify(script.scenes);
    const row: QueueRow = this.normalizeQueueRow({
      rowNumber: this.state.nextQueueId++,
      content_id: contentId,
      created_at: createdAt,
      topic: script.topic.trim(),
      category: toValidCategory(script.category),
      duration: script.duration,
      language: script.language.trim(),
      hook: script.hook.trim(),
      narration: script.narration.trim(),
      storyboard_json: storyboardJson,
      motion_style: toValidMotionStyle(script.motion_style),
      youtube_title: script.youtube_title.trim(),
      youtube_description: (script.youtube_description || '').trim(),
      youtube_tags: script.youtube_tags || [],
      thumbnail_prompt: (script.thumbnail_prompt || '').trim(),
      status: 'PENDING',
      video_path: '',
      youtube_url: '',
      error_message: '',
      parsedScenes: script.scenes,
      workerOwned: false,
      editableByWeb: true,
      deletableByWeb: true,
    });

    this.state.queue.push(row);
    this.saveScript({
      ...script,
      content_id: contentId,
      synced_to_sheet: true,
      synced_at: now,
    });
    this.persist();
    return { row, syncedAt: now };
  }

  updatePendingRow(contentId: string, script: ScriptRecord): QueueRow {
    const cleanId = contentId.trim();
    const idx = this.state.queue.findIndex(
      (q) => q.content_id.toLowerCase() === cleanId.toLowerCase()
    );
    if (idx < 0) {
      throw new LocalDbError(`Queue item "${cleanId}" was not found.`, 404);
    }

    const existing = this.state.queue[idx];
    const liveStatus = String(existing.status || 'PENDING').toUpperCase();
    if (!canWebEditRow(liveStatus)) {
      throw new LocalDbError(
        `Cannot edit "${cleanId}" because its status is ${liveStatus} (owned by your local Linux renderer).`,
        409
      );
    }

    const validation = validateScriptForQueue({ ...script, content_id: cleanId });
    if (!validation.valid) {
      throw new LocalDbError(validation.errors.join(' '), 400);
    }

    const now = new Date().toISOString();
    const updated: QueueRow = this.normalizeQueueRow({
      ...existing,
      topic: script.topic.trim(),
      category: toValidCategory(script.category),
      duration: script.duration,
      language: script.language.trim(),
      hook: script.hook.trim(),
      narration: script.narration.trim(),
      storyboard_json: JSON.stringify(script.scenes),
      motion_style: toValidMotionStyle(script.motion_style),
      youtube_title: script.youtube_title.trim(),
      youtube_description: (script.youtube_description || '').trim(),
      youtube_tags: script.youtube_tags || [],
      thumbnail_prompt: (script.thumbnail_prompt || '').trim(),
      parsedScenes: script.scenes,
    });

    this.state.queue[idx] = updated;
    this.saveScript({
      ...script,
      content_id: cleanId,
      synced_to_sheet: true,
      synced_at: now,
    });
    this.persist();
    return updated;
  }

  deleteEligibleRow(contentId: string): { deletedContentId: string } {
    const cleanId = contentId.trim();
    const idx = this.state.queue.findIndex(
      (q) => q.content_id.toLowerCase() === cleanId.toLowerCase()
    );
    if (idx < 0) {
      throw new LocalDbError(`Queue item "${cleanId}" was not found.`, 404);
    }

    const liveStatus = String(this.state.queue[idx].status || 'PENDING').toUpperCase();
    if (!canWebDeleteRow(liveStatus)) {
      throw new LocalDbError(
        `Cannot delete "${cleanId}" because its status is ${liveStatus} (protected worker status).`,
        409
      );
    }

    this.state.queue.splice(idx, 1);
    this.persist();
    return { deletedContentId: cleanId };
  }

  getNextPendingJob(): QueueRow | null {
    const pending = this.state.queue
      .filter((q) => String(q.status || '').toUpperCase() === 'PENDING')
      .sort((a, b) => a.rowNumber - b.rowNumber);
    return pending[0] ? this.normalizeQueueRow(pending[0]) : null;
  }

  claimPendingJob(contentId: string): QueueRow {
    const cleanId = contentId.trim();
    const idx = this.state.queue.findIndex(
      (q) => q.content_id.toLowerCase() === cleanId.toLowerCase()
    );
    if (idx < 0) {
      throw new LocalDbError(`Job "${cleanId}" not found.`, 404);
    }
    const existing = this.state.queue[idx];
    if (String(existing.status || '').toUpperCase() !== 'PENDING') {
      throw new LocalDbError(
        `Job "${cleanId}" cannot be claimed because its status is already ${existing.status}.`,
        409
      );
    }
    const claimed = this.normalizeQueueRow({ ...existing, status: 'RENDERING' });
    this.state.queue[idx] = claimed;
    this.persist();
    return claimed;
  }

  updateWorkerJobStatus(
    contentId: string,
    patch: {
      status: string;
      video_path?: string;
      youtube_url?: string;
      error_message?: string;
    }
  ): QueueRow {
    const cleanId = contentId.trim();
    const idx = this.state.queue.findIndex(
      (q) => q.content_id.toLowerCase() === cleanId.toLowerCase()
    );
    if (idx < 0) {
      throw new LocalDbError(`Job "${cleanId}" not found.`, 404);
    }

    const normalizedStatus = String(patch.status || '').trim().toUpperCase();
    const allowedStatuses = new Set([
      'PENDING',
      'CLAIMED',
      'DOWNLOADING',
      'RENDERING',
      'PROCESSING',
      'UPLOADING',
      'COMPLETED',
      'UPLOADED',
      'PUBLISHED',
      'FAILED',
    ]);
    if (!allowedStatuses.has(normalizedStatus)) {
      throw new LocalDbError(`Unsupported worker status "${patch.status}".`, 400);
    }

    const existing = this.state.queue[idx];
    const updated = this.normalizeQueueRow({
      ...existing,
      status: normalizedStatus,
      video_path: patch.video_path !== undefined ? String(patch.video_path) : existing.video_path,
      youtube_url:
        patch.youtube_url !== undefined ? String(patch.youtube_url) : existing.youtube_url,
      error_message:
        patch.error_message !== undefined ? String(patch.error_message) : existing.error_message,
    });

    this.state.queue[idx] = updated;
    this.persist();
    return updated;
  }

  syncFromSheetRows(sheetRows: QueueRow[]): { imported: number; updated: number } {
    let imported = 0;
    let updated = 0;
    const now = new Date().toISOString();
    const settings = this.getSettings();

    for (const row of sheetRows) {
      const cleanId = String(row.content_id || '').trim();
      if (!cleanId) continue;

      const idx = this.state.queue.findIndex(
        (q) => q.content_id.toLowerCase() === cleanId.toLowerCase()
      );

      if (idx < 0) {
        const nextRow = this.normalizeQueueRow({
          ...row,
          rowNumber: this.state.nextQueueId++,
          content_id: cleanId,
          created_at: row.created_at || now,
          category: toValidCategory(row.category),
          duration: Math.max(15, Math.min(180, Math.round(Number(row.duration) || 60))),
          language: row.language || 'Indonesian',
          motion_style: toValidMotionStyle(row.motion_style),
          youtube_title: row.youtube_title || row.topic || '',
        });
        this.state.queue.push(nextRow);

        const asScript = queueRowToScriptRecord(nextRow, {
          defaultCategory: settings.defaultCategory,
          defaultMotionStyle: settings.defaultMotionStyle,
          defaultAudience: settings.defaultAudience,
          defaultTone: settings.defaultTone,
        });
        this.saveScript({ ...asScript, synced_to_sheet: true, synced_at: now });
        imported += 1;
      } else {
        const existing = this.state.queue[idx];
        const nextStatus = String(row.status || 'PENDING').trim().toUpperCase() || 'PENDING';
        const nextVideoPath = row.video_path || existing.video_path || '';
        const nextYoutubeUrl = row.youtube_url || existing.youtube_url || '';
        const nextError = row.error_message || existing.error_message || '';

        const changed =
          String(existing.status || '').toUpperCase() !== nextStatus ||
          existing.video_path !== nextVideoPath ||
          existing.youtube_url !== nextYoutubeUrl ||
          existing.error_message !== nextError;

        if (changed) {
          this.state.queue[idx] = this.normalizeQueueRow({
            ...existing,
            status: nextStatus,
            video_path: nextVideoPath,
            youtube_url: nextYoutubeUrl,
            error_message: nextError,
          });
          updated += 1;
        }
      }
    }

    if (imported > 0 || updated > 0) {
      this.persist();
    }
    return { imported, updated };
  }

  getDbInfo(): LocalDbInfo {
    let fileSizeBytes = 0;
    if (this.dbPath !== ':memory:') {
      try {
        fileSizeBytes = fs.statSync(this.dbPath).size;
      } catch {
        fileSizeBytes = 0;
      }
    }

    const pendingCount = this.state.queue.filter((r) => r.status === 'PENDING').length;
    const completedCount = this.state.queue.filter((r) =>
      ['COMPLETED', 'UPLOADED', 'PUBLISHED'].includes(r.status)
    ).length;

    return {
      engine: process.env.VERCEL ? 'Serverless /tmp + Google Sheets' : 'JSON Store (Local File)',
      dbPath: this.dbPath,
      absolutePath: this.dbPath,
      walMode: false,
      fileSizeBytes,
      scriptsCount: this.state.scripts.length,
      queueCount: this.state.queue.length,
      pendingCount,
      completedCount,
      checkedAt: new Date().toISOString(),
    };
  }
}
