import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Database,
  ExternalLink,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  AppSettings,
  LocalDbInfo,
  NavPageId,
  QueueRow,
  ScriptRecord,
} from '../shared/types';
import { isSafeExternalHttpUrl } from '../shared/scriptLogic';
import { StatusText } from '../components/StatusText';

interface OverviewDashboardProps {
  libraryScripts: ScriptRecord[];
  queueRows: QueueRow[];
  loading: boolean;
  syncingSheets: boolean;
  settings: AppSettings;
  dbInfo: LocalDbInfo | null;
  onNavigate: (page: NavPageId) => void;
  onEditScript: (script: ScriptRecord) => void;
  onRefreshQueue: () => void;
  onSyncSheets: () => void;
}

export function OverviewDashboard({
  libraryScripts,
  queueRows,
  loading,
  syncingSheets,
  settings,
  dbInfo,
  onNavigate,
  onEditScript,
  onRefreshQueue,
  onSyncSheets,
}: OverviewDashboardProps) {
  const pendingCount = queueRows.filter((r) => r.status === 'PENDING').length;
  const completedCount = queueRows.filter(
    (r) => r.status === 'COMPLETED' || r.status === 'UPLOADED' || r.status === 'PUBLISHED'
  ).length;
  const inProgressCount = queueRows.filter(
    (r) =>
      r.status === 'CLAIMED' ||
      r.status === 'DOWNLOADING' ||
      r.status === 'RENDERING' ||
      r.status === 'PROCESSING' ||
      r.status === 'UPLOADING'
  ).length;

  return (
    <div className="space-y-7">
      {/* Editorial Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
            Shorts Production Overview
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Generate, preview, and edit 9:16 storyboards with Gemini — saved directly in your local SQLite database (
            <span className="font-mono text-[13px] text-[var(--text-primary)]">
              {dbInfo?.dbPath || 'data/content_studio.db'}
            </span>
            ) for your local Linux renderer.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {settings.sheetsWebAppUrl ? (
            <button
              type="button"
              onClick={onSyncSheets}
              disabled={syncingSheets}
              className="btn-press btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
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
              onClick={onRefreshQueue}
              disabled={loading}
              className="btn-press btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                strokeWidth={1.5}
                className={`w-3.5 h-3.5 -ml-0.5 ${loading ? 'animate-spin' : ''}`}
              />
              <span>Refresh DB</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className="btn-press btn-brand inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
            <span>Open Script Studio</span>
          </button>
        </div>
      </div>

      {/* Unified 4-Column Hairline Metric Strip */}
      <section
        aria-label="Workspace metrics"
        className="surface-card rounded-2xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)] overflow-hidden"
      >
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0, ease: [0.16, 1, 0.3, 1] }}
          className="p-5 sm:p-6 space-y-1.5"
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">Saved Scripts</p>
          <p className="font-mono text-[26px] font-semibold tabular-nums text-[var(--text-primary)] tracking-tight">
            {dbInfo?.scriptsCount ?? libraryScripts.length}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {settings.defaultDuration}s · {settings.defaultLanguage} · {settings.resolution}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="p-5 sm:p-6 space-y-1.5"
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">Storage &amp; Sync</p>
          <p className="font-display text-xl font-semibold pt-1 text-[var(--status-success)]">
            {settings.sheetsWebAppUrl ? 'SQLite + Sheet' : 'SQLite Active'}
          </p>
          <p className="font-mono text-xs text-[var(--text-muted)] truncate">
            {settings.sheetsWebAppUrl
              ? settings.spreadsheetTitle || 'Spreadsheet auto-mirror active'
              : dbInfo?.dbPath || 'data/content_studio.db'}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="p-5 sm:p-6 space-y-1.5"
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">Pending for Linux</p>
          <p className="font-mono text-[26px] font-semibold tabular-nums text-[var(--text-primary)] tracking-tight">
            {pendingCount}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {inProgressCount} active on local Linux worker
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="p-5 sm:p-6 space-y-1.5"
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">Completed / Uploaded</p>
          <p className="font-mono text-[26px] font-semibold tabular-nums text-[var(--status-success)] tracking-tight">
            {completedCount}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {queueRows.length} total rows in production_queue
          </p>
        </motion.div>
      </section>

      {/* Main 2-Column Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Live Production Queue Preview (8 cols) */}
        <section className="xl:col-span-8 surface-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
            <div className="space-y-0.5">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Local Production Queue
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Direct view of <span className="font-mono text-[var(--text-secondary)]">production_queue</span> rows persisted in SQLite for your local Linux renderer.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('queue')}
              className="btn-press inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-brand)] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Queue</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {queueRows.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Database className="w-8 h-8 text-[var(--text-muted)] mx-auto" strokeWidth={1.5} />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Local production queue is ready and empty
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                Generate or edit a script in Script Studio, preview all scenes, and click Save to Production Queue to persist your first PENDING job to SQLite.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('generator')}
                className="btn-press btn-primary px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                Create First Queued Script
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4">Content ID</th>
                    <th className="py-2.5 pr-4">Topic</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">YouTube</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
                  {queueRows.slice(0, 6).map((row) => (
                    <tr
                      key={row.content_id}
                      className="hover:bg-[var(--bg-subtle)]/80 transition-colors duration-150"
                    >
                      <td className="py-3 pr-4 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {row.content_id}
                      </td>
                      <td className="py-3 pr-4 text-[var(--text-primary)] font-medium max-w-[280px] truncate">
                        {row.topic}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusText status={row.status} />
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {row.youtube_url && isSafeExternalHttpUrl(row.youtube_url) ? (
                          <a
                            href={row.youtube_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-brand)] hover:underline"
                          >
                            <span>Watch</span>
                            <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
                          </a>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Scripts & Templates (4 cols) */}
        <section className="xl:col-span-4 surface-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Saved Scripts &amp; Templates
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="btn-press text-xs font-medium text-[var(--accent-brand)] hover:underline whitespace-nowrap shrink-0"
            >
              View All
            </button>
          </div>

          <div className="divide-y divide-[var(--border-hairline)]">
            {libraryScripts.slice(0, 5).map((script) => (
              <div key={`${script.source || 's'}-${script.content_id}`} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                <button
                  type="button"
                  onClick={() => onEditScript(script)}
                  className="text-left text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-brand)] transition-colors duration-150 line-clamp-2"
                >
                  {script.topic}
                </button>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <span>{script.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{script.duration}s</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{script.scenes.length} scenes</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      script.source === 'queue'
                        ? 'text-[var(--status-success)] font-medium'
                        : script.source === 'db'
                          ? 'text-[var(--accent-brand)] font-medium'
                          : 'text-[var(--text-muted)]'
                    }
                  >
                    {script.source === 'queue'
                      ? 'Queued'
                      : script.source === 'db'
                        ? 'Saved in DB'
                        : 'Template'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-1.5 text-xs text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">100% Local Workflow</p>
            <p className="leading-relaxed">
              01. Title &amp; brief → AI generates all → 02. Preview, edit &amp; save to local SQLite as{' '}
              <span className="font-mono font-medium text-[var(--status-warn)]">PENDING</span> → 03. Local Linux worker polls{' '}
              <span className="font-mono text-[var(--text-primary)]">/api/worker/next</span>.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
