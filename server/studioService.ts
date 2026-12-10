import { z } from 'zod';
import {
  CONTENT_CATEGORIES,
  MOTION_STYLES,
  type AppSettings,
  type LocalDbInfo,
  type MotionStyle,
  type QueueRow,
  type ScriptRecord,
  type SheetConnectionInfo,
  type SheetSyncSummary,
  type StoryboardScene,
} from '../src/shared/types';
import {
  isSafeContentId,
  normalizeAppsScriptWebAppUrl,
  queueRowsToCsv,
  queueRowToScriptRecord,
  validateScriptForQueue,
} from '../src/shared/scriptLogic';
import { generateVideoScript, regenerateStoryboardScene } from './geminiService';
import { getLocalStudioDb } from './localDb';
import { LocalDbError, type StudioDb } from './storageTypes';
import {
  appendSheetQueueRow,
  AppsScriptBridgeError,
  deleteSheetEligibleRow,
  listSheetQueueRows,
  pingAppsScript,
  updateSheetPendingRow,
  type FetchLike,
} from './appsScriptBridge';

const generateScriptSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200).optional(),
    topic: z.string().trim().min(3, 'Topic must be at least 3 characters').max(200).optional(),
    description: z.string().trim().max(1500).optional(),
    category: z.enum(CONTENT_CATEGORIES).optional(),
    targetAudience: z.string().trim().min(2).max(160).optional(),
    language: z.string().trim().min(2).max(60).optional(),
    tone: z.string().trim().min(2).max(120).optional(),
    duration: z.coerce.number().int().min(15).max(180).optional(),
    motionStyle: z.enum(MOTION_STYLES).optional(),
    createdBy: z.string().trim().max(120).optional(),
  })
  .refine((data) => Boolean((data.title || data.topic || '').trim().length >= 3), {
    message: 'Title must be at least 3 characters',
    path: ['title'],
  });

const workerStatusSchema = z.object({
  status: z.string().trim().min(2).max(32),
  video_path: z.string().max(1000).optional(),
  youtube_url: z.string().max(1000).optional(),
  error_message: z.string().max(2000).optional(),
});

export interface StudioServiceOptions {
  db?: StudioDb;
  fetchImpl?: FetchLike;
  autoHydrateFromSheet?: boolean;
}

export function createStudioService(options?: StudioServiceOptions) {
  const db = options?.db ?? getLocalStudioDb();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const shouldAutoHydrate = options?.autoHydrateFromSheet ?? Boolean(process.env.VERCEL);

  let hydratedFromSheet = false;
  let hydrationPromise: Promise<void> | null = null;

  function resolveSheetUrl(explicitUrl?: string): string {
    const cleanExplicit = explicitUrl?.trim() ? normalizeAppsScriptWebAppUrl(explicitUrl.trim()) : '';
    if (cleanExplicit) return cleanExplicit;
    const saved = db.getSettings().sheetsWebAppUrl;
    if (saved) return saved;
    return normalizeAppsScriptWebAppUrl(process.env.SHEETS_WEBAPP_URL || '');
  }

  async function ensureColdStartSheetHydration(explicitUrl?: string): Promise<void> {
    if (!shouldAutoHydrate || hydratedFromSheet) return;
    if (db.listQueueRows().length > 0) {
      hydratedFromSheet = true;
      return;
    }

    const sheetUrl = resolveSheetUrl(explicitUrl);
    if (!sheetUrl) return;

    if (!hydrationPromise) {
      hydrationPromise = (async () => {
        try {
          const sheetRes = await listSheetQueueRows(sheetUrl, fetchImpl);
          db.syncFromSheetRows(sheetRes.rows);
          db.updateSettings({
            sheetsWebAppUrl: sheetUrl,
            spreadsheetTitle: sheetRes.spreadsheetTitle,
            spreadsheetUrl: sheetRes.spreadsheetUrl,
          });
          hydratedFromSheet = true;
        } catch {
          // Non-fatal: keep local store responsive even if Google Sheets is temporarily unreachable
        } finally {
          hydrationPromise = null;
        }
      })();
    }

    await hydrationPromise;
  }

  return {
    getDbInfo(): { info: LocalDbInfo } {
      return { info: db.getDbInfo() };
    },

    getSettings(cachedSheetUrl?: string): { settings: AppSettings } {
      let settings = db.getSettings();
      if (!settings.sheetsWebAppUrl && cachedSheetUrl) {
        const normalized = normalizeAppsScriptWebAppUrl(cachedSheetUrl);
        if (normalized) {
          settings = db.updateSettings({ sheetsWebAppUrl: normalized });
        }
      }
      return { settings };
    },

    updateSettings(patch: Partial<AppSettings>): { settings: AppSettings } {
      if (!patch || typeof patch !== 'object') {
        throw new LocalDbError('Settings payload is required.', 400);
      }
      return { settings: db.updateSettings(patch) };
    },

    async connectSheet(
      rawWebAppUrl: string
    ): Promise<{ connection: SheetConnectionInfo; settings: AppSettings }> {
      const candidate = rawWebAppUrl?.trim() || resolveSheetUrl();
      if (!candidate) {
        throw new LocalDbError(
          'Paste your Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec).',
          400
        );
      }
      const connection = await pingAppsScript(candidate, fetchImpl);
      const settings = db.updateSettings({
        sheetsWebAppUrl: connection.webAppUrl,
        spreadsheetTitle: connection.spreadsheetTitle,
        spreadsheetUrl: connection.spreadsheetUrl,
      });
      return { connection, settings };
    },

    disconnectSheet(): { ok: boolean; settings: AppSettings } {
      const settings = db.updateSettings({
        sheetsWebAppUrl: '',
        spreadsheetTitle: '',
        spreadsheetUrl: '',
      });
      return { ok: true, settings };
    },

    async syncSheets(explicitWebAppUrl?: string): Promise<{
      summary: SheetSyncSummary;
      rows: QueueRow[];
      scripts: ScriptRecord[];
      info: LocalDbInfo;
      settings: AppSettings;
    }> {
      const webAppUrl = resolveSheetUrl(explicitWebAppUrl);
      if (!webAppUrl) {
        throw new LocalDbError('Connect a Google Spreadsheet Apps Script Web App URL first.', 400);
      }

      const sheetRes = await listSheetQueueRows(webAppUrl, fetchImpl);
      const sheetIds = new Set(sheetRes.rows.map((r) => r.content_id.toLowerCase()));
      const merge = db.syncFromSheetRows(sheetRes.rows);

      const localRows = db.listQueueRows();
      const settingsNow = db.getSettings();
      let pushedToSheet = 0;

      for (const row of localRows) {
        if (row.status === 'PENDING' && !sheetIds.has(row.content_id.toLowerCase())) {
          const asScript = queueRowToScriptRecord(row, {
            defaultCategory: settingsNow.defaultCategory,
            defaultMotionStyle: settingsNow.defaultMotionStyle,
            defaultAudience: settingsNow.defaultAudience,
            defaultTone: settingsNow.defaultTone,
          });
          try {
            await appendSheetQueueRow(webAppUrl, asScript, fetchImpl);
            pushedToSheet += 1;
          } catch {
            // Skip duplicate or individual row errors while keeping local DB intact
          }
        }
      }

      const updatedSettings = db.updateSettings({
        sheetsWebAppUrl: webAppUrl,
        spreadsheetTitle: sheetRes.spreadsheetTitle,
        spreadsheetUrl: sheetRes.spreadsheetUrl,
      });

      hydratedFromSheet = true;
      const syncedAt = new Date().toISOString();
      return {
        summary: {
          importedFromSheet: merge.imported,
          updatedFromSheet: merge.updated,
          pushedToSheet,
          spreadsheetTitle: sheetRes.spreadsheetTitle,
          spreadsheetUrl: sheetRes.spreadsheetUrl,
          syncedAt,
        },
        rows: db.listQueueRows(),
        scripts: db.listScripts(),
        info: db.getDbInfo(),
        settings: updatedSettings,
      };
    },

    async listScripts(cachedSheetUrl?: string): Promise<{ scripts: ScriptRecord[]; fetchedAt: string }> {
      await ensureColdStartSheetHydration(cachedSheetUrl);
      return {
        scripts: db.listScripts(),
        fetchedAt: new Date().toISOString(),
      };
    },

    saveScript(script: ScriptRecord): { script: ScriptRecord; info: LocalDbInfo } {
      if (!script || typeof script !== 'object') {
        throw new LocalDbError('Script payload is required.', 400);
      }
      if (script.content_id && !isSafeContentId(String(script.content_id))) {
        throw new LocalDbError('Invalid content_id format.', 400);
      }
      const saved = db.saveScript(script);
      return { script: saved, info: db.getDbInfo() };
    },

    deleteScript(contentId: string): { ok: boolean; deletedContentId: string; info: LocalDbInfo } {
      const cleanId = String(contentId || '').trim();
      if (!isSafeContentId(cleanId)) {
        throw new LocalDbError('Invalid content_id.', 400);
      }
      const deleted = db.deleteScript(cleanId);
      if (!deleted) {
        throw new LocalDbError(`Saved script "${cleanId}" not found.`, 404);
      }
      return { ok: true, deletedContentId: cleanId, info: db.getDbInfo() };
    },

    async generateScript(payload: {
      title: string;
      description?: string;
      createdBy?: string;
    }): Promise<{ script: ScriptRecord; info: LocalDbInfo }> {
      const parsed = generateScriptSchema.safeParse(payload);
      if (!parsed.success) {
        throw new LocalDbError(
          parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          400
        );
      }
      const { title, topic, ...rest } = parsed.data;
      const generated = await generateVideoScript({
        ...rest,
        title: (title || topic || '').trim(),
      });
      const saved = db.saveScript({ ...generated, source: 'db' });
      return { script: saved, info: db.getDbInfo() };
    },

    async regenerateScene(payload: {
      topic: string;
      language: string;
      motionStyle: MotionStyle;
      scene: StoryboardScene;
      instruction?: string;
    }): Promise<{ scene: StoryboardScene }> {
      if (!payload?.topic || !payload?.scene || typeof payload.scene.scene_id !== 'number') {
        throw new LocalDbError('Topic and target scene are required.', 400);
      }
      const regenerated = await regenerateStoryboardScene({
        topic: String(payload.topic),
        language: String(payload.language || 'Indonesian'),
        motionStyle: (payload.motionStyle || 'Mixed Motion Graphics') as MotionStyle,
        scene: payload.scene,
        instruction: payload.instruction ? String(payload.instruction) : undefined,
      });
      return { scene: regenerated };
    },

    async getQueue(cachedSheetUrl?: string): Promise<{
      rows: QueueRow[];
      info: LocalDbInfo;
      fetchedAt: string;
    }> {
      await ensureColdStartSheetHydration(cachedSheetUrl);
      return {
        rows: db.listQueueRows(),
        info: db.getDbInfo(),
        fetchedAt: new Date().toISOString(),
      };
    },

    async saveToQueue(
      script: ScriptRecord,
      cachedSheetUrl?: string
    ): Promise<{
      ok: boolean;
      row: QueueRow;
      syncedAt: string;
      sheetSynced: boolean;
      sheetWarning?: string;
      info: LocalDbInfo;
    }> {
      if (!script || typeof script !== 'object') {
        throw new LocalDbError('Script payload is required.', 400);
      }
      const validation = validateScriptForQueue(script);
      if (!validation.valid) {
        throw new LocalDbError(validation.errors.join(' '), 400);
      }

      const result = db.appendQueueRow(script);

      let sheetSynced = false;
      let sheetWarning: string | undefined;
      const sheetUrl = resolveSheetUrl(cachedSheetUrl);
      if (sheetUrl) {
        try {
          await appendSheetQueueRow(sheetUrl, script, fetchImpl);
          sheetSynced = true;
        } catch (sheetErr: any) {
          sheetWarning =
            sheetErr?.message ||
            'Saved locally, but Google Sheets mirror failed. Use Sync Spreadsheet later.';
        }
      }

      return {
        ok: true,
        row: result.row,
        syncedAt: result.syncedAt,
        sheetSynced,
        sheetWarning,
        info: db.getDbInfo(),
      };
    },

    async updateQueueRow(
      contentId: string,
      script: ScriptRecord,
      cachedSheetUrl?: string
    ): Promise<{
      ok: boolean;
      row: QueueRow;
      sheetSynced: boolean;
      sheetWarning?: string;
      info: LocalDbInfo;
    }> {
      const cleanId = String(contentId || '').trim();
      if (!isSafeContentId(cleanId)) {
        throw new LocalDbError('Invalid content_id.', 400);
      }
      if (!script || typeof script !== 'object') {
        throw new LocalDbError('Updated script payload is required.', 400);
      }

      const updated = db.updatePendingRow(cleanId, script);

      let sheetSynced = false;
      let sheetWarning: string | undefined;
      const sheetUrl = resolveSheetUrl(cachedSheetUrl);
      if (sheetUrl) {
        try {
          await updateSheetPendingRow(sheetUrl, cleanId, script, fetchImpl);
          sheetSynced = true;
        } catch (sheetErr: any) {
          sheetWarning =
            sheetErr?.message ||
            'Updated locally, but Google Sheets mirror failed. Use Sync Spreadsheet later.';
        }
      }

      return {
        ok: true,
        row: updated,
        sheetSynced,
        sheetWarning,
        info: db.getDbInfo(),
      };
    },

    async deleteQueueRow(
      contentId: string,
      cachedSheetUrl?: string
    ): Promise<{
      ok: boolean;
      deletedContentId: string;
      sheetSynced: boolean;
      sheetWarning?: string;
      info: LocalDbInfo;
    }> {
      const cleanId = String(contentId || '').trim();
      if (!isSafeContentId(cleanId)) {
        throw new LocalDbError('Invalid content_id.', 400);
      }

      const deleted = db.deleteEligibleRow(cleanId);

      let sheetSynced = false;
      let sheetWarning: string | undefined;
      const sheetUrl = resolveSheetUrl(cachedSheetUrl);
      if (sheetUrl) {
        try {
          await deleteSheetEligibleRow(sheetUrl, cleanId, fetchImpl);
          sheetSynced = true;
        } catch (sheetErr: any) {
          sheetWarning =
            sheetErr?.message ||
            'Deleted locally, but Google Sheets mirror could not remove the row.';
        }
      }

      return {
        ok: true,
        ...deleted,
        sheetSynced,
        sheetWarning,
        info: db.getDbInfo(),
      };
    },

    async exportQueueJson(cachedSheetUrl?: string): Promise<string> {
      await ensureColdStartSheetHydration(cachedSheetUrl);
      return JSON.stringify(db.listQueueRows(), null, 2);
    },

    async exportQueueCsv(cachedSheetUrl?: string): Promise<string> {
      await ensureColdStartSheetHydration(cachedSheetUrl);
      return queueRowsToCsv(db.listQueueRows());
    },

    async getNextWorkerJob(): Promise<{ job: QueueRow | null }> {
      await ensureColdStartSheetHydration();
      return { job: db.getNextPendingJob() };
    },

    claimWorkerJob(contentId: string): { ok: boolean; job: QueueRow } {
      const cleanId = String(contentId || '').trim();
      if (!isSafeContentId(cleanId)) {
        throw new LocalDbError('Invalid content_id.', 400);
      }
      return { ok: true, job: db.claimPendingJob(cleanId) };
    },

    updateWorkerJobStatus(
      contentId: string,
      payload: unknown
    ): { ok: boolean; job: QueueRow } {
      const cleanId = String(contentId || '').trim();
      if (!isSafeContentId(cleanId)) {
        throw new LocalDbError('Invalid content_id.', 400);
      }
      const parsed = workerStatusSchema.safeParse(payload);
      if (!parsed.success) {
        throw new LocalDbError(
          parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          400
        );
      }
      const job = db.updateWorkerJobStatus(cleanId, {
        status: parsed.data.status,
        video_path: parsed.data.video_path,
        youtube_url: parsed.data.youtube_url,
        error_message: parsed.data.error_message,
      });
      return { ok: true, job };
    },
  };
}

export function getErrorStatusAndMessage(
  err: unknown,
  fallback = 'Unexpected server error.'
): { statusCode: number; message: string } {
  if (err instanceof LocalDbError) {
    return { statusCode: err.statusCode, message: err.message };
  }
  if (err instanceof AppsScriptBridgeError) {
    return { statusCode: err.statusCode, message: err.message };
  }
  return {
    statusCode: 500,
    message: err instanceof Error ? err.message : fallback,
  };
}

let singletonService: ReturnType<typeof createStudioService> | null = null;

export function getStudioService() {
  if (!singletonService) {
    singletonService = createStudioService();
  }
  return singletonService;
}
