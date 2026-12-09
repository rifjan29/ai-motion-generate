import type {
  AppSettings,
  LocalDbInfo,
  QueueRow,
  ScriptRecord,
} from '../src/shared/types.js';

export class LocalDbError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'LocalDbError';
    this.statusCode = statusCode;
  }
}

export interface StudioDb {
  readonly dbPath: string;
  close(): void;
  getSettings(): AppSettings;
  updateSettings(patch: Partial<AppSettings>): AppSettings;
  listScripts(): ScriptRecord[];
  saveScript(script: ScriptRecord): ScriptRecord;
  deleteScript(contentId: string): boolean;
  listQueueRows(): QueueRow[];
  appendQueueRow(script: ScriptRecord): { row: QueueRow; syncedAt: string };
  updatePendingRow(contentId: string, script: ScriptRecord): QueueRow;
  deleteEligibleRow(contentId: string): { deletedContentId: string };
  getNextPendingJob(): QueueRow | null;
  claimPendingJob(contentId: string): QueueRow;
  updateWorkerJobStatus(
    contentId: string,
    patch: {
      status: string;
      video_path?: string;
      youtube_url?: string;
      error_message?: string;
    }
  ): QueueRow;
  syncFromSheetRows(sheetRows: QueueRow[]): { imported: number; updated: number };
  getDbInfo(): LocalDbInfo;
}
