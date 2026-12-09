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

const SHEETS_URL_CACHE_KEY = 'content_script_ai_sheets_url_v1';

export function getCachedSheetsWebAppUrl(): string {
  try {
    return window.localStorage.getItem(SHEETS_URL_CACHE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setCachedSheetsWebAppUrl(url: string): void {
  try {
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

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const cachedSheetUrl = getCachedSheetsWebAppUrl();
  const extraHeaders: Record<string, string> = {};
  if (cachedSheetUrl) {
    extraHeaders['X-Sheets-WebApp-Url'] = cachedSheetUrl;
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
      ...(options?.headers || {}),
    },
  });

  if (res.status === 204) {
    return {} as T;
  }

  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message = data?.details || data?.error || `Request failed (${res.status})`;
    throw new Error(message);
  }

  if (data === null || (!contentType.includes('application/json') && typeof data !== 'object')) {
    throw new Error('Server returned an unexpected non-JSON response. Please retry in a moment.');
  }

  return data as T;
}

export const studioApi = {
  getDbInfo: () => apiJson<{ info: LocalDbInfo }>('/api/db/info'),

  getSettings: () => apiJson<{ settings: AppSettings }>('/api/settings'),

  updateSettings: (patch: Partial<AppSettings>) =>
    apiJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  connectSheet: (webAppUrl: string) =>
    apiJson<{ connection: SheetConnectionInfo; settings: AppSettings }>('/api/sheets/connect', {
      method: 'POST',
      body: JSON.stringify({ webAppUrl }),
    }),

  disconnectSheet: () =>
    apiJson<{ ok: boolean; settings: AppSettings }>('/api/sheets/disconnect', {
      method: 'POST',
    }),

  syncSheets: (webAppUrl?: string) =>
    apiJson<{
      summary: SheetSyncSummary;
      rows: QueueRow[];
      scripts: ScriptRecord[];
      info: LocalDbInfo;
      settings: AppSettings;
    }>('/api/sheets/sync', {
      method: 'POST',
      body: JSON.stringify(webAppUrl ? { webAppUrl } : {}),
    }),

  listScripts: () =>
    apiJson<{ scripts: ScriptRecord[]; fetchedAt: string }>('/api/scripts'),

  saveScript: (script: ScriptRecord) =>
    apiJson<{ script: ScriptRecord; info: LocalDbInfo }>('/api/scripts', {
      method: 'POST',
      body: JSON.stringify({ script }),
    }),

  deleteScript: (contentId: string) =>
    apiJson<{ ok: boolean; deletedContentId: string; info: LocalDbInfo }>(
      `/api/scripts/${encodeURIComponent(contentId)}`,
      { method: 'DELETE' }
    ),

  generateScript: (payload: {
    title: string;
    description?: string;
    createdBy?: string;
  }) =>
    apiJson<{ script: ScriptRecord; info: LocalDbInfo }>('/api/ai/generate-script', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  regenerateScene: (payload: {
    topic: string;
    language: string;
    motionStyle: MotionStyle;
    scene: StoryboardScene;
    instruction?: string;
  }) =>
    apiJson<{ scene: StoryboardScene }>('/api/ai/regenerate-scene', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getQueue: () =>
    apiJson<{
      rows: QueueRow[];
      info: LocalDbInfo;
      fetchedAt: string;
    }>('/api/queue'),

  saveToQueue: (script: ScriptRecord) =>
    apiJson<{
      ok: boolean;
      row: QueueRow;
      syncedAt: string;
      sheetSynced?: boolean;
      sheetWarning?: string;
      info: LocalDbInfo;
    }>('/api/queue', {
      method: 'POST',
      body: JSON.stringify({ script }),
    }),

  updateQueueRow: (contentId: string, script: ScriptRecord) =>
    apiJson<{
      ok: boolean;
      row: QueueRow;
      sheetSynced?: boolean;
      sheetWarning?: string;
      info: LocalDbInfo;
    }>(`/api/queue/${encodeURIComponent(contentId)}`, {
      method: 'PUT',
      body: JSON.stringify({ script }),
    }),

  deleteQueueRow: (contentId: string) =>
    apiJson<{
      ok: boolean;
      deletedContentId: string;
      sheetSynced?: boolean;
      sheetWarning?: string;
      info: LocalDbInfo;
    }>(`/api/queue/${encodeURIComponent(contentId)}`, {
      method: 'DELETE',
    }),
};
