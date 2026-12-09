import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './createApp.js';
import { LocalStudioDb } from './localDb.js';
import { JsonStudioDb } from './jsonFallbackDb.js';
import vercelHandler from './vercelEntry.js';
import { STARTER_TEMPLATES } from '../src/shared/starterTemplates.js';
import { CONTENT_QUEUE_COLUMNS } from '../src/shared/types.js';
import { toContentQueueRow } from '../src/shared/scriptLogic.js';
import type { FetchLike } from './appsScriptBridge.js';

const TEST_SHEET_URL =
  'https://script.google.com/macros/s/AKfycbzVercelIntegrationTest1234567890/exec';

async function withServer(
  app: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('Vercel serverless api/index.ts exports a callable Express request handler', () => {
  assert.equal(typeof vercelHandler, 'function');
});

test('All core /api/* endpoints respond cleanly (zero 404s) and support sheet connect + cold-start hydration', async () => {
  const db = new LocalStudioDb(':memory:');
  const coldStartScript = {
    ...STARTER_TEMPLATES[0],
    content_id: 'SCR-SHEET-COLD-01',
    topic: 'Hydrated From Google Sheets On Vercel Cold Start',
    created_at: '2026-12-08T12:00:00.000Z',
    updated_at: '2026-12-08T12:00:00.000Z',
    created_by: 'Sheet Teammate',
    synced_to_sheet: true,
  };
  const mockedSheetRows: string[][] = [
    toContentQueueRow(coldStartScript, coldStartScript.created_at),
  ];

  const fakeFetch: FetchLike = async (input, init) => {
    const urlStr = String(input);
    const jsonResp = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    if (urlStr.includes('action=ping')) {
      return jsonResp({
        ok: true,
        spreadsheetTitle: 'Vercel Studio Sheet',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/vercel-demo/edit',
        worksheetName: 'CONTENT_QUEUE',
        headers: [...CONTENT_QUEUE_COLUMNS],
        rowCount: mockedSheetRows.length,
      });
    }

    if (urlStr.includes('action=list')) {
      return jsonResp({
        ok: true,
        spreadsheetTitle: 'Vercel Studio Sheet',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/vercel-demo/edit',
        rows: mockedSheetRows,
      });
    }

    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (body.action === 'append' && Array.isArray(body.row)) {
      mockedSheetRows.push(body.row);
      return jsonResp({ ok: true, rowNumber: mockedSheetRows.length + 1 });
    }

    return jsonResp({ ok: true });
  };

  const app = createApp({ db, fetchImpl: fakeFetch, autoHydrateFromSheet: true });

  try {
    await withServer(app, async (baseUrl) => {
      // 1. /api/health
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.equal(healthJson.status, 'ok');

      // 2. /api/settings with X-Sheets-WebApp-Url fallback header
      const settingsRes = await fetch(`${baseUrl}/api/settings`, {
        headers: { 'X-Sheets-WebApp-Url': TEST_SHEET_URL },
      });
      assert.equal(settingsRes.status, 200);
      const settingsJson = await settingsRes.json();
      assert.equal(settingsJson.settings.sheetsWebAppUrl, TEST_SHEET_URL);

      // 3. /api/queue triggers cold-start auto-hydration from Google Sheets
      const queueRes = await fetch(`${baseUrl}/api/queue`);
      assert.equal(queueRes.status, 200);
      const queueJson = await queueRes.json();
      assert.equal(queueJson.rows.length, 1);
      assert.equal(queueJson.rows[0].content_id, 'SCR-SHEET-COLD-01');

      // 4. /api/scripts includes both seeded script and hydrated sheet script
      const scriptsRes = await fetch(`${baseUrl}/api/scripts`);
      assert.equal(scriptsRes.status, 200);
      const scriptsJson = await scriptsRes.json();
      assert.ok(scriptsJson.scripts.length >= 2);

      // 5. POST /api/sheets/connect returns 200 (never 404)
      const connectRes = await fetch(`${baseUrl}/api/sheets/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webAppUrl: TEST_SHEET_URL }),
      });
      assert.equal(connectRes.status, 200);
      const connectJson = await connectRes.json();
      assert.equal(connectJson.connection.spreadsheetTitle, 'Vercel Studio Sheet');

      // 6. POST /api/queue saves to SQLite AND mirrors to Google Sheets
      const newScript = {
        ...STARTER_TEMPLATES[0],
        content_id: 'SCR-VERCEL-POST-01',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        created_by: 'Vercel User',
        synced_to_sheet: false,
      };
      const postQueueRes = await fetch(`${baseUrl}/api/queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ script: newScript }),
      });
      assert.equal(postQueueRes.status, 201);
      const postQueueJson = await postQueueRes.json();
      assert.equal(postQueueJson.sheetSynced, true);
      assert.equal(postQueueJson.row.content_id, 'SCR-VERCEL-POST-01');
      assert.equal(mockedSheetRows.length, 2);
    });
  } finally {
    db.close();
  }
});

test('JsonStudioDb serverless fallback serves /api/settings, /api/scripts, and /api/queue with zero native SQLite dependency', async () => {
  const db = new JsonStudioDb(':memory:');
  const app = createApp({ db, autoHydrateFromSheet: false });

  try {
    await withServer(app, async (baseUrl) => {
      const [settingsRes, scriptsRes, queueRes] = await Promise.all([
        fetch(`${baseUrl}/api/settings`),
        fetch(`${baseUrl}/api/scripts`),
        fetch(`${baseUrl}/api/queue`),
      ]);
      assert.equal(settingsRes.status, 200);
      assert.equal(scriptsRes.status, 200);
      assert.equal(queueRes.status, 200);

      const scriptsJson = await scriptsRes.json();
      assert.equal(scriptsJson.scripts.length, 1);

      const newScript = {
        ...STARTER_TEMPLATES[0],
        content_id: 'SCR-JSON-FALLBACK-01',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        created_by: 'Vercel Tester',
        synced_to_sheet: false,
      };
      const postRes = await fetch(`${baseUrl}/api/queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ script: newScript }),
      });
      assert.equal(postRes.status, 201);

      const afterQueue = await (await fetch(`${baseUrl}/api/queue`)).json();
      assert.equal(afterQueue.rows.length, 1);
      assert.equal(afterQueue.rows[0].content_id, 'SCR-JSON-FALLBACK-01');
    });
  } finally {
    db.close();
  }
});

