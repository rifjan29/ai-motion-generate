import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendSheetQueueRow,
  AppsScriptBridgeError,
  listSheetQueueRows,
  pingAppsScript,
  type FetchLike,
} from './appsScriptBridge';
import { CONTENT_QUEUE_COLUMNS, type ScriptRecord } from '../src/shared/types';

const VALID_URL =
  'https://script.google.com/macros/s/AKfycbzHybridSyncDemo1234567890_abcDEF/exec';

function makeScript(): ScriptRecord {
  return {
    content_id: 'HYB-261208-AA111',
    topic: 'Pengenalan Kamera 3D Hybrid',
    category: 'Education',
    duration: 60,
    language: 'Indonesian',
    hook: 'Yuk bedah kamera digital dalam 3D!',
    narration: 'Yuk bedah cara kerja lensa, aperture, shutter speed, dan sensor CMOS dalam 3D.',
    scenes: [
      {
        scene_id: 1,
        start_time: 0,
        end_time: 60,
        narration: 'Penjelasan lengkap kamera 3D.',
        main_text: 'KAMERA 3D',
        supporting_text: 'Lensa & Sensor',
        visual_description: '3D camera exploded view',
        animation_style: '3D-inspired',
        transition: 'Zoom In',
        background: 'Studio slate',
        sound_effect: 'Shutter click',
      },
    ],
    youtube_title: 'Cara Kerja Kamera 3D #Shorts',
    youtube_description: 'Penjelasan singkat kamera 3D.',
    youtube_tags: ['#Kamera', '#3D'],
    thumbnail_prompt: '3D mirrorless camera cutaway',
    motion_style: '3D-inspired',
    target_audience: 'Pemula fotografi Indonesia',
    tone: 'Edukatif',
    created_at: '2026-12-08T10:00:00.000Z',
    updated_at: '2026-12-08T10:00:00.000Z',
    created_by: 'Studio',
    synced_to_sheet: false,
  };
}

test('pingAppsScript follows allowed script.googleusercontent.com redirect and verifies headers', async () => {
  let calls = 0;
  const mockFetch: FetchLike = async (input) => {
    calls += 1;
    const url = String(input);
    if (calls === 1) {
      assert.ok(url.startsWith(VALID_URL));
      return new Response(null, {
        status: 302,
        headers: {
          location: 'https://script.googleusercontent.com/macros/echo?user_content_key=ok',
        },
      });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        spreadsheetTitle: 'Shorts Queue 2026',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/demo/edit',
        worksheetName: 'CONTENT_QUEUE',
        headers: [...CONTENT_QUEUE_COLUMNS],
        rowCount: 3,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const conn = await pingAppsScript(VALID_URL, mockFetch);
  assert.equal(conn.spreadsheetTitle, 'Shorts Queue 2026');
  assert.equal(conn.headerValid, true);
  assert.equal(conn.rowCount, 3);
});

test('appsScriptBridge rejects invalid URLs and HTML sign-in pages with clear errors', async () => {
  await assert.rejects(
    () => pingAppsScript('http://127.0.0.1:3000/exec'),
    (err: unknown) => err instanceof AppsScriptBridgeError && err.statusCode === 400
  );

  const htmlFetch: FetchLike = async () =>
    new Response('<!DOCTYPE html><html><body>Sign in</body></html>', { status: 200 });
  await assert.rejects(
    () => listSheetQueueRows(VALID_URL, htmlFetch),
    (err: unknown) =>
      err instanceof AppsScriptBridgeError &&
      err.statusCode === 403 &&
      err.message.includes('Who has access')
  );
});

test('appendSheetQueueRow posts 18-column row and parses response', async () => {
  const mockFetch: FetchLike = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    assert.equal(body.action, 'append');
    assert.equal(body.row.length, 18);
    assert.equal(body.row[14], 'PENDING');
    return new Response(
      JSON.stringify({ ok: true, rowNumber: 4, row: body.row }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const res = await appendSheetQueueRow(VALID_URL, makeScript(), mockFetch);
  assert.equal(res.row.rowNumber, 4);
  assert.equal(res.row.content_id, 'HYB-261208-AA111');
  assert.equal(res.row.status, 'PENDING');
});
