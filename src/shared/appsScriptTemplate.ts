/**
 * Ready-to-paste Google Apps Script (Code.gs) template for the shared Google Spreadsheet.
 * Zero Google Cloud project, zero OAuth, zero login required.
 * Deploy as Web App -> Execute as: Me -> Who has access: Anyone.
 */
export const APPS_SCRIPT_CODE_TEMPLATE = `const SHEET_NAME = 'CONTENT_QUEUE';
const HEADERS = [
  'content_id',
  'created_at',
  'topic',
  'category',
  'duration',
  'language',
  'hook',
  'narration',
  'storyboard_json',
  'motion_style',
  'youtube_title',
  'youtube_description',
  'youtube_tags',
  'thumbnail_prompt',
  'status',
  'video_path',
  'youtube_url',
  'error_message',
];

function jsonOut(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateQueueSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  const firstRow = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  const isEmpty = firstRow.every(function (cell) {
    return String(cell || '').trim() === '';
  });
  if (isEmpty) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
  }
  return { ss: ss, sheet: sheet };
}

function findRowByContentId(sheet, contentId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const target = String(contentId || '').trim().toLowerCase();
  const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i += 1) {
    const id = String(rows[i][0] || '').trim().toLowerCase();
    if (id === target) {
      return {
        rowNumber: i + 2,
        values: rows[i],
        status: String(rows[i][14] || 'PENDING').trim().toUpperCase(),
      };
    }
  }
  return null;
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'ping';
    const ctx = getOrCreateQueueSheet();
    const lastRow = ctx.sheet.getLastRow();
    const headers = ctx.sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0].map(String);

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        spreadsheetTitle: ctx.ss.getName(),
        spreadsheetUrl: ctx.ss.getUrl(),
        worksheetName: SHEET_NAME,
        headers: headers,
        rowCount: Math.max(0, lastRow - 1),
      });
    }

    if (action === 'list') {
      const rows = lastRow >= 2
        ? ctx.sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues()
        : [];
      return jsonOut({
        ok: true,
        spreadsheetTitle: ctx.ss.getName(),
        spreadsheetUrl: ctx.ss.getUrl(),
        worksheetName: SHEET_NAME,
        rows: rows,
      });
    }

    return jsonOut({ ok: false, error: 'Unsupported GET action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    const action = String(body.action || '');
    const ctx = getOrCreateQueueSheet();

    if (action === 'append') {
      const row = body.row;
      if (!Array.isArray(row) || row.length !== HEADERS.length) {
        return jsonOut({ ok: false, error: 'Row must contain exactly 18 columns.' });
      }
      const contentId = String(row[0] || '').trim();
      if (!contentId) {
        return jsonOut({ ok: false, error: 'content_id is required.' });
      }
      if (findRowByContentId(ctx.sheet, contentId)) {
        return jsonOut({ ok: false, code: 'DUPLICATE_ID', error: 'Duplicate content_id: ' + contentId });
      }
      row[14] = 'PENDING';
      row[15] = '';
      row[16] = '';
      row[17] = '';
      ctx.sheet.appendRow(row);
      const newRowNum = ctx.sheet.getLastRow();
      return jsonOut({ ok: true, rowNumber: newRowNum, row: row });
    }

    if (action === 'update') {
      const contentId = String(body.contentId || '').trim();
      const slice = body.editableSlice;
      if (!contentId || !Array.isArray(slice) || slice.length !== 12) {
        return jsonOut({ ok: false, error: 'Valid contentId and 12 editable columns (C..N) are required.' });
      }
      const found = findRowByContentId(ctx.sheet, contentId);
      if (!found) {
        return jsonOut({ ok: false, code: 'NOT_FOUND', error: 'Row not found: ' + contentId });
      }
      if (found.status !== 'PENDING') {
        return jsonOut({
          ok: false,
          code: 'WORKER_OWNED',
          error: 'Cannot edit row with worker-owned status: ' + found.status,
        });
      }
      // Update only columns C..N (indices 3..14 in 1-based sheet notation)
      ctx.sheet.getRange(found.rowNumber, 3, 1, 12).setValues([slice]);
      const updatedRow = ctx.sheet.getRange(found.rowNumber, 1, 1, HEADERS.length).getValues()[0];
      return jsonOut({ ok: true, rowNumber: found.rowNumber, row: updatedRow });
    }

    if (action === 'delete') {
      const contentId = String(body.contentId || '').trim();
      const found = findRowByContentId(ctx.sheet, contentId);
      if (!found) {
        return jsonOut({ ok: false, code: 'NOT_FOUND', error: 'Row not found: ' + contentId });
      }
      if (found.status !== 'PENDING' && found.status !== 'FAILED' && found.status !== 'ERROR') {
        return jsonOut({
          ok: false,
          code: 'WORKER_OWNED',
          error: 'Cannot delete row with protected worker status: ' + found.status,
        });
      }
      ctx.sheet.deleteRow(found.rowNumber);
      return jsonOut({ ok: true, deletedContentId: contentId });
    }

    return jsonOut({ ok: false, error: 'Unsupported POST action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
`;
