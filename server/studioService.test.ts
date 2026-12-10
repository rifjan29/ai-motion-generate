import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioService } from './studioService';
import { LocalStudioDb } from './localDb';
import { JsonStudioDb } from './jsonFallbackDb';
import { STARTER_TEMPLATES } from '../src/shared/starterTemplates';
import { CONTENT_QUEUE_COLUMNS } from '../src/shared/types';
import { toContentQueueRow } from '../src/shared/scriptLogic';
import type { FetchLike } from './appsScriptBridge';

const TEST_SHEET_URL =
  'https://script.google.com/macros/s/AKfycbzNextMonolithTest1234567890/exec';

test('studioService handles cold-start sheet hydration, connect, queue CRUD, and CSV/JSON exports', async () => {
  const db = new LocalStudioDb(':memory:');
  const coldStartScript = {
    ...STARTER_TEMPLATES[0],
    content_id: 'SCR-SHEET-NEXT-01',
    topic: 'Hydrated From Google Sheets On Next.js Monolith',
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
        spreadsheetTitle: 'Next Monolith Sheet',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/next-demo/edit',
        worksheetName: 'CONTENT_QUEUE',
        headers: [...CONTENT_QUEUE_COLUMNS],
        rowCount: mockedSheetRows.length,
      });
    }
    if (urlStr.includes('action=list')) {
      return jsonResp({
        ok: true,
        spreadsheetTitle: 'Next Monolith Sheet',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/next-demo/edit',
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

  const service = createStudioService({ db, fetchImpl: fakeFetch, autoHydrateFromSheet: true });

  try {
    // 1. Settings with cached browser sheet URL fallback
    const { settings } = service.getSettings(TEST_SHEET_URL);
    assert.equal(settings.sheetsWebAppUrl, TEST_SHEET_URL);

    // 2. getQueue triggers cold-start hydration from Google Sheets
    const queue = await service.getQueue();
    assert.equal(queue.rows.length, 1);
    assert.equal(queue.rows[0].content_id, 'SCR-SHEET-NEXT-01');

    // 3. listScripts returns both seeded script and hydrated sheet script
    const scripts = await service.listScripts();
    assert.ok(scripts.scripts.length >= 2);

    // 4. connectSheet verifies and saves spreadsheet title
    const connected = await service.connectSheet(TEST_SHEET_URL);
    assert.equal(connected.connection.spreadsheetTitle, 'Next Monolith Sheet');

    // 5. saveToQueue writes locally AND mirrors to Google Sheets
    const newScript = {
      ...STARTER_TEMPLATES[0],
      content_id: 'SCR-NEXT-POST-01',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: 'Next User',
      synced_to_sheet: false,
    };
    const queued = await service.saveToQueue(newScript);
    assert.equal(queued.sheetSynced, true);
    assert.equal(queued.row.content_id, 'SCR-NEXT-POST-01');
    assert.equal(mockedSheetRows.length, 2);

    // 6. Export CSV & JSON include both rows
    const csv = await service.exportQueueCsv();
    assert.ok(csv.includes('SCR-NEXT-POST-01'));
    const exportedJson = JSON.parse(await service.exportQueueJson());
    assert.equal(exportedJson.length, 2);
  } finally {
    db.close();
  }
});

test('studioService works cleanly on JsonStudioDb (Vercel serverless mode without node:sqlite)', async () => {
  const db = new JsonStudioDb(':memory:');
  const service = createStudioService({ db, autoHydrateFromSheet: false });

  try {
    const scripts = await service.listScripts();
    assert.equal(scripts.scripts.length, 1);

    const newScript = {
      ...STARTER_TEMPLATES[0],
      content_id: 'SCR-VERCEL-JSON-01',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: 'Vercel User',
      synced_to_sheet: false,
    };
    await service.saveToQueue(newScript);

    const nextJob = await service.getNextWorkerJob();
    assert.equal(nextJob.job?.content_id, 'SCR-VERCEL-JSON-01');

    const claimed = service.claimWorkerJob('SCR-VERCEL-JSON-01');
    assert.equal(claimed.job.status, 'RENDERING');
  } finally {
    db.close();
  }
});
