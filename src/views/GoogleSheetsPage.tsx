import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import type {
  AppSettings,
  NavPageId,
  SheetConnectionInfo,
  SheetSyncSummary,
} from '../shared/types';
import { APPS_SCRIPT_CODE_TEMPLATE } from '../shared/appsScriptTemplate';
import {
  isSafeExternalHttpUrl,
  isValidAppsScriptWebAppUrl,
} from '../shared/scriptLogic';
import { studioApi } from '../lib/api';
import { copyTextToClipboard } from '../lib/clipboard';
import { AnimatedIconSwap } from '../components/AnimatedIconSwap';

interface GoogleSheetsPageProps {
  settings: AppSettings;
  connection: SheetConnectionInfo | null;
  syncing: boolean;
  lastSync: SheetSyncSummary | null;
  onConnected: (conn: SheetConnectionInfo, nextSettings: AppSettings) => void;
  onDisconnected: (nextSettings: AppSettings) => void;
  onSyncNow: () => Promise<void>;
  onNavigate: (page: NavPageId) => void;
}

export function GoogleSheetsPage({
  settings,
  connection,
  syncing,
  lastSync,
  onConnected,
  onDisconnected,
  onSyncNow,
  onNavigate,
}: GoogleSheetsPageProps) {
  const [urlInput, setUrlInput] = useState(settings.sheetsWebAppUrl || '');
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'script' | 'share' | null>(null);

  useEffect(() => {
    setUrlInput(settings.sheetsWebAppUrl || '');
  }, [settings.sheetsWebAppUrl]);

  const isConnected = Boolean(settings.sheetsWebAppUrl);
  const sheetTitle =
    connection?.spreadsheetTitle || settings.spreadsheetTitle || 'Connected Google Spreadsheet';
  const sheetUrl = connection?.spreadsheetUrl || settings.spreadsheetUrl || '';

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);

    const trimmed = urlInput.trim();
    if (!isValidAppsScriptWebAppUrl(trimmed)) {
      setErrorMsg(
        'Invalid URL. Paste the Google Apps Script Web App URL starting with https://script.google.com/macros/s/ and ending with /exec.'
      );
      return;
    }

    setConnecting(true);
    try {
      const res = await studioApi.connectSheet(trimmed);
      onConnected(res.connection, res.settings);
      setNoticeMsg(
        `Connected to "${res.connection.spreadsheetTitle}" (${res.connection.rowCount} rows in CONTENT_QUEUE). URL saved to local SQLite DB.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to connect to Google Apps Script Web App.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setDisconnecting(true);
    try {
      const res = await studioApi.disconnectSheet();
      setUrlInput('');
      onDisconnected(res.settings);
      setNoticeMsg('Disconnected Google Spreadsheet. All local SQLite scripts and queue rows remain safely saved on disk.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to disconnect Google Spreadsheet.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopy = async (key: 'script' | 'share', text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    }
  };

  const teamShareUrl = isConnected
    ? `${window.location.origin}${window.location.pathname}?sheet=${encodeURIComponent(
        settings.sheetsWebAppUrl
      )}`
    : '';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Google Sheets Spreadsheet Sync
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Mirror your local SQLite{' '}
            <span className="font-mono text-[13px] text-[var(--text-primary)]">CONTENT_QUEUE</span>{' '}
            with a shared Google Spreadsheet using a free Apps Script Web App URL — zero Google Cloud project and zero login required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isConnected && (
            <button
              type="button"
              onClick={() => onSyncNow()}
              disabled={syncing}
              className="btn-press btn-brand inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw
                strokeWidth={2}
                className={`w-3.5 h-3.5 -ml-0.5 ${syncing ? 'animate-spin' : ''}`}
              />
              <span>{syncing ? 'Syncing Spreadsheet...' : 'Sync Spreadsheet Now'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('queue')}
            className="btn-press btn-secondary px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap"
          >
            Open Production Queue
          </button>
        </div>
      </div>

      {/* Inline Feedback */}
      <AnimatePresence initial={false}>
        {errorMsg && (
          <motion.div
            key="sheets-error"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            role="alert"
            className="text-xs text-[var(--status-error)] bg-[var(--status-error-bg)] border border-[var(--status-error-border)] rounded-xl px-4 py-3"
          >
            {errorMsg}
          </motion.div>
        )}

        {noticeMsg && (
          <motion.div
            key="sheets-notice"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            role="status"
            className="text-xs text-[var(--status-success)] bg-[var(--status-success-bg)] border border-[var(--status-success-border)] rounded-xl px-4 py-3"
          >
            {noticeMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Connection Form Card */}
      <section className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-xl border shrink-0 ${
                isConnected
                  ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
              }`}
            >
              <FileSpreadsheet
                className={`w-4 h-4 ${
                  isConnected ? 'text-[var(--status-success)]' : 'text-[var(--text-muted)]'
                }`}
                strokeWidth={1.75}
              />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {isConnected ? sheetTitle : 'Connect Shared Google Spreadsheet'}
                </h3>
                <span
                  className={`font-mono text-[11px] font-medium ${
                    isConnected ? 'text-[var(--status-success)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isConnected ? 'Connected · Auto-Mirror Active' : 'Optional · Local SQLite Active'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Every new script &amp; queue item saves to local SQLite first, then automatically syncs to your spreadsheet when connected.
              </p>
            </div>
          </div>

          {isConnected && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {sheetUrl && isSafeExternalHttpUrl(sheetUrl) && (
                <a
                  href={sheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                >
                  <span>Open Sheet</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </a>
              )}
              <button
                type="button"
                onClick={() => handleCopy('share', teamShareUrl)}
                className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
              >
                <AnimatedIconSwap activeKey={copiedKey === 'share' ? 'copied' : 'copy'}>
                  {copiedKey === 'share' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--status-success)]" strokeWidth={2} />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  )}
                </AnimatedIconSwap>
                <span>{copiedKey === 'share' ? 'Link Copied' : 'Copy Team Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--status-error)] rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Unlink className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Disconnect</span>
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleConnect} className="space-y-3">
          <label
            htmlFor="sheets-webapp-input"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Google Apps Script Web App URL
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="sheets-webapp-input"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="input-field flex-1 px-3.5 py-2.5 text-sm font-mono rounded-xl"
            />
            <button
              type="submit"
              disabled={connecting}
              className="btn-press btn-primary px-5 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {connecting ? 'Verifying...' : isConnected ? 'Update & Test' : 'Test & Connect'}
            </button>
          </div>
          {lastSync && (
            <p className="text-xs text-[var(--text-muted)]">
              Last two-way sync: imported{' '}
              <span className="font-mono text-[var(--text-primary)]">{lastSync.importedFromSheet}</span>, updated{' '}
              <span className="font-mono text-[var(--text-primary)]">{lastSync.updatedFromSheet}</span>, pushed{' '}
              <span className="font-mono text-[var(--text-primary)]">{lastSync.pushedToSheet}</span> pending row(s).
            </p>
          )}
        </form>
      </section>

      {/* Free Zero-Cloud Apps Script Template */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Free Google Apps Script Setup (<span className="font-mono">Code.gs</span>)
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Open your Google Sheet → <span className="font-medium text-[var(--text-primary)]">Extensions → Apps Script</span> → paste the code below → click{' '}
              <span className="font-medium text-[var(--text-primary)]">Deploy → New deployment → Web app</span> → set Execute as{' '}
              <span className="font-mono text-[var(--text-primary)]">Me</span> and Who has access{' '}
              <span className="font-mono text-[var(--text-primary)]">Anyone</span> → paste the <span className="font-mono">/exec</span> URL above.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('script', APPS_SCRIPT_CODE_TEMPLATE)}
            className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            <AnimatedIconSwap activeKey={copiedKey === 'script' ? 'copied' : 'copy'}>
              {copiedKey === 'script' ? (
                <Check className="w-3.5 h-3.5 text-[var(--status-success)]" strokeWidth={2} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </AnimatedIconSwap>
            <span>{copiedKey === 'script' ? 'Copied' : 'Copy Code.gs'}</span>
          </button>
        </div>

        <pre className="p-4 text-[11.5px] font-mono text-[var(--text-secondary)] surface-recessed rounded-xl overflow-x-auto max-h-[380px] leading-relaxed">
          {APPS_SCRIPT_CODE_TEMPLATE}
        </pre>
      </section>
    </div>
  );
}
