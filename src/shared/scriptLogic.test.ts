import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStoryboardDuration,
  canWebDeleteRow,
  canWebEditRow,
  hasDuplicateContentId,
  isAllowedAppsScriptRedirectUrl,
  isSafeContentId,
  isSafeExternalHttpUrl,
  isValidAppsScriptWebAppUrl,
  isWorkerOwnedStatus,
  normalizeAppsScriptWebAppUrl,
  parseContentQueueRow,
  queueRowToScriptRecord,
  rebalanceSceneTimings,
  toContentQueueEditableSlice,
  toContentQueueRow,
  validateScriptForQueue,
} from './scriptLogic';
import { CONTENT_QUEUE_COLUMNS, type ScriptRecord, type StoryboardScene } from './types';

function makeScenes(count: number, span = 10): StoryboardScene[] {
  return Array.from({ length: count }, (_, idx) => ({
    scene_id: idx + 1,
    start_time: idx * span,
    end_time: (idx + 1) * span,
    narration: `Narasi adegan ${idx + 1}`,
    main_text: `Teks Utama ${idx + 1}`,
    supporting_text: `Subteks ${idx + 1}`,
    visual_description: `Visual adegan ${idx + 1}`,
    animation_style: 'Mixed Motion Graphics',
    transition: 'Cut',
    background: 'Dark slate gradient',
    sound_effect: 'Soft whoosh',
  }));
}

function makeScript(overrides: Partial<ScriptRecord> = {}): ScriptRecord {
  return {
    content_id: 'SCR-261201-ABCDE',
    topic: 'Cara Kerja AI Agent di Tahun 2026',
    category: 'AI Technology',
    duration: 60,
    language: 'Indonesian',
    hook: 'Tahukah kamu AI sekarang bisa menyelesaikan tugas harian otomatis?',
    narration: 'Tahukah kamu AI sekarang bisa menyelesaikan tugas harian otomatis dari riset sampai jadwal.',
    scenes: makeScenes(6, 10),
    youtube_title: 'Cara Kerja AI Agent 2026 #Shorts',
    youtube_description: 'Penjelasan singkat cara kerja AI Agent modern dalam 60 detik.',
    youtube_tags: ['#AI', '#Teknologi', '#Shorts'],
    thumbnail_prompt: 'Minimalist dark emerald tech dashboard with glowing AI node graph',
    motion_style: 'Mixed Motion Graphics',
    target_audience: 'Kreator digital & profesional muda Indonesia',
    tone: 'Informatif dan modern',
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    created_by: 'Team Member',
    synced_to_sheet: false,
    ...overrides,
  };
}

test('rebalanceSceneTimings forces combined scene durations to equal exact target duration', () => {
  const uneven = makeScenes(5, 7);
  const balanced = rebalanceSceneTimings(uneven, 60);
  assert.equal(balanced.length, 5);
  assert.equal(balanced[0].start_time, 0);
  assert.equal(balanced[balanced.length - 1].end_time, 60);
  assert.equal(calculateStoryboardDuration(balanced), 60);
  for (let i = 1; i < balanced.length; i += 1) {
    assert.equal(balanced[i].start_time, balanced[i - 1].end_time);
    assert.equal(balanced[i].scene_id, i + 1);
  }
});

test('validateScriptForQueue accepts valid 60s script and rejects duration mismatches', () => {
  const valid = validateScriptForQueue(makeScript());
  assert.equal(valid.valid, true);
  assert.equal(valid.totalDuration, 60);

  const mismatched = validateScriptForQueue(makeScript({ scenes: makeScenes(4, 10), duration: 60 }));
  assert.equal(mismatched.valid, false);
  assert.ok(mismatched.errors.some((e) => e.includes('Combined scene duration (40s)')));
});

test('isValidAppsScriptWebAppUrl strictly allows only Google Apps Script /exec HTTPS URLs', () => {
  const validUrl =
    'https://script.google.com/macros/s/AKfycbzDemoBridge1234567890_abcDEF/exec';
  assert.equal(isValidAppsScriptWebAppUrl(validUrl), true);
  assert.equal(
    normalizeAppsScriptWebAppUrl(`${validUrl}?foo=bar#hash`),
    validUrl
  );

  // Block SSRF targets, non-HTTPS, wrong paths, credentials, and arbitrary hosts
  for (const bad of [
    'http://script.google.com/macros/s/AKfycbzDemoBridge1234567890/exec',
    'https://script.google.com/macros/s/AKfycbzDemoBridge1234567890/dev',
    'https://evil.com/macros/s/AKfycbzDemoBridge1234567890/exec',
    'https://script.google.com.evil.com/macros/s/AKfycbzDemoBridge1234567890/exec',
    'http://127.0.0.1:3000/macros/s/AKfycbzDemoBridge1234567890/exec',
    'http://169.254.169.254/latest/meta-data/',
    'https://user:pass@script.google.com/macros/s/AKfycbzDemoBridge1234567890/exec',
    'https://script.google.com:8443/macros/s/AKfycbzDemoBridge1234567890/exec',
    'not-a-url',
  ]) {
    assert.equal(isValidAppsScriptWebAppUrl(bad), false, `Expected invalid URL: ${bad}`);
  }
});

test('isAllowedAppsScriptRedirectUrl and isSafeExternalHttpUrl block untrusted hosts and javascript: URIs', () => {
  assert.equal(
    isAllowedAppsScriptRedirectUrl('https://script.googleusercontent.com/macros/echo?user_content_key=abc'),
    true
  );
  assert.equal(
    isAllowedAppsScriptRedirectUrl('https://evil.example/macros/echo'),
    false
  );
  assert.equal(
    isAllowedAppsScriptRedirectUrl('http://script.googleusercontent.com/macros/echo'),
    false
  );
  assert.equal(isSafeExternalHttpUrl('https://docs.google.com/spreadsheets/d/abc/edit'), true);
  assert.equal(isSafeExternalHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeContentId('SCR-261201-ABCDE'), true);
  assert.equal(isSafeContentId('../etc/passwd'), false);
});

test('toContentQueueRow, parseContentQueueRow, and queueRowToScriptRecord round-trip all 18 columns', () => {
  const script = makeScript();
  const row = toContentQueueRow(script);
  assert.equal(row.length, CONTENT_QUEUE_COLUMNS.length);
  assert.equal(row.length, 18);
  assert.equal(row[0], script.content_id);
  assert.equal(row[14], 'PENDING');
  assert.equal(row[15], '');
  assert.equal(row[16], '');
  assert.equal(row[17], '');

  const parsed = parseContentQueueRow(row, 2);
  assert.equal(parsed.rowNumber, 2);
  assert.equal(parsed.content_id, script.content_id);
  assert.equal(parsed.topic, script.topic);
  assert.equal(parsed.duration, 60);
  assert.equal(parsed.status, 'PENDING');
  assert.equal(parsed.parsedScenes.length, 6);
  assert.deepEqual(parsed.youtube_tags, ['#AI', '#Teknologi', '#Shorts']);
  assert.equal(parsed.editableByWeb, true);
  assert.equal(parsed.deletableByWeb, true);
  assert.equal(parsed.workerOwned, false);

  const backToScript = queueRowToScriptRecord(parsed);
  assert.equal(backToScript.content_id, script.content_id);
  assert.equal(backToScript.source, 'queue');
  assert.equal(backToScript.synced_to_sheet, true);
  assert.equal(backToScript.scenes.length, 6);
});

test('toContentQueueEditableSlice only spans columns C..N and excludes status/worker columns', () => {
  const slice = toContentQueueEditableSlice(makeScript());
  assert.equal(slice.length, 12);
  assert.equal(slice[0], 'Cara Kerja AI Agent di Tahun 2026');
  assert.equal(slice[11], 'Minimalist dark emerald tech dashboard with glowing AI node graph');
});

test('worker-owned status protection prevents overwriting Linux worker statuses', () => {
  assert.equal(isWorkerOwnedStatus('PENDING'), false);
  assert.equal(canWebEditRow('PENDING'), true);
  assert.equal(canWebDeleteRow('PENDING'), true);

  for (const workerStatus of ['CLAIMED', 'RENDERING', 'UPLOADING', 'COMPLETED', 'UPLOADED', 'PUBLISHED']) {
    assert.equal(isWorkerOwnedStatus(workerStatus), true);
    assert.equal(canWebEditRow(workerStatus), false);
    assert.equal(canWebDeleteRow(workerStatus), false);
  }

  assert.equal(canWebEditRow('FAILED'), false);
  assert.equal(canWebDeleteRow('FAILED'), true);
});

test('hasDuplicateContentId detects case-insensitive duplicate IDs', () => {
  assert.equal(hasDuplicateContentId(['SCR-261201-ABCDE', 'SCR-261201-XYZ12'], 'scr-261201-abcde'), true);
  assert.equal(hasDuplicateContentId(['SCR-261201-ABCDE'], 'SCR-261201-NEW99'), false);
});
