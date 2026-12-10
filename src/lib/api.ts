import type {
  AppSettings,
  MotionStyle,
  ScriptRecord,
  StoryboardScene,
} from '../shared/types';
import {
  connectSheetAction,
  deleteQueueRowAction,
  deleteScriptAction,
  disconnectSheetAction,
  generateScriptAction,
  getDbInfoAction,
  getQueueAction,
  getSettingsAction,
  listScriptsAction,
  regenerateSceneAction,
  saveScriptAction,
  saveToQueueAction,
  syncSheetsAction,
  updateQueueRowAction,
  updateSettingsAction,
  type ActionResult,
} from '../app/actions';

const SHEETS_URL_CACHE_KEY = 'content_script_ai_sheets_url_v1';

export function getCachedSheetsWebAppUrl(): string {
  try {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(SHEETS_URL_CACHE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setCachedSheetsWebAppUrl(url: string): void {
  try {
    if (typeof window === 'undefined') return;
    const clean = url.trim();
    if (clean) {
      window.localStorage.setItem(SHEETS_URL_CACHE_KEY, clean);
    } else {
      window.localStorage.removeItem(SHEETS_URL_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

async function unwrapAction<T>(promise: Promise<ActionResult<T>>): Promise<T> {
  const result = await promise;
  if ('error' in result) {
    throw new Error(result.error || 'Server action failed.');
  }
  return result.data;
}

export const studioApi = {
  getDbInfo: () => unwrapAction(getDbInfoAction()),

  getSettings: () => unwrapAction(getSettingsAction(getCachedSheetsWebAppUrl())),

  updateSettings: (patch: Partial<AppSettings>) => unwrapAction(updateSettingsAction(patch)),

  connectSheet: (webAppUrl: string) => unwrapAction(connectSheetAction(webAppUrl)),

  disconnectSheet: () => unwrapAction(disconnectSheetAction()),

  syncSheets: (webAppUrl?: string) =>
    unwrapAction(syncSheetsAction(webAppUrl || getCachedSheetsWebAppUrl())),

  listScripts: () => unwrapAction(listScriptsAction(getCachedSheetsWebAppUrl())),

  saveScript: (script: ScriptRecord) => unwrapAction(saveScriptAction(script)),

  deleteScript: (contentId: string) => unwrapAction(deleteScriptAction(contentId)),

  generateScript: (payload: {
    title: string;
    description?: string;
    createdBy?: string;
  }) => unwrapAction(generateScriptAction(payload)),

  regenerateScene: (payload: {
    topic: string;
    language: string;
    motionStyle: MotionStyle;
    scene: StoryboardScene;
    instruction?: string;
  }) => unwrapAction(regenerateSceneAction(payload)),

  getQueue: () => unwrapAction(getQueueAction(getCachedSheetsWebAppUrl())),

  saveToQueue: (script: ScriptRecord) =>
    unwrapAction(saveToQueueAction(script, getCachedSheetsWebAppUrl())),

  updateQueueRow: (contentId: string, script: ScriptRecord) =>
    unwrapAction(updateQueueRowAction(contentId, script, getCachedSheetsWebAppUrl())),

  deleteQueueRow: (contentId: string) =>
    unwrapAction(deleteQueueRowAction(contentId, getCachedSheetsWebAppUrl())),
};
