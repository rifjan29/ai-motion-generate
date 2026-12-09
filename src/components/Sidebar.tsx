import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Sparkles,
  BookOpen,
  ListChecks,
  FileSpreadsheet,
  Database,
  Settings,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import type { NavPageId } from '../shared/types';
import { AnimatedIconSwap } from './AnimatedIconSwap';

interface SidebarProps {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  scriptCount: number;
  queueCount: number;
  sheetConnected: boolean;
  dbPath: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'generator', label: 'Script Studio', icon: Sparkles },
  { id: 'library', label: 'Script Library', icon: BookOpen },
  { id: 'queue', label: 'Production Queue', icon: ListChecks },
  { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
  { id: 'database', label: 'Local DB & Linux', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activePage,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  scriptCount,
  queueCount,
  sheetConnected,
  dbPath,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const handleSelect = (page: NavPageId) => {
    onNavigate(page);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[var(--bg-rail)] border-r border-[var(--border-hairline)]">
      {/* Brand Wordmark */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="btn-press font-display text-left text-[17px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap hover:text-[var(--accent-brand)]"
        >
          Content Script AI
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="btn-press lg:hidden p-2 -mr-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg"
        >
          <X className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          let countHint: string | null = null;
          if (item.id === 'library') countHint = String(scriptCount);
          if (item.id === 'queue') countHint = String(queueCount);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`btn-press w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13.5px] ${
                isActive
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold shadow-[0_0_0_1px_var(--border-hairline)]'
                  : 'text-[var(--text-secondary)] font-normal hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/70'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[var(--accent-brand)]' : 'text-[var(--text-muted)]'
                  }`}
                  strokeWidth={isActive ? 2 : 1.5}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {countHint !== null && (
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    isActive ? 'text-[var(--text-primary)] font-medium' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {countHint}
                </span>
              )}
              {item.id === 'sheets' && sheetConnected && (
                <span className="font-mono text-[11px] font-medium shrink-0 text-[var(--status-success)]">
                  Synced
                </span>
              )}
              {item.id === 'database' && (
                <span className="font-mono text-[11px] font-medium shrink-0 text-[var(--status-success)]">
                  SQLite
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Studio Footer & Appearance Toggle */}
      <div className="p-4 border-t border-[var(--border-hairline)] space-y-3">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light studio theme' : 'Switch to dark studio theme'}
          className="btn-press btn-secondary w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <span className="flex items-center gap-2">
            <AnimatedIconSwap activeKey={theme} className="w-3.5 h-3.5">
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-[var(--accent-brand)]" strokeWidth={1.75} />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[var(--status-warn)]" strokeWidth={1.75} />
              )}
            </AnimatedIconSwap>
            <span>{theme === 'dark' ? 'Darkroom Mode' : 'Daylight Studio'}</span>
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {theme === 'dark' ? 'Dark' : 'Light'}
          </span>
        </button>

        <div className="text-[11.5px] text-[var(--text-muted)] leading-relaxed px-0.5">
          <p className="font-medium text-[var(--text-secondary)]">
            SQLite{sheetConnected ? ' + Google Sheets' : ' Local DB'}
          </p>
          <p className="mt-0.5 font-mono text-[var(--text-primary)] truncate" title={dbPath}>
            {dbPath}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">{navContent}</aside>

      <AnimatePresence initial={false}>
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              key="mobile-nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="fixed inset-0 bg-[#0D1015]/55 dark:bg-black/72 backdrop-blur-[2px]"
              aria-hidden="true"
              onClick={onCloseMobile}
            />
            <motion.aside
              key="mobile-nav-drawer"
              initial={{ opacity: 0, x: -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-72 max-w-[85vw] h-full shadow-[8px_0_32px_rgba(0,0,0,0.28)]"
            >
              {navContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
