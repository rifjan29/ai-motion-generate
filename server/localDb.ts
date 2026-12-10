import fs from 'node:fs';
import { createRequire } from 'node:module';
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
} from '../src/shared/types';
import {
  canWebDeleteRow,
  canWebEditRow,
  generateUniqueContentId,
  isWorkerOwnedStatus,
  normalizeAppsScriptWebAppUrl,
  parseStoryboardJson,
  queueRowToScriptRecord,
  validateScriptForQueue,
} from '../src/shared/scriptLogic';
import { STARTER_TEMPLATES } from '../src/shared/starterTemplates';
import { JsonStudioDb } from './jsonFallbackDb';
import { LocalDbError, type StudioDb } from './storageTypes';

export { LocalDbError, type StudioDb };

interface SqliteStatementLike {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint };
}

interface DatabaseSyncLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatementLike;
  close(): void;
}

interface NodeSqliteModuleLike {
  DatabaseSync: new (location: string) => DatabaseSyncLike;
}

function loadNodeSqlite(): NodeSqliteModuleLike | null {
  try {
    const req = createRequire(import.meta.url);
    const sqliteBuiltin = ['node', 'sqlite'].join(':');
    const mod = req(sqliteBuiltin) as NodeSqliteModuleLike;
    if (mod && typeof mod.DatabaseSync === 'function') {
      return mod;
    }
  } catch {
    // node:sqlite is unavailable in this Node.js runtime
  }
  return null;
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

function parseTagsJson(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((t) => String(t).trim()).filter(Boolean);
    }
  } catch {
    return raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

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

export function resolveDatabasePath(
  requestedPath?: string,
  env: Record<string, string | undefined> = process.env
): string {
  const raw = requestedPath?.trim() || env.LOCAL_DB_PATH?.trim() || '';
  if (raw === ':memory:') {
    return ':memory:';
  }

  const isVercel = Boolean(env.VERCEL);
  if (isVercel) {
    if (raw && raw.startsWith('/tmp/')) {
      return raw;
    }
    const baseName = raw ? path.basename(raw) : 'content_studio.db';
    const safeName = baseName && baseName !== '.' && baseName !== '..' ? baseName : 'content_studio.db';
    return path.join('/tmp', safeName);
  }

  return raw || path.resolve(process.cwd(), 'data', 'content_studio.db');
}

export class LocalStudioDb implements StudioDb {
  readonly dbPath: string;
  private readonly db: DatabaseSyncLike;
  private explicitlyDisconnectedSheet = false;

  constructor(dbPath?: string) {
    const sqliteMod = loadNodeSqlite();
    if (!sqliteMod) {
      throw new LocalDbError(
        'Native node:sqlite is not available in this Node.js runtime.',
        500
      );
    }

    const resolved = resolveDatabasePath(dbPath);
    this.dbPath = resolved;

    if (resolved !== ':memory:') {
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new sqliteMod.DatabaseSync(resolved);
    this.initSchema();
  }

  private initSchema() {
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scripts (
        content_id TEXT PRIMARY KEY,
        topic TEXT NOT NULL,
        category TEXT NOT NULL,
        duration INTEGER NOT NULL,
        language TEXT NOT NULL,
        hook TEXT NOT NULL,
        narration TEXT NOT NULL,
        storyboard_json TEXT NOT NULL,
        motion_style TEXT NOT NULL,
        target_audience TEXT NOT NULL DEFAULT '',
        tone TEXT NOT NULL DEFAULT '',
        youtube_title TEXT NOT NULL,
        youtube_description TEXT NOT NULL DEFAULT '',
        youtube_tags_json TEXT NOT NULL DEFAULT '[]',
        thumbnail_prompt TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT 'Team Member',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        synced_to_queue INTEGER NOT NULL DEFAULT 0,
        synced_at TEXT
      );

      CREATE TABLE IF NOT EXISTS production_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
        created_at TEXT NOT NULL,
        topic TEXT NOT NULL,
        category TEXT NOT NULL,
        duration INTEGER NOT NULL,
        language TEXT NOT NULL,
        hook TEXT NOT NULL,
        narration TEXT NOT NULL,
        storyboard_json TEXT NOT NULL,
        motion_style TEXT NOT NULL,
        youtube_title TEXT NOT NULL,
        youtube_description TEXT NOT NULL DEFAULT '',
        youtube_tags_json TEXT NOT NULL DEFAULT '[]',
        thumbnail_prompt TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'PENDING',
        video_path TEXT NOT NULL DEFAULT '',
        youtube_url TEXT NOT NULL DEFAULT '',
        error_message TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        sheets_webapp_url TEXT NOT NULL DEFAULT '',
        spreadsheet_title TEXT NOT NULL DEFAULT '',
        spreadsheet_url TEXT NOT NULL DEFAULT '',
        author_name TEXT NOT NULL,
        default_language TEXT NOT NULL,
        default_duration INTEGER NOT NULL,
        default_motion_style TEXT NOT NULL,
        default_category TEXT NOT NULL,
        default_audience TEXT NOT NULL,
        default_tone TEXT NOT NULL,
        target_platform TEXT NOT NULL,
        resolution TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_queue_status ON production_queue(status);
      CREATE INDEX IF NOT EXISTS idx_scripts_updated ON scripts(updated_at DESC);
    `);

    // Auto-migrate existing SQLite files created before spreadsheet columns existed
    const cols = this.db
      .prepare('PRAGMA table_info(app_settings)')
      .all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('sheets_webapp_url')) {
      this.db.exec("ALTER TABLE app_settings ADD COLUMN sheets_webapp_url TEXT NOT NULL DEFAULT '';");
    }
    if (!colNames.has('spreadsheet_title')) {
      this.db.exec("ALTER TABLE app_settings ADD COLUMN spreadsheet_title TEXT NOT NULL DEFAULT '';");
    }
    if (!colNames.has('spreadsheet_url')) {
      this.db.exec("ALTER TABLE app_settings ADD COLUMN spreadsheet_url TEXT NOT NULL DEFAULT '';");
    }

    // Ensure default settings row exists
    const settingsRow = this.db.prepare('SELECT id FROM app_settings WHERE id = 1').get();
    if (!settingsRow) {
      const now = new Date().toISOString();
      const envSheetUrl = normalizeAppsScriptWebAppUrl(process.env.SHEETS_WEBAPP_URL || '');
      this.db
        .prepare(
          `INSERT INTO app_settings (
            id, sheets_webapp_url, spreadsheet_title, spreadsheet_url,
            author_name, default_language, default_duration, default_motion_style,
            default_category, default_audience, default_tone, target_platform, resolution, updated_at
          ) VALUES (1, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          envSheetUrl,
          DEFAULT_SETTINGS.authorName,
          DEFAULT_SETTINGS.defaultLanguage,
          DEFAULT_SETTINGS.defaultDuration,
          DEFAULT_SETTINGS.defaultMotionStyle,
          DEFAULT_SETTINGS.defaultCategory,
          DEFAULT_SETTINGS.defaultAudience,
          DEFAULT_SETTINGS.defaultTone,
          DEFAULT_SETTINGS.targetPlatform,
          DEFAULT_SETTINGS.resolution,
          now
        );
    }

    // Seed initial 3D Indonesian camera script on brand-new DB so studio starts with a real persisted script
    const scriptCountRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM scripts')
      .get() as { count: number };
    if ((scriptCountRow?.count ?? 0) === 0 && STARTER_TEMPLATES[0]) {
      const now = new Date().toISOString();
      this.saveScript({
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

  close() {
    this.db.close();
  }

  // ---- Settings ----
  getSettings(): AppSettings {
    const row = this.db
      .prepare('SELECT * FROM app_settings WHERE id = 1')
      .get() as Record<string, any> | undefined;

    const envSheetUrl = !this.explicitlyDisconnectedSheet
      ? normalizeAppsScriptWebAppUrl(process.env.SHEETS_WEBAPP_URL || '')
      : '';

    if (!row) {
      return {
        ...DEFAULT_SETTINGS,
        sheetsWebAppUrl: envSheetUrl,
      };
    }

    const dbSheetUrl = String(row.sheets_webapp_url || '');

    return {
      sheetsWebAppUrl: dbSheetUrl || envSheetUrl,
      spreadsheetTitle: String(row.spreadsheet_title || ''),
      spreadsheetUrl: String(row.spreadsheet_url || ''),
      authorName: String(row.author_name || DEFAULT_SETTINGS.authorName),
      defaultLanguage: String(row.default_language || DEFAULT_SETTINGS.defaultLanguage),
      defaultDuration: Number(row.default_duration) || DEFAULT_SETTINGS.defaultDuration,
      defaultMotionStyle: toValidMotionStyle(row.default_motion_style),
      defaultCategory: toValidCategory(row.default_category),
      defaultAudience: String(row.default_audience || DEFAULT_SETTINGS.defaultAudience),
      defaultTone: String(row.default_tone || DEFAULT_SETTINGS.defaultTone),
      targetPlatform: String(row.target_platform || DEFAULT_SETTINGS.targetPlatform),
      resolution: String(row.resolution || DEFAULT_SETTINGS.resolution),
      updatedAt: String(row.updated_at || new Date().toISOString()),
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

    this.db
      .prepare(
        `UPDATE app_settings
         SET sheets_webapp_url = ?, spreadsheet_title = ?, spreadsheet_url = ?,
             author_name = ?, default_language = ?, default_duration = ?, default_motion_style = ?,
             default_category = ?, default_audience = ?, default_tone = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(
        next.sheetsWebAppUrl,
        next.spreadsheetTitle,
        next.spreadsheetUrl,
        next.authorName,
        next.defaultLanguage,
        next.defaultDuration,
        next.defaultMotionStyle,
        next.defaultCategory,
        next.defaultAudience,
        next.defaultTone,
        next.updatedAt
      );

    return next;
  }

  // ---- Scripts (Saved Drafts & Library) ----
  private mapScriptRow(row: Record<string, any>, queueStatusMap?: Map<string, string>): ScriptRecord {
    const contentId = String(row.content_id || '');
    const queueStatus = queueStatusMap?.get(contentId.toLowerCase());
    return {
      content_id: contentId,
      topic: String(row.topic || ''),
      category: toValidCategory(row.category),
      duration: Number(row.duration) || 60,
      language: String(row.language || 'Indonesian'),
      hook: String(row.hook || ''),
      narration: String(row.narration || ''),
      scenes: parseStoryboardJson(String(row.storyboard_json || '[]')),
      motion_style: toValidMotionStyle(row.motion_style),
      target_audience: String(row.target_audience || ''),
      tone: String(row.tone || ''),
      youtube_title: String(row.youtube_title || ''),
      youtube_description: String(row.youtube_description || ''),
      youtube_tags: parseTagsJson(row.youtube_tags_json),
      thumbnail_prompt: String(row.thumbnail_prompt || ''),
      created_by: String(row.created_by || 'Team Member'),
      created_at: String(row.created_at || ''),
      updated_at: String(row.updated_at || ''),
      synced_to_sheet: Boolean(row.synced_to_queue) || Boolean(queueStatus),
      synced_at: row.synced_at ? String(row.synced_at) : undefined,
      source: queueStatus ? 'queue' : 'db',
      sheet_status: queueStatus,
    };
  }

  listScripts(): ScriptRecord[] {
    const queueStatuses = this.db
      .prepare('SELECT content_id, status FROM production_queue')
      .all() as Array<{ content_id: string; status: string }>;
    const statusMap = new Map<string, string>(
      queueStatuses.map((q) => [String(q.content_id).toLowerCase(), String(q.status)])
    );

    const rows = this.db
      .prepare('SELECT * FROM scripts ORDER BY updated_at DESC')
      .all() as Array<Record<string, any>>;

    return rows.map((r) => this.mapScriptRow(r, statusMap));
  }

  saveScript(script: ScriptRecord): ScriptRecord {
    const contentId = String(script.content_id || '').trim() || generateUniqueContentId('SCR');
    const now = new Date().toISOString();
    const createdAt = script.created_at || now;
    const scenes: StoryboardScene[] = Array.isArray(script.scenes) ? script.scenes : [];
    const tags = Array.isArray(script.youtube_tags) ? script.youtube_tags : [];

    this.db
      .prepare(
        `INSERT INTO scripts (
          content_id, topic, category, duration, language, hook, narration, storyboard_json,
          motion_style, target_audience, tone, youtube_title, youtube_description,
          youtube_tags_json, thumbnail_prompt, created_by, created_at, updated_at,
          synced_to_queue, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(content_id) DO UPDATE SET
          topic = excluded.topic,
          category = excluded.category,
          duration = excluded.duration,
          language = excluded.language,
          hook = excluded.hook,
          narration = excluded.narration,
          storyboard_json = excluded.storyboard_json,
          motion_style = excluded.motion_style,
          target_audience = excluded.target_audience,
          tone = excluded.tone,
          youtube_title = excluded.youtube_title,
          youtube_description = excluded.youtube_description,
          youtube_tags_json = excluded.youtube_tags_json,
          thumbnail_prompt = excluded.thumbnail_prompt,
          updated_at = excluded.updated_at,
          synced_to_queue = MAX(scripts.synced_to_queue, excluded.synced_to_queue),
          synced_at = COALESCE(excluded.synced_at, scripts.synced_at)`
      )
      .run(
        contentId,
        String(script.topic || '').trim(),
        toValidCategory(script.category),
        Math.max(15, Math.min(180, Math.round(Number(script.duration) || 60))),
        String(script.language || 'Indonesian').trim(),
        String(script.hook || '').trim(),
        String(script.narration || '').trim(),
        JSON.stringify(scenes),
        toValidMotionStyle(script.motion_style),
        String(script.target_audience || '').trim(),
        String(script.tone || '').trim(),
        String(script.youtube_title || script.topic || '').trim(),
        String(script.youtube_description || '').trim(),
        JSON.stringify(tags),
        String(script.thumbnail_prompt || '').trim(),
        String(script.created_by || 'Team Member').trim(),
        createdAt,
        now,
        script.synced_to_sheet ? 1 : 0,
        script.synced_at || null
      );

    const saved = this.db
      .prepare('SELECT * FROM scripts WHERE content_id = ?')
      .get(contentId) as Record<string, any>;
    const queueRow = this.db
      .prepare('SELECT status FROM production_queue WHERE content_id = ?')
      .get(contentId) as { status: string } | undefined;
    const statusMap = new Map<string, string>();
    if (queueRow?.status) {
      statusMap.set(contentId.toLowerCase(), queueRow.status);
    }
    return this.mapScriptRow(saved, statusMap);
  }

  deleteScript(contentId: string): boolean {
    const result = this.db
      .prepare('DELETE FROM scripts WHERE content_id = ?')
      .run(contentId.trim());
    return Number(result.changes) > 0;
  }

  // ---- Production Queue (CONTENT_QUEUE in Local SQLite) ----
  private mapQueueRow(row: Record<string, any>): QueueRow {
    const status = String(row.status || 'PENDING').trim().toUpperCase() || 'PENDING';
    const storyboardJson = String(row.storyboard_json || '[]');
    return {
      rowNumber: Number(row.id) || 1,
      content_id: String(row.content_id || ''),
      created_at: String(row.created_at || ''),
      topic: String(row.topic || ''),
      category: String(row.category || ''),
      duration: Number(row.duration) || 60,
      language: String(row.language || 'Indonesian'),
      hook: String(row.hook || ''),
      narration: String(row.narration || ''),
      storyboard_json: storyboardJson,
      motion_style: String(row.motion_style || 'Mixed Motion Graphics'),
      youtube_title: String(row.youtube_title || ''),
      youtube_description: String(row.youtube_description || ''),
      youtube_tags: parseTagsJson(row.youtube_tags_json),
      thumbnail_prompt: String(row.thumbnail_prompt || ''),
      status,
      video_path: String(row.video_path || ''),
      youtube_url: String(row.youtube_url || ''),
      error_message: String(row.error_message || ''),
      parsedScenes: parseStoryboardJson(storyboardJson),
      workerOwned: isWorkerOwnedStatus(status),
      editableByWeb: canWebEditRow(status),
      deletableByWeb: canWebDeleteRow(status),
    };
  }

  listQueueRows(): QueueRow[] {
    const rows = this.db
      .prepare('SELECT * FROM production_queue ORDER BY id DESC')
      .all() as Array<Record<string, any>>;
    return rows.map((r) => this.mapQueueRow(r));
  }

  appendQueueRow(script: ScriptRecord): { row: QueueRow; syncedAt: string } {
    const validation = validateScriptForQueue(script);
    if (!validation.valid) {
      throw new LocalDbError(validation.errors.join(' '), 400);
    }

    const contentId = script.content_id.trim();
    const existing = this.db
      .prepare('SELECT content_id FROM production_queue WHERE content_id = ?')
      .get(contentId);
    if (existing) {
      throw new LocalDbError(
        `Duplicate content_id "${contentId}" already exists in the local production queue. Click "New ID" to generate a fresh ID.`,
        409
      );
    }

    const now = new Date().toISOString();
    const createdAt = script.created_at || now;
    const storyboardJson = JSON.stringify(script.scenes);
    const tagsJson = JSON.stringify(script.youtube_tags || []);

    this.db
      .prepare(
        `INSERT INTO production_queue (
          content_id, created_at, topic, category, duration, language, hook, narration,
          storyboard_json, motion_style, youtube_title, youtube_description,
          youtube_tags_json, thumbnail_prompt, status, video_path, youtube_url, error_message, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', '', '', '', ?)`
      )
      .run(
        contentId,
        createdAt,
        script.topic.trim(),
        toValidCategory(script.category),
        script.duration,
        script.language.trim(),
        script.hook.trim(),
        script.narration.trim(),
        storyboardJson,
        toValidMotionStyle(script.motion_style),
        script.youtube_title.trim(),
        (script.youtube_description || '').trim(),
        tagsJson,
        (script.thumbnail_prompt || '').trim(),
        now
      );

    // Also persist/mark script in scripts table
    this.saveScript({
      ...script,
      content_id: contentId,
      synced_to_sheet: true,
      synced_at: now,
    });

    const inserted = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(contentId) as Record<string, any>;

    return { row: this.mapQueueRow(inserted), syncedAt: now };
  }

  updatePendingRow(contentId: string, script: ScriptRecord): QueueRow {
    const cleanId = contentId.trim();
    const existing = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(cleanId) as Record<string, any> | undefined;

    if (!existing) {
      throw new LocalDbError(`Queue item "${cleanId}" was not found.`, 404);
    }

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
    this.db
      .prepare(
        `UPDATE production_queue
         SET topic = ?, category = ?, duration = ?, language = ?, hook = ?, narration = ?,
             storyboard_json = ?, motion_style = ?, youtube_title = ?, youtube_description = ?,
             youtube_tags_json = ?, thumbnail_prompt = ?, updated_at = ?
         WHERE content_id = ?`
      )
      .run(
        script.topic.trim(),
        toValidCategory(script.category),
        script.duration,
        script.language.trim(),
        script.hook.trim(),
        script.narration.trim(),
        JSON.stringify(script.scenes),
        toValidMotionStyle(script.motion_style),
        script.youtube_title.trim(),
        (script.youtube_description || '').trim(),
        JSON.stringify(script.youtube_tags || []),
        (script.thumbnail_prompt || '').trim(),
        now,
        cleanId
      );

    this.saveScript({
      ...script,
      content_id: cleanId,
      synced_to_sheet: true,
      synced_at: now,
    });

    const updated = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(cleanId) as Record<string, any>;

    return this.mapQueueRow(updated);
  }

  deleteEligibleRow(contentId: string): { deletedContentId: string } {
    const cleanId = contentId.trim();
    const existing = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(cleanId) as Record<string, any> | undefined;

    if (!existing) {
      throw new LocalDbError(`Queue item "${cleanId}" was not found.`, 404);
    }

    const liveStatus = String(existing.status || 'PENDING').toUpperCase();
    if (!canWebDeleteRow(liveStatus)) {
      throw new LocalDbError(
        `Cannot delete "${cleanId}" because its status is ${liveStatus} (protected worker status).`,
        409
      );
    }

    this.db.prepare('DELETE FROM production_queue WHERE content_id = ?').run(cleanId);
    return { deletedContentId: cleanId };
  }

  // ---- Local Linux Renderer Worker Endpoints ----
  getNextPendingJob(): QueueRow | null {
    const row = this.db
      .prepare("SELECT * FROM production_queue WHERE status = 'PENDING' ORDER BY id ASC LIMIT 1")
      .get() as Record<string, any> | undefined;
    return row ? this.mapQueueRow(row) : null;
  }

  claimPendingJob(contentId: string): QueueRow {
    const cleanId = contentId.trim();
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        "UPDATE production_queue SET status = 'RENDERING', updated_at = ? WHERE content_id = ? AND status = 'PENDING'"
      )
      .run(now, cleanId);

    if (Number(result.changes) === 0) {
      const existing = this.db
        .prepare('SELECT status FROM production_queue WHERE content_id = ?')
        .get(cleanId) as { status: string } | undefined;
      if (!existing) {
        throw new LocalDbError(`Job "${cleanId}" not found.`, 404);
      }
      throw new LocalDbError(
        `Job "${cleanId}" cannot be claimed because its status is already ${existing.status}.`,
        409
      );
    }

    const row = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(cleanId) as Record<string, any>;
    return this.mapQueueRow(row);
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
    const existing = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(cleanId) as Record<string, any> | undefined;
    if (!existing) {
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

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE production_queue
         SET status = ?,
             video_path = COALESCE(?, video_path),
             youtube_url = COALESCE(?, youtube_url),
             error_message = COALESCE(?, error_message),
             updated_at = ?
         WHERE content_id = ?`
      )
      .run(
        normalizedStatus,
        patch.video_path !== undefined ? String(patch.video_path) : null,
        patch.youtube_url !== undefined ? String(patch.youtube_url) : null,
        patch.error_message !== undefined ? String(patch.error_message) : null,
        now,
        cleanId
      );

    const updated = this.db
      .prepare('SELECT * FROM production_queue WHERE content_id = ?')
      .get(cleanId) as Record<string, any>;
    return this.mapQueueRow(updated);
  }

  /**
   * Merges rows fetched from Google Sheets CONTENT_QUEUE into local SQLite:
   * - Imports missing rows into local production_queue & scripts.
   * - Updates worker-owned columns (status, video_path, youtube_url, error_message) on existing rows.
   */
  syncFromSheetRows(sheetRows: QueueRow[]): { imported: number; updated: number } {
    let imported = 0;
    let updated = 0;
    const now = new Date().toISOString();
    const settings = this.getSettings();

    for (const row of sheetRows) {
      const cleanId = String(row.content_id || '').trim();
      if (!cleanId) continue;

      const existing = this.db
        .prepare('SELECT * FROM production_queue WHERE content_id = ?')
        .get(cleanId) as Record<string, any> | undefined;

      if (!existing) {
        this.db
          .prepare(
            `INSERT INTO production_queue (
              content_id, created_at, topic, category, duration, language, hook, narration,
              storyboard_json, motion_style, youtube_title, youtube_description,
              youtube_tags_json, thumbnail_prompt, status, video_path, youtube_url, error_message, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            cleanId,
            row.created_at || now,
            row.topic || '',
            toValidCategory(row.category),
            Math.max(15, Math.min(180, Math.round(Number(row.duration) || 60))),
            row.language || 'Indonesian',
            row.hook || '',
            row.narration || '',
            row.storyboard_json || JSON.stringify(row.parsedScenes || []),
            toValidMotionStyle(row.motion_style),
            row.youtube_title || row.topic || '',
            row.youtube_description || '',
            JSON.stringify(row.youtube_tags || []),
            row.thumbnail_prompt || '',
            String(row.status || 'PENDING').trim().toUpperCase() || 'PENDING',
            row.video_path || '',
            row.youtube_url || '',
            row.error_message || '',
            now
          );

        const asScript = queueRowToScriptRecord(row, {
          defaultCategory: settings.defaultCategory,
          defaultMotionStyle: settings.defaultMotionStyle,
          defaultAudience: settings.defaultAudience,
          defaultTone: settings.defaultTone,
        });
        this.saveScript({ ...asScript, synced_to_sheet: true, synced_at: now });
        imported += 1;
      } else {
        const nextStatus = String(row.status || 'PENDING').trim().toUpperCase() || 'PENDING';
        const nextVideoPath = row.video_path || String(existing.video_path || '');
        const nextYoutubeUrl = row.youtube_url || String(existing.youtube_url || '');
        const nextError = row.error_message || String(existing.error_message || '');

        const changed =
          String(existing.status || '').toUpperCase() !== nextStatus ||
          String(existing.video_path || '') !== nextVideoPath ||
          String(existing.youtube_url || '') !== nextYoutubeUrl ||
          String(existing.error_message || '') !== nextError;

        if (changed) {
          this.db
            .prepare(
              `UPDATE production_queue
               SET status = ?, video_path = ?, youtube_url = ?, error_message = ?, updated_at = ?
               WHERE content_id = ?`
            )
            .run(nextStatus, nextVideoPath, nextYoutubeUrl, nextError, now, cleanId);
          updated += 1;
        }
      }
    }

    return { imported, updated };
  }

  // ---- Local Database Diagnostics & Info ----
  getDbInfo(): LocalDbInfo {
    const scriptsCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM scripts').get() as { count: number }
    ).count;
    const queueCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM production_queue').get() as { count: number }
    ).count;
    const pendingCount = (
      this.db
        .prepare("SELECT COUNT(*) AS count FROM production_queue WHERE status = 'PENDING'")
        .get() as { count: number }
    ).count;
    const completedCount = (
      this.db
        .prepare(
          "SELECT COUNT(*) AS count FROM production_queue WHERE status IN ('COMPLETED', 'UPLOADED', 'PUBLISHED')"
        )
        .get() as { count: number }
    ).count;

    let fileSizeBytes = 0;
    if (this.dbPath !== ':memory:') {
      try {
        fileSizeBytes = fs.statSync(this.dbPath).size;
      } catch {
        fileSizeBytes = 0;
      }
    }

    const relativePath =
      this.dbPath === ':memory:'
        ? ':memory:'
        : path.relative(process.cwd(), this.dbPath) || this.dbPath;

    return {
      engine: 'SQLite (Local File)',
      dbPath: relativePath,
      absolutePath: this.dbPath,
      walMode: this.dbPath !== ':memory:',
      fileSizeBytes,
      scriptsCount,
      queueCount,
      pendingCount,
      completedCount,
      checkedAt: new Date().toISOString(),
    };
  }
}

let singletonDb: StudioDb | null = null;

export function getLocalStudioDb(): StudioDb {
  if (!singletonDb) {
    if (process.env.VERCEL) {
      // On Vercel serverless, prefer zero-native-dependency /tmp JSON store backed by Google Sheets
      singletonDb = new JsonStudioDb();
    } else {
      try {
        singletonDb = new LocalStudioDb();
      } catch {
        singletonDb = new JsonStudioDb();
      }
    }
  }
  return singletonDb;
}
