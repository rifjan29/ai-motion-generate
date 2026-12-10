import React, { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { CONTENT_QUEUE_COLUMNS, type LocalDbInfo, type NavPageId } from '../shared/types';
import { copyTextToClipboard } from '../lib/clipboard';
import { AnimatedIconSwap } from '../components/AnimatedIconSwap';

interface LocalDatabasePageProps {
  dbInfo: LocalDbInfo | null;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (page: NavPageId) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const LINUX_REST_WORKER_PYTHON = `#!/usr/bin/env python3
"""
Local Linux Renderer Worker — connects directly to your local Content Studio server.
Zero cloud project, zero Google Sheets, zero auth required.
"""
import json
import time
import urllib.request

STUDIO_URL = "http://localhost:3000"  # Or your LAN IP, e.g. http://192.168.1.25:3000


def api_request(method: str, path: str, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{STUDIO_URL}{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=15) as res:
        return json.loads(res.read().decode("utf-8"))


def process_next_job():
    res = api_request("GET", "/api/worker/next")
    job = res.get("job")
    if not job:
        return False

    content_id = job["content_id"]
    print(f"[worker] Claiming {content_id}: {job['topic']}")
    api_request("POST", f"/api/worker/claim/{content_id}")

    try:
        scenes = job.get("parsedScenes", [])
        # TODO: Run your local TTS (Indonesian) + Blender/FFmpeg 3D 9:16 render pipeline here
        output_video = f"/home/user/renders/{content_id}.mp4"
        print(f"[worker] Rendering {len(scenes)} scenes -> {output_video}")

        api_request(
            "PATCH",
            f"/api/worker/status/{content_id}",
            {
                "status": "COMPLETED",
                "video_path": output_video,
                "youtube_url": "",
                "error_message": "",
            },
        )
        print(f"[worker] Completed {content_id}")
    except Exception as exc:
        api_request(
            "PATCH",
            f"/api/worker/status/{content_id}",
            {"status": "FAILED", "error_message": str(exc)},
        )
        print(f"[worker] Failed {content_id}: {exc}")
    return True


if __name__ == "__main__":
    print(f"[worker] Polling {STUDIO_URL}/api/worker/next every 5s...")
    while True:
        try:
            had_job = process_next_job()
            time.sleep(1 if had_job else 5)
        except Exception as err:
            print(f"[worker] Connection warning: {err}")
            time.sleep(5)
`;

const DIRECT_SQLITE_PYTHON = `import json
import sqlite3

DB_PATH = "data/content_studio.db"
conn = sqlite3.connect(DB_PATH, timeout=5.0)
conn.row_factory = sqlite3.Row

pending = conn.execute(
    "SELECT * FROM production_queue WHERE status = 'PENDING' ORDER BY id ASC LIMIT 1"
).fetchone()

if pending:
    scenes = json.loads(pending["storyboard_json"])
    print("Next job:", pending["content_id"], pending["topic"], f"({len(scenes)} scenes)")
    conn.execute(
        "UPDATE production_queue SET status = 'RENDERING' WHERE content_id = ?",
        (pending["content_id"],),
    )
    conn.commit()
conn.close()
`;

const WORKER_COLUMNS = new Set(['status', 'video_path', 'youtube_url', 'error_message']);

export function LocalDatabasePage({
  dbInfo,
  loading,
  onRefresh,
  onNavigate,
}: LocalDatabasePageProps) {
  const [copiedKey, setCopiedKey] = useState<'rest' | 'sqlite' | 'path' | null>(null);

  const handleCopy = async (key: 'rest' | 'sqlite' | 'path', text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Local SQLite Database &amp; Linux Worker
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Every script, draft, setting, and queued production job is saved directly on this machine in{' '}
            <span className="font-mono text-[13px] text-[var(--text-primary)]">
              {dbInfo?.dbPath || 'data/content_studio.db'}
            </span>{' '}
            — zero cloud project and zero external database required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw
              strokeWidth={1.5}
              className={`w-3.5 h-3.5 -ml-0.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Refresh Status</span>
          </button>
          <a
            href="/api/queue/export.json"
            download="content_queue.json"
            className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
            <span>Export JSON</span>
          </a>
          <a
            href="/api/queue/export.csv"
            download="content_queue.csv"
            className="btn-press btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* Live SQLite File & Counters */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] shrink-0">
              <Database className="w-4 h-4 text-[var(--status-success)]" strokeWidth={1.75} />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {dbInfo?.engine || 'SQLite (Local File)'}
                </h3>
                <span className="font-mono text-[11px] font-medium text-[var(--status-success)]">
                  Active · {dbInfo?.walMode ? 'WAL Mode' : 'Local'}
                </span>
              </div>
              <p className="font-mono text-xs text-[var(--text-muted)] break-all">
                {dbInfo?.absolutePath || 'data/content_studio.db'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleCopy('path', dbInfo?.absolutePath || 'data/content_studio.db')}
            className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <AnimatedIconSwap activeKey={copiedKey === 'path' ? 'copied' : 'copy'}>
              {copiedKey === 'path' ? (
                <Check className="w-3.5 h-3.5 text-[var(--status-success)]" strokeWidth={2} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </AnimatedIconSwap>
            <span>{copiedKey === 'path' ? 'Path Copied' : 'Copy DB Path'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-[var(--text-muted)]">Saved Scripts</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {dbInfo?.scriptsCount ?? 0}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Persisted in scripts table</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-[var(--text-muted)]">Queued Jobs</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {dbInfo?.queueCount ?? 0}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {dbInfo?.pendingCount ?? 0} pending for Linux
            </p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-[var(--text-muted)]">Completed</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-[var(--status-success)]">
              {dbInfo?.completedCount ?? 0}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Updated by local worker</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-[var(--text-muted)]">Database Size</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {formatBytes(dbInfo?.fileSizeBytes ?? 0)}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Stored on local disk</p>
          </div>
        </div>
      </section>

      {/* Local Linux Renderer Connection Methods */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Option 1: REST Worker API */}
        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[var(--accent-brand)]" strokeWidth={1.75} />
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Option 1 — Local Linux Worker via REST API (Recommended)
                </h3>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Run this Python script on your Linux machine to poll, claim, render, and report progress directly back to this local studio server.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('rest', LINUX_REST_WORKER_PYTHON)}
              className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <AnimatedIconSwap activeKey={copiedKey === 'rest' ? 'copied' : 'copy'}>
                {copiedKey === 'rest' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--status-success)]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
              </AnimatedIconSwap>
              <span>{copiedKey === 'rest' ? 'Copied' : 'Copy Python Worker'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="surface-recessed rounded-xl p-3 space-y-1">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent-brand)]">
                GET
              </p>
              <p className="font-mono font-medium text-[var(--text-primary)] truncate">
                /api/worker/next
              </p>
              <p className="text-[var(--text-muted)]">Fetch oldest PENDING job</p>
            </div>
            <div className="surface-recessed rounded-xl p-3 space-y-1">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent-brand)]">
                POST
              </p>
              <p className="font-mono font-medium text-[var(--text-primary)] truncate">
                /api/worker/claim/:id
              </p>
              <p className="text-[var(--text-muted)]">Atomically lock as RENDERING</p>
            </div>
            <div className="surface-recessed rounded-xl p-3 space-y-1">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent-brand)]">
                PATCH
              </p>
              <p className="font-mono font-medium text-[var(--text-primary)] truncate">
                /api/worker/status/:id
              </p>
              <p className="text-[var(--text-muted)]">Save video_path &amp; status</p>
            </div>
          </div>

          <pre className="p-4 text-[11.5px] font-mono text-[var(--text-secondary)] surface-recessed rounded-xl overflow-x-auto max-h-[360px] leading-relaxed">
            {LINUX_REST_WORKER_PYTHON}
          </pre>
        </section>

        {/* Option 2: Direct SQLite File Access */}
        <section className="xl:col-span-5 surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Option 2 — Direct SQLite File Access
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Because SQLite runs in WAL mode, a local Linux script on the same machine can read &amp; update{' '}
                <span className="font-mono text-[var(--text-primary)]">data/content_studio.db</span> directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('sqlite', DIRECT_SQLITE_PYTHON)}
              className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <AnimatedIconSwap activeKey={copiedKey === 'sqlite' ? 'copied' : 'copy'}>
                {copiedKey === 'sqlite' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--status-success)]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
              </AnimatedIconSwap>
              <span>{copiedKey === 'sqlite' ? 'Copied' : 'Copy Snippet'}</span>
            </button>
          </div>

          <pre className="p-4 text-[11.5px] font-mono text-[var(--text-secondary)] surface-recessed rounded-xl overflow-x-auto leading-relaxed">
            {DIRECT_SQLITE_PYTHON}
          </pre>

          <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-muted)]">
              Want to inspect queued items?
            </p>
            <button
              type="button"
              onClick={() => onNavigate('queue')}
              className="btn-press text-xs font-semibold text-[var(--accent-brand)] hover:underline whitespace-nowrap"
            >
              Open Production Queue
            </button>
          </div>
        </section>
      </div>

      {/* 18-Column Schema Contract */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Local Table Contract — <span className="font-mono">production_queue</span> (18 Export Columns)
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Matches the exact 18-column production contract. The studio only writes{' '}
            <span className="font-mono font-medium text-[var(--status-warn)]">PENDING</span> rows and never overwrites statuses owned by your local Linux renderer.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {CONTENT_QUEUE_COLUMNS.map((col, idx) => {
            const isWorkerCol = WORKER_COLUMNS.has(col);
            return (
              <div
                key={col}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50"
              >
                <span className="font-mono text-[var(--text-primary)] truncate">
                  {String(idx + 1).padStart(2, '0')}. {col}
                </span>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    isWorkerCol ? 'text-[var(--status-warn)] font-medium' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isWorkerCol ? 'Linux Worker' : 'Studio'}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
