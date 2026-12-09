import React from 'react';
import { Menu, Plus, Database, FileSpreadsheet } from 'lucide-react';
import type { NavPageId } from '../shared/types';

interface TopBarProps {
  activePage: NavPageId;
  queueCount: number;
  sheetConnected: boolean;
  spreadsheetTitle: string;
  onOpenMobileNav: () => void;
  onNavigate: (page: NavPageId) => void;
  onNewScript: () => void;
}

const PAGE_LABELS: Record<NavPageId, string> = {
  dashboard: 'Dashboard',
  generator: 'Script Studio',
  library: 'Script Library',
  queue: 'Production Queue',
  sheets: 'Google Sheets Sync',
  database: 'Local DB & Linux',
  settings: 'Settings',
};

export function TopBar({
  activePage,
  queueCount,
  sheetConnected,
  spreadsheetTitle,
  onOpenMobileNav,
  onNavigate,
  onNewScript,
}: TopBarProps) {
  return (
    <header className="h-16 bg-[var(--bg-canvas)]/90 backdrop-blur-md border-b border-[var(--border-hairline)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="btn-press lg:hidden p-2 -ml-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg"
        >
          <Menu className="w-5 h-5" strokeWidth={1.75} />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-[var(--text-muted)] whitespace-nowrap">Studio</span>
          <span className="hidden sm:inline text-[var(--border-strong)]" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-sm sm:text-[15px] font-semibold text-[var(--text-primary)] truncate">
            {PAGE_LABELS[activePage]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('sheets')}
          className="btn-press btn-secondary hidden md:inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet
            strokeWidth={1.5}
            className={`w-3.5 h-3.5 -ml-0.5 ${
              sheetConnected ? 'text-[var(--status-success)]' : 'text-[var(--text-muted)]'
            }`}
          />
          <span className="max-w-[150px] truncate">
            {sheetConnected ? spreadsheetTitle || 'Sheet Synced' : 'Connect Sheet'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('database')}
          className="btn-press btn-secondary hidden sm:inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
        >
          <Database
            strokeWidth={1.5}
            className="w-3.5 h-3.5 -ml-0.5 text-[var(--status-success)]"
          />
          <span>SQLite · {queueCount} queued</span>
        </button>

        <button
          type="button"
          onClick={onNewScript}
          className="btn-press btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 -ml-0.5" strokeWidth={2} />
          <span>New Script</span>
        </button>
      </div>
    </header>
  );
}
