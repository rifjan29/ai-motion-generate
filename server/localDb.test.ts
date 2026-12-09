import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalDbError, LocalStudioDb, resolveDatabasePath } from './localDb';
import { STARTER_TEMPLATES } from '../src/shared/starterTemplates';
import type { ScriptRecord } from '../src/shared/types';

function makeTestScript(contentId = 'SCR-TEST-001'): ScriptRecord {
  const base = STARTER_TEMPLATES[0];
  return {
    ...base,
    content_id: contentId,
    created_at: '2026-12-02T10:00:00.000Z',
    updated_at: '2026-12-02T10:00:00.000Z',
    created_by: 'Linux Creator',
    synced_to_sheet: false,
  };
}

test('LocalStudioDb seeds initial script, saves/updates/deletes scripts, and persists settings', () => {
  const db = new LocalStudioDb(':memory:');
  try {
    // Seeds initial 3D camera starter script
    const seeded = db.listScripts();
    assert.equal(seeded.length, 1);
    assert.ok(seeded[0].content_id.startsWith('CAM3D-'));

    // Save custom script
    const custom = makeTestScript('SCR-LOCAL-101');
    const saved = db.saveScript(custom);
    assert.equal(saved.content_id, 'SCR-LOCAL-101');
    assert.equal(db.listScripts().length, 2);

    // Update same script in place
    const updated = db.saveScript({ ...custom, topic: 'Updated Local Topic' });
    assert.equal(updated.topic, 'Updated Local Topic');
    assert.equal(db.listScripts().length, 2);

    // Settings persistence
    const nextSettings = db.updateSettings({
      authorName: 'Budi',
      defaultDuration: 45,
      defaultLanguage: 'Indonesian',
    });
    assert.equal(nextSettings.authorName, 'Budi');
    assert.equal(db.getSettings().defaultDuration, 45);

    // Delete script
    assert.equal(db.deleteScript('SCR-LOCAL-101'), true);
    assert.equal(db.listScripts().length, 1);
  } finally {
    db.close();
  }
});

test('LocalStudioDb enforces full production_queue lifecycle and Linux worker status protection', () => {
  const db = new LocalStudioDb(':memory:');
  try {
    const script = makeTestScript('SCR-Q-001');
    const { row } = db.appendQueueRow(script);
    assert.equal(row.content_id, 'SCR-Q-001');
    assert.equal(row.status, 'PENDING');
    assert.equal(row.editableByWeb, true);
    assert.equal(row.deletableByWeb, true);

    // Duplicate ID rejected
    assert.throws(() => db.appendQueueRow(script), (err: unknown) => {
      assert.ok(err instanceof LocalDbError);
      assert.equal(err.statusCode, 409);
      return true;
    });

    // Editable while PENDING
    const edited = db.updatePendingRow('SCR-Q-001', {
      ...script,
      topic: 'Edited Before Render',
    });
    assert.equal(edited.topic, 'Edited Before Render');

    // Local Linux worker polls next pending job & claims it
    const nextJob = db.getNextPendingJob();
    assert.equal(nextJob?.content_id, 'SCR-Q-001');

    const claimed = db.claimPendingJob('SCR-Q-001');
    assert.equal(claimed.status, 'RENDERING');
    assert.equal(claimed.workerOwned, true);
    assert.equal(claimed.editableByWeb, false);
    assert.equal(claimed.deletableByWeb, false);

    // Web edit/delete must be blocked once claimed by Linux worker
    assert.throws(() => db.updatePendingRow('SCR-Q-001', script), (err: unknown) => {
      assert.ok(err instanceof LocalDbError);
      assert.equal(err.statusCode, 409);
      return true;
    });
    assert.throws(() => db.deleteEligibleRow('SCR-Q-001'), (err: unknown) => {
      assert.ok(err instanceof LocalDbError);
      assert.equal(err.statusCode, 409);
      return true;
    });

    // Linux worker marks job COMPLETED with output file path
    const done = db.updateWorkerJobStatus('SCR-Q-001', {
      status: 'COMPLETED',
      video_path: '/home/user/renders/SCR-Q-001.mp4',
      youtube_url: 'https://youtube.com/shorts/demo123',
    });
    assert.equal(done.status, 'COMPLETED');
    assert.equal(done.video_path, '/home/user/renders/SCR-Q-001.mp4');

    const info = db.getDbInfo();
    assert.equal(info.queueCount, 1);
    assert.equal(info.pendingCount, 0);
    assert.equal(info.completedCount, 1);
  } finally {
    db.close();
  }
});

test('LocalStudioDb persists Google Sheets URL settings and merges spreadsheet rows cleanly', () => {
  const db = new LocalStudioDb(':memory:');
  try {
    const validUrl =
      'https://script.google.com/macros/s/AKfycbzLocalPlusSheets1234567890_abcDEF/exec';
    const updatedSettings = db.updateSettings({
      sheetsWebAppUrl: `${validUrl}?ignored=1`,
      spreadsheetTitle: 'Studio Queue Sheet',
      spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/demo/edit',
    });
    assert.equal(updatedSettings.sheetsWebAppUrl, validUrl);
    assert.equal(db.getSettings().spreadsheetTitle, 'Studio Queue Sheet');

    // Invalid URL rejected
    assert.throws(
      () => db.updateSettings({ sheetsWebAppUrl: 'https://evil.example/exec' }),
      (err: unknown) => err instanceof LocalDbError && err.statusCode === 400
    );

    // Seed local pending job
    const localScript = makeTestScript('SCR-SYNC-001');
    db.appendQueueRow(localScript);

    // Incoming spreadsheet rows: one updates SCR-SYNC-001 to COMPLETED, one is brand new from a teammate
    const merge = db.syncFromSheetRows([
      {
        rowNumber: 2,
        content_id: 'SCR-SYNC-001',
        created_at: localScript.created_at,
        topic: localScript.topic,
        category: localScript.category,
        duration: localScript.duration,
        language: localScript.language,
        hook: localScript.hook,
        narration: localScript.narration,
        storyboard_json: JSON.stringify(localScript.scenes),
        motion_style: localScript.motion_style,
        youtube_title: localScript.youtube_title,
        youtube_description: localScript.youtube_description,
        youtube_tags: localScript.youtube_tags,
        thumbnail_prompt: localScript.thumbnail_prompt,
        status: 'COMPLETED',
        video_path: '/renders/SCR-SYNC-001.mp4',
        youtube_url: 'https://youtube.com/shorts/synced1',
        error_message: '',
        parsedScenes: localScript.scenes,
        workerOwned: true,
        editableByWeb: false,
        deletableByWeb: false,
      },
      {
        rowNumber: 3,
        content_id: 'SCR-FROM-SHEET-002',
        created_at: '2026-12-08T10:00:00.000Z',
        topic: 'Script dari Teman di Spreadsheet',
        category: 'Education',
        duration: 60,
        language: 'Indonesian',
        hook: 'Hook dari spreadsheet',
        narration: 'Narasi lengkap dari spreadsheet untuk dirender di Linux lokal.',
        storyboard_json: JSON.stringify(localScript.scenes),
        motion_style: '3D-inspired',
        youtube_title: 'Judul Teman #Shorts',
        youtube_description: 'Deskripsi teman',
        youtube_tags: ['#Shorts'],
        thumbnail_prompt: '3D thumbnail',
        status: 'PENDING',
        video_path: '',
        youtube_url: '',
        error_message: '',
        parsedScenes: localScript.scenes,
        workerOwned: false,
        editableByWeb: true,
        deletableByWeb: true,
      },
    ]);

    assert.equal(merge.imported, 1);
    assert.equal(merge.updated, 1);

    const rows = db.listQueueRows();
    assert.equal(rows.length, 2);
    const updatedRow = rows.find((r) => r.content_id === 'SCR-SYNC-001');
    assert.equal(updatedRow?.status, 'COMPLETED');
    assert.equal(updatedRow?.youtube_url, 'https://youtube.com/shorts/synced1');
    const importedRow = rows.find((r) => r.content_id === 'SCR-FROM-SHEET-002');
    assert.equal(importedRow?.topic, 'Script dari Teman di Spreadsheet');
  } finally {
    db.close();
  }
});

test('resolveDatabasePath routes SQLite into /tmp on Vercel and getSettings falls back to SHEETS_WEBAPP_URL', () => {
  assert.equal(resolveDatabasePath(':memory:', { VERCEL: '1' }), ':memory:');
  assert.equal(resolveDatabasePath(undefined, { VERCEL: '1' }), '/tmp/content_studio.db');
  assert.equal(
    resolveDatabasePath(undefined, { VERCEL: '1', LOCAL_DB_PATH: './data/custom.db' }),
    '/tmp/custom.db'
  );
  assert.equal(
    resolveDatabasePath(undefined, { VERCEL: '1', LOCAL_DB_PATH: '/tmp/studio_prod.db' }),
    '/tmp/studio_prod.db'
  );

  const prevEnv = process.env.SHEETS_WEBAPP_URL;
  const envUrl = 'https://script.google.com/macros/s/AKfycbzEnvFallbackTest1234567890/exec';
  process.env.SHEETS_WEBAPP_URL = envUrl;
  const db = new LocalStudioDb(':memory:');
  try {
    assert.equal(db.getSettings().sheetsWebAppUrl, envUrl);
    // Explicit disconnect clears it for current session
    db.updateSettings({ sheetsWebAppUrl: '' });
    assert.equal(db.getSettings().sheetsWebAppUrl, '');
  } finally {
    db.close();
    if (prevEnv === undefined) {
      delete process.env.SHEETS_WEBAPP_URL;
    } else {
      process.env.SHEETS_WEBAPP_URL = prevEnv;
    }
  }
});


