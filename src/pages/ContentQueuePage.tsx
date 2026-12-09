import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { AppSettings, LocalDbInfo, NavPageId, QueueRow } from '../shared/types';
import { isSafeExternalHttpUrl } from '../shared/scriptLogic';
import { StatusText } from '../components/StatusText';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ContentQueuePageProps {
  rows: QueueRow[];
  loading: boolean;
  syncingSheets: boolean;
  lastFetchedAt: string | null;
  error: string | null;
  settings: AppSettings;
  dbInfo: LocalDbInfo | null;
  onRefresh: () => void;
  onSyncSheets: () => void;
  onEditPendingRow: (row: QueueRow) => void;
  onDeleteRow: (contentId: string) => Promise<void>;
  onNavigate: (page: NavPageId) => void;
}

function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ContentQueuePage({
  rows,
  loading,
  syncingSheets,
  lastFetchedAt,
  error,
  settings,
  dbInfo,
  onRefresh,
  onSyncSheets,
  onEditPendingRow,
  onDeleteRow,
  onNavigate,
}: ContentQueuePageProps) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QueueRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableStatuses = useMemo(() => {
    const base = ['ALL', 'PENDING', 'RENDERING', 'COMPLETED', 'UPLOADED', 'FAILED'];
    const extras = rows.map((r) => r.status).filter((s) => s && !base.includes(s));
    return [...base, ...Array.from(new Set(extras))];
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return rows;
    return rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteRow(deleteTarget.content_id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Production Queue
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Live rows persisted in local SQLite{' '}
            <span className="font-mono text-[var(--text-primary)]">
              {dbInfo?.dbPath || 'data/content_studio.db'}
            </span>
            . Statuses claimed by your local Linux renderer are protected and read-only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {settings.sheetsWebAppUrl ? (
            <button
              type="button"
              onClick={onSyncSheets}
              disabled={syncingSheets}
              className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                strokeWidth={1.5}
                className={`w-3.5 h-3.5 -ml-0.5 ${syncingSheets ? 'animate-spin' : ''}`}
              />
              <span>{syncingSheets ? 'Syncing Sheet...' : 'Sync Spreadsheet'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                strokeWidth={1.5}
                className={`w-3.5 h-3.5 -ml-0.5 ${loading ? 'animate-spin' : ''}`}
              />
              <span>Refresh DB</span>
            </button>
          )}
          <a
            href="/api/queue/export.csv"
            download="content_queue.csv"
            className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
            <span>Export CSV</span>
          </a>
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className="btn-press btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
            <span>Create Content</span>
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {error && (
          <motion.div
            key="queue-error"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            role="alert"
            className="text-xs text-[var(--status-error)] bg-[var(--status-error-bg)] border border-[var(--status-error-border)] rounded-xl px-4 py-3"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Concentric Filter Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="surface-recessed flex flex-wrap items-center gap-1 p-1 rounded-xl shrink-0">
          {availableStatuses.map((status) => {
            const count =
              status === 'ALL'
                ? rows.length
                : rows.filter((r) => r.status === status).length;
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`btn-press px-2.5 py-1.5 text-xs rounded-lg whitespace-nowrap ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[0_1px_2px_rgba(17,21,28,0.08)]'
                    : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                }`}
              >
                {status} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
          <span>
            Storage:{' '}
            <span className="text-[var(--text-primary)] font-medium">
              {settings.sheetsWebAppUrl
                ? `SQLite + ${settings.spreadsheetTitle || 'Google Sheet'}`
                : dbInfo?.engine || 'SQLite (Local File)'}
            </span>
          </span>
          {lastFetchedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Updated {formatDateShort(lastFetchedAt)}
              </span>
            </>
          )}
          {settings.spreadsheetUrl && isSafeExternalHttpUrl(settings.spreadsheetUrl) ? (
            <a
              href={settings.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[var(--accent-brand)] font-medium hover:underline whitespace-nowrap"
            >
              <span>Open Sheet</span>
              <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('sheets')}
              className="btn-press text-[var(--accent-brand)] font-medium hover:underline whitespace-nowrap"
            >
              Connect Spreadsheet
            </button>
          )}
        </div>
      </div>

      {/* Queue Data Table */}
      <div className="surface-card rounded-2xl overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            Loading rows from local SQLite database...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {rows.length === 0
                ? 'No jobs in local production_queue yet'
                : `No jobs with status ${statusFilter}`}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Open Script Studio, preview or edit your script, and click Save to Production Queue to insert a PENDING job.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)] bg-[var(--bg-subtle)]/75">
                  <th className="py-3 pl-4 pr-2 w-8" aria-label="Expand details" />
                  <th className="py-3 px-3">Content ID</th>
                  <th className="py-3 px-3">Topic</th>
                  <th className="py-3 px-3">Created</th>
                  <th className="py-3 px-3">Production Status</th>
                  <th className="py-3 px-3">YouTube URL</th>
                  <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
                {filteredRows.map((row) => {
                  const isExpanded = expandedId === row.content_id;
                  return (
                    <React.Fragment key={row.content_id}>
                      <tr className="hover:bg-[var(--bg-subtle)]/60 transition-colors duration-150">
                        <td className="py-3 pl-4 pr-2">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={
                              isExpanded
                                ? `Collapse ${row.content_id}`
                                : `Expand ${row.content_id}`
                            }
                            onClick={() =>
                              setExpandedId(isExpanded ? null : row.content_id)
                            }
                            className="btn-press p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-md"
                          >
                            <ChevronRight
                              strokeWidth={1.5}
                              className={`w-4 h-4 transition-transform duration-150 ease-out ${
                                isExpanded ? 'rotate-90 text-[var(--text-primary)]' : ''
                              }`}
                            />
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                          {row.content_id}
                        </td>
                        <td className="py-3 px-3 max-w-[300px]">
                          <p className="text-[var(--text-primary)] font-medium truncate">
                            {row.topic}
                          </p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {row.category} · {row.motion_style} ·{' '}
                            <span className="font-mono tabular-nums">{row.duration}s</span>
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                          {formatDateShort(row.created_at)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <StatusText status={row.status} />
                            {row.workerOwned && (
                              <span
                                title="Status owned by local Linux worker"
                                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"
                              >
                                <Lock className="w-3 h-3" strokeWidth={1.5} />
                                <span>Worker</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {row.youtube_url && isSafeExternalHttpUrl(row.youtube_url) ? (
                            <a
                              href={row.youtube_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[var(--accent-brand)] font-medium hover:underline"
                            >
                              <span>Open Video</span>
                              <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
                            </a>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {row.editableByWeb ? (
                              <button
                                type="button"
                                onClick={() => onEditPendingRow(row)}
                                aria-label={`Edit ${row.content_id}`}
                                className="btn-press btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md"
                              >
                                <Pencil className="w-3 h-3" strokeWidth={1.5} />
                                <span>Edit</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-[var(--text-muted)] px-2">
                                Read-only
                              </span>
                            )}

                            {row.deletableByWeb && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(row)}
                                aria-label={`Delete ${row.content_id} from queue`}
                                className="btn-press btn-secondary p-1.5 text-[var(--text-muted)] hover:text-[var(--status-error)] rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[var(--bg-subtle)]/80">
                          <td colSpan={7} className="px-6 py-4 space-y-3 text-xs">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="space-y-1">
                                <p className="font-medium text-[var(--text-muted)]">
                                  Hook &amp; Narration
                                </p>
                                <p className="font-medium text-[var(--accent-brand)]">
                                  {row.hook}
                                </p>
                                <p className="text-[var(--text-secondary)] leading-relaxed">
                                  {row.narration}
                                </p>
                              </div>
                              <div className="space-y-1.5">
                                <p className="font-medium text-[var(--text-muted)]">
                                  YouTube &amp; Local Linux Worker Output
                                </p>
                                <p className="text-[var(--text-primary)] font-medium">
                                  Title: {row.youtube_title}
                                </p>
                                <p className="text-[var(--text-muted)]">
                                  Video Path:{' '}
                                  <span className="font-mono text-[var(--text-secondary)]">
                                    {row.video_path || 'Not rendered yet'}
                                  </span>
                                </p>
                                {row.error_message && (
                                  <p className="text-[var(--status-error)]">
                                    Error: {row.error_message}
                                  </p>
                                )}
                                <p className="text-[var(--text-muted)]">
                                  Storyboard Scenes:{' '}
                                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                                    {row.parsedScenes.length}
                                  </span>{' '}
                                  · SQLite Row #{row.rowNumber}
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.content_id}" from Local Queue?`}
        description="This permanently deletes the row from production_queue in your local SQLite database. Rows currently claimed or completed by your local Linux worker are protected."
        details={
          deleteTarget
            ? [
                `Content ID: ${deleteTarget.content_id}`,
                `Topic: ${deleteTarget.topic}`,
                `Current Status: ${deleteTarget.status}`,
              ]
            : []
        }
        confirmLabel="Delete Row"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
