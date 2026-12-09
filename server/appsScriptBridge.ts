import {
  CONTENT_QUEUE_COLUMNS,
  CONTENT_QUEUE_WORKSHEET,
  type QueueRow,
  type ScriptRecord,
  type SheetConnectionInfo,
} from '../src/shared/types.js';
import {
  isAllowedAppsScriptRedirectUrl,
  isValidAppsScriptWebAppUrl,
  normalizeAppsScriptWebAppUrl,
  parseContentQueueRow,
  toContentQueueEditableSlice,
  toContentQueueRow,
  validateScriptForQueue,
} from '../src/shared/scriptLogic.js';

export type FetchLike = typeof fetch;

export class AppsScriptBridgeError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'AppsScriptBridgeError';
    this.statusCode = statusCode;
  }
}

function assertValidWebAppUrl(rawUrl: string): string {
  const normalized = normalizeAppsScriptWebAppUrl(rawUrl);
  if (!normalized || !isValidAppsScriptWebAppUrl(normalized)) {
    throw new AppsScriptBridgeError(
      'Invalid Google Apps Script Web App URL. It must start with https://script.google.com/macros/s/ and end with /exec.',
      400
    );
  }
  return normalized;
}

/**
 * Safely follows Google Apps Script 302 redirects (script.google.com -> script.googleusercontent.com)
 * while enforcing an explicit HTTPS host allowlist to prevent SSRF.
 */
async function safeAppsScriptFetch(
  initialUrl: string,
  init: RequestInit,
  fetchImpl: FetchLike
): Promise<Response> {
  let currentUrl = initialUrl;
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let hop = 0; hop < 4; hop += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15_000);
    let res: Response;
    try {
      res = await fetchImpl(currentUrl, {
        ...currentInit,
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err?.name === 'AbortError') {
        throw new AppsScriptBridgeError('Google Apps Script request timed out after 15 seconds.', 504);
      }
      throw new AppsScriptBridgeError(
        `Network error contacting Google Apps Script: ${err?.message || 'unknown error'}`,
        502
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') || '';
      if (!location || !isAllowedAppsScriptRedirectUrl(location)) {
        throw new AppsScriptBridgeError(
          'Google Apps Script redirected to an untrusted or sign-in URL. Make sure the Web App is deployed with "Who has access: Anyone".',
          403
        );
      }
      currentUrl = location;
      // Google Apps Script 302 after POST returns JSON via GET at script.googleusercontent.com
      currentInit = { method: 'GET', redirect: 'manual' };
      continue;
    }

    return res;
  }

  throw new AppsScriptBridgeError('Too many redirects from Google Apps Script.', 502);
}

async function parseAppsScriptJson(res: Response): Promise<any> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (
    res.status === 401 ||
    res.status === 403 ||
    trimmed.startsWith('<!DOCTYPE html') ||
    trimmed.startsWith('<html')
  ) {
    throw new AppsScriptBridgeError(
      'Google Apps Script returned a Sign-In or Permission HTML page instead of JSON. In Apps Script -> Deploy -> Manage deployments -> set "Who has access" to "Anyone" and deploy a New Version.',
      403
    );
  }

  if (!res.ok) {
    throw new AppsScriptBridgeError(
      `Google Apps Script returned HTTP ${res.status}. Please check your deployment URL.`,
      502
    );
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    throw new AppsScriptBridgeError(
      'Google Apps Script did not return valid JSON. Verify you pasted the exact Code.gs script and deployed as Web App.',
      502
    );
  }
}

export async function pingAppsScript(
  rawWebAppUrl: string,
  fetchImpl: FetchLike = fetch
): Promise<SheetConnectionInfo> {
  const webAppUrl = assertValidWebAppUrl(rawWebAppUrl);
  const res = await safeAppsScriptFetch(`${webAppUrl}?action=ping`, { method: 'GET' }, fetchImpl);
  const data = await parseAppsScriptJson(res);

  if (!data?.ok) {
    throw new AppsScriptBridgeError(
      data?.error || 'Google Apps Script ping failed.',
      502
    );
  }

  const headers: string[] = Array.isArray(data.headers)
    ? data.headers.map((h: unknown) => String(h || '').trim())
    : [];
  const headerValid = CONTENT_QUEUE_COLUMNS.every(
    (col, idx) => (headers[idx] || '').toLowerCase() === col
  );

  return {
    webAppUrl,
    spreadsheetTitle: String(data.spreadsheetTitle || 'Connected Google Sheet'),
    spreadsheetUrl: String(data.spreadsheetUrl || ''),
    worksheetName: String(data.worksheetName || CONTENT_QUEUE_WORKSHEET),
    headerValid,
    rowCount: Number(data.rowCount) || 0,
    verifiedAt: new Date().toISOString(),
  };
}

export async function listSheetQueueRows(
  rawWebAppUrl: string,
  fetchImpl: FetchLike = fetch
): Promise<{
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  rows: QueueRow[];
  fetchedAt: string;
}> {
  const webAppUrl = assertValidWebAppUrl(rawWebAppUrl);
  const res = await safeAppsScriptFetch(`${webAppUrl}?action=list`, { method: 'GET' }, fetchImpl);
  const data = await parseAppsScriptJson(res);

  if (!data?.ok) {
    throw new AppsScriptBridgeError(
      data?.error || 'Failed to read rows from Google Sheets CONTENT_QUEUE.',
      502
    );
  }

  const rawRows: unknown[][] = Array.isArray(data.rows) ? data.rows : [];
  const parsedRows = rawRows
    .map((raw, idx) => parseContentQueueRow(raw, idx + 2))
    .filter((r) => Boolean(r.content_id));

  return {
    spreadsheetTitle: String(data.spreadsheetTitle || 'Connected Google Sheet'),
    spreadsheetUrl: String(data.spreadsheetUrl || ''),
    rows: parsedRows,
    fetchedAt: new Date().toISOString(),
  };
}

export async function appendSheetQueueRow(
  rawWebAppUrl: string,
  script: ScriptRecord,
  fetchImpl: FetchLike = fetch
): Promise<{ row: QueueRow; syncedAt: string }> {
  const webAppUrl = assertValidWebAppUrl(rawWebAppUrl);
  const validation = validateScriptForQueue(script);
  if (!validation.valid) {
    throw new AppsScriptBridgeError(validation.errors.join(' '), 400);
  }

  const now = new Date().toISOString();
  const rowArray = toContentQueueRow(script, script.created_at || now);

  const res = await safeAppsScriptFetch(
    webAppUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'append', row: rowArray }),
    },
    fetchImpl
  );
  const data = await parseAppsScriptJson(res);

  if (!data?.ok) {
    const status = data?.code === 'DUPLICATE_ID' ? 409 : 502;
    throw new AppsScriptBridgeError(
      data?.error || 'Failed to append row to Google Sheets CONTENT_QUEUE.',
      status
    );
  }

  const rowNumber = Number(data.rowNumber) || 2;
  const savedRow = parseContentQueueRow(Array.isArray(data.row) ? data.row : rowArray, rowNumber);
  return { row: savedRow, syncedAt: now };
}

export async function updateSheetPendingRow(
  rawWebAppUrl: string,
  contentId: string,
  script: ScriptRecord,
  fetchImpl: FetchLike = fetch
): Promise<QueueRow> {
  const webAppUrl = assertValidWebAppUrl(rawWebAppUrl);
  const editableSlice = toContentQueueEditableSlice(script);

  const res = await safeAppsScriptFetch(
    webAppUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update',
        contentId: contentId.trim(),
        editableSlice,
      }),
    },
    fetchImpl
  );
  const data = await parseAppsScriptJson(res);

  if (!data?.ok) {
    const status =
      data?.code === 'NOT_FOUND' ? 404 : data?.code === 'WORKER_OWNED' ? 409 : 502;
    throw new AppsScriptBridgeError(
      data?.error || 'Failed to update PENDING row in Google Sheets.',
      status
    );
  }

  return parseContentQueueRow(
    Array.isArray(data.row) ? data.row : toContentQueueRow(script),
    Number(data.rowNumber) || 2
  );
}

export async function deleteSheetEligibleRow(
  rawWebAppUrl: string,
  contentId: string,
  fetchImpl: FetchLike = fetch
): Promise<{ deletedContentId: string }> {
  const webAppUrl = assertValidWebAppUrl(rawWebAppUrl);
  const res = await safeAppsScriptFetch(
    webAppUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete',
        contentId: contentId.trim(),
      }),
    },
    fetchImpl
  );
  const data = await parseAppsScriptJson(res);

  if (!data?.ok) {
    const status =
      data?.code === 'NOT_FOUND' ? 404 : data?.code === 'WORKER_OWNED' ? 409 : 502;
    throw new AppsScriptBridgeError(
      data?.error || 'Failed to delete row from Google Sheets.',
      status
    );
  }

  return { deletedContentId: String(data.deletedContentId || contentId.trim()) };
}
