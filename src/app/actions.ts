'use server';

import type {
  AppSettings,
  LocalDbInfo,
  MotionStyle,
  QueueRow,
  ScriptRecord,
  SheetConnectionInfo,
  SheetSyncSummary,
  StoryboardScene,
} from '../shared/types';
import { getErrorStatusAndMessage, getStudioService } from '../../server/studioService';

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAction<T>(fn: () => Promise<T> | T, fallback: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    const { message } = getErrorStatusAndMessage(err, fallback);
    return { ok: false, error: message };
  }
}

export async function getDbInfoAction(): Promise<ActionResult<{ info: LocalDbInfo }>> {
  return runAction(() => getStudioService().getDbInfo(), 'Failed to read database info.');
}

export async function getSettingsAction(
  cachedSheetUrl?: string
): Promise<ActionResult<{ settings: AppSettings }>> {
  return runAction(
    () => getStudioService().getSettings(cachedSheetUrl),
    'Failed to load studio settings.'
  );
}

export async function updateSettingsAction(
  patch: Partial<AppSettings>
): Promise<ActionResult<{ settings: AppSettings }>> {
  return runAction(
    () => getStudioService().updateSettings(patch),
    'Failed to update studio settings.'
  );
}

export async function connectSheetAction(
  webAppUrl: string
): Promise<ActionResult<{ connection: SheetConnectionInfo; settings: AppSettings }>> {
  return runAction(
    () => getStudioService().connectSheet(webAppUrl),
    'Failed to verify Google Sheets Web App connection.'
  );
}

export async function disconnectSheetAction(): Promise<
  ActionResult<{ ok: boolean; settings: AppSettings }>
> {
  return runAction(
    () => getStudioService().disconnectSheet(),
    'Failed to disconnect spreadsheet.'
  );
}

export async function syncSheetsAction(webAppUrl?: string): Promise<
  ActionResult<{
    summary: SheetSyncSummary;
    rows: QueueRow[];
    scripts: ScriptRecord[];
    info: LocalDbInfo;
    settings: AppSettings;
  }>
> {
  return runAction(
    () => getStudioService().syncSheets(webAppUrl),
    'Failed to synchronize with Google Sheets.'
  );
}

export async function listScriptsAction(
  cachedSheetUrl?: string
): Promise<ActionResult<{ scripts: ScriptRecord[]; fetchedAt: string }>> {
  return runAction(
    () => getStudioService().listScripts(cachedSheetUrl),
    'Failed to load scripts.'
  );
}

export async function saveScriptAction(
  script: ScriptRecord
): Promise<ActionResult<{ script: ScriptRecord; info: LocalDbInfo }>> {
  return runAction(() => getStudioService().saveScript(script), 'Failed to save script.');
}

export async function deleteScriptAction(
  contentId: string
): Promise<ActionResult<{ ok: boolean; deletedContentId: string; info: LocalDbInfo }>> {
  return runAction(
    () => getStudioService().deleteScript(contentId),
    'Failed to delete saved script.'
  );
}

export async function generateScriptAction(payload: {
  title: string;
  description?: string;
  createdBy?: string;
}): Promise<ActionResult<{ script: ScriptRecord; info: LocalDbInfo }>> {
  return runAction(
    () => getStudioService().generateScript(payload),
    'Gemini script generation failed.'
  );
}

export async function regenerateSceneAction(payload: {
  topic: string;
  language: string;
  motionStyle: MotionStyle;
  scene: StoryboardScene;
  instruction?: string;
}): Promise<ActionResult<{ scene: StoryboardScene }>> {
  return runAction(
    () => getStudioService().regenerateScene(payload),
    'Failed to regenerate scene.'
  );
}

export async function getQueueAction(cachedSheetUrl?: string): Promise<
  ActionResult<{
    rows: QueueRow[];
    info: LocalDbInfo;
    fetchedAt: string;
  }>
> {
  return runAction(
    () => getStudioService().getQueue(cachedSheetUrl),
    'Failed to load production queue.'
  );
}

export async function saveToQueueAction(
  script: ScriptRecord,
  cachedSheetUrl?: string
): Promise<
  ActionResult<{
    ok: boolean;
    row: QueueRow;
    syncedAt: string;
    sheetSynced: boolean;
    sheetWarning?: string;
    info: LocalDbInfo;
  }>
> {
  return runAction(
    () => getStudioService().saveToQueue(script, cachedSheetUrl),
    'Failed to save script to production queue.'
  );
}

export async function updateQueueRowAction(
  contentId: string,
  script: ScriptRecord,
  cachedSheetUrl?: string
): Promise<
  ActionResult<{
    ok: boolean;
    row: QueueRow;
    sheetSynced: boolean;
    sheetWarning?: string;
    info: LocalDbInfo;
  }>
> {
  return runAction(
    () => getStudioService().updateQueueRow(contentId, script, cachedSheetUrl),
    'Failed to update PENDING row.'
  );
}

export async function deleteQueueRowAction(
  contentId: string,
  cachedSheetUrl?: string
): Promise<
  ActionResult<{
    ok: boolean;
    deletedContentId: string;
    sheetSynced: boolean;
    sheetWarning?: string;
    info: LocalDbInfo;
  }>
> {
  return runAction(
    () => getStudioService().deleteQueueRow(contentId, cachedSheetUrl),
    'Failed to delete row from production queue.'
  );
}
