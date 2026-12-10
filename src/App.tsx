'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  type AppSettings,
  type LocalDbInfo,
  type NavPageId,
  type QueueRow,
  type ScriptRecord,
  type SheetConnectionInfo,
  type SheetSyncSummary,
} from './shared/types';
import {
  generateUniqueContentId,
  isValidAppsScriptWebAppUrl,
  normalizeAppsScriptWebAppUrl,
  queueRowToScriptRecord,
} from './shared/scriptLogic';
import { STARTER_TEMPLATES } from './shared/starterTemplates';
import { setCachedSheetsWebAppUrl, studioApi } from './lib/api';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OverviewDashboard } from './views/OverviewDashboard';
import { ContentGeneratorPage } from './views/ContentGeneratorPage';
import { ScriptStudioPage } from './views/ScriptStudioPage';
import { ContentQueuePage } from './views/ContentQueuePage';
import { GoogleSheetsPage } from './views/GoogleSheetsPage';
import { LocalDatabasePage } from './views/LocalDatabasePage';
import { AutomationSettingsPage } from './views/AutomationSettingsPage';

const THEME_STORAGE_KEY = 'content_script_ai_theme_v1';

function loadInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access issues
  }
  return 'light';
}

const FALLBACK_SETTINGS: AppSettings = {
  sheetsWebAppUrl: '',
  spreadsheetTitle: '',
  spreadsheetUrl: '',
  authorName: 'Team Member',
  defaultLanguage: 'Indonesian',
  defaultDuration: 60,
  defaultMotionStyle: '3D-inspired',
  defaultCategory: 'Education',
  defaultAudience: 'Kreator digital & audiens muda Indonesia',
  defaultTone: 'Informatif, padat, dan menarik',
  targetPlatform: 'YouTube Shorts',
  resolution: '1080x1920',
  updatedAt: '',
};

function ScriptGeneratorWorkspace() {
  const [activePage, setActivePage] = useState<NavPageId>('generator');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [themeHydrated, setThemeHydrated] = useState(false);

  useEffect(() => {
    setTheme(loadInitialTheme());
    setThemeHydrated(true);
  }, []);

  useEffect(() => {
    if (!themeHydrated) return;
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme, themeHydrated]);

  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [savedScripts, setSavedScripts] = useState<ScriptRecord[]>([]);
  const [queueRows, setQueueRows] = useState<QueueRow[]>([]);
  const [dbInfo, setDbInfo] = useState<LocalDbInfo | null>(null);
  const [loadingDb, setLoadingDb] = useState(true);
  const [queueFetchedAt, setQueueFetchedAt] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);

  const [sheetConnection, setSheetConnection] = useState<SheetConnectionInfo | null>(null);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [lastSheetSync, setLastSheetSync] = useState<SheetSyncSummary | null>(null);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [activeScript, setActiveScript] = useState<ScriptRecord | null>(null);
  const [editingQueueContentId, setEditingQueueContentId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 5000);
  }, []);

  const refreshAllFromDb = useCallback(async (selectFirstScriptIfEmpty = false) => {
    setLoadingDb(true);
    setQueueError(null);
    try {
      const [settingsRes, scriptsRes, queueRes] = await Promise.all([
        studioApi.getSettings(),
        studioApi.listScripts(),
        studioApi.getQueue(),
      ]);
      let loadedSettings = settingsRes.settings;

      // Support ?sheet=https://script.google.com/macros/s/.../exec share links cleanly
      try {
        const params = new URLSearchParams(window.location.search);
        const paramSheet = params.get('sheet') || '';
        if (
          paramSheet &&
          isValidAppsScriptWebAppUrl(paramSheet) &&
          normalizeAppsScriptWebAppUrl(paramSheet) !== loadedSettings.sheetsWebAppUrl
        ) {
          const connected = await studioApi.connectSheet(paramSheet);
          loadedSettings = connected.settings;
          setSheetConnection(connected.connection);
        }
      } catch {
        // Non-fatal: local SQLite remains active
      }

      setSettings(loadedSettings);
      if (loadedSettings.sheetsWebAppUrl) {
        setCachedSheetsWebAppUrl(loadedSettings.sheetsWebAppUrl);
      }
      const scripts = Array.isArray(scriptsRes.scripts) ? scriptsRes.scripts : [];
      setSavedScripts(scripts);
      setQueueRows(Array.isArray(queueRes.rows) ? queueRes.rows : []);
      setDbInfo(queueRes.info);
      setQueueFetchedAt(queueRes.fetchedAt);

      if (selectFirstScriptIfEmpty) {
        setActiveScript((curr) => curr ?? scripts[0] ?? null);
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to load data from local SQLite database.';
      setQueueError(msg);
      setBannerError(msg);
    } finally {
      setLoadingDb(false);
    }
  }, []);

  useEffect(() => {
    refreshAllFromDb(true);
  }, [refreshAllFromDb]);

  const handleSyncSheets = useCallback(async () => {
    if (!settings.sheetsWebAppUrl) return;
    setSyncingSheets(true);
    setBannerError(null);
    try {
      const res = await studioApi.syncSheets(settings.sheetsWebAppUrl);
      setQueueRows(res.rows);
      setSavedScripts(res.scripts);
      setDbInfo(res.info);
      setSettings(res.settings);
      setLastSheetSync(res.summary);
      setQueueFetchedAt(res.summary.syncedAt);
      showToast(
        `Spreadsheet synced: ${res.summary.importedFromSheet} imported, ${res.summary.updatedFromSheet} updated, ${res.summary.pushedToSheet} pushed.`
      );
    } catch (err: any) {
      setBannerError(err?.message || 'Unable to sync with Google Sheets.');
    } finally {
      setSyncingSheets(false);
    }
  }, [settings.sheetsWebAppUrl, showToast]);

  const libraryScripts = useMemo<ScriptRecord[]>(() => {
    const savedIds = new Set(savedScripts.map((s) => s.content_id.toLowerCase()));
    const queueOnlyRecords = queueRows
      .filter((row) => !savedIds.has(row.content_id.toLowerCase()))
      .map((row) =>
        queueRowToScriptRecord(row, {
          defaultCategory: settings.defaultCategory,
          defaultMotionStyle: settings.defaultMotionStyle,
          defaultAudience: settings.defaultAudience,
          defaultTone: settings.defaultTone,
        })
      );
    return [...savedScripts, ...queueOnlyRecords, ...STARTER_TEMPLATES];
  }, [savedScripts, queueRows, settings]);

  const handleSaveDraft = async (draft: ScriptRecord): Promise<ScriptRecord> => {
    const res = await studioApi.saveScript({
      ...draft,
      updated_at: new Date().toISOString(),
    });
    setDbInfo(res.info);
    setSavedScripts((prev) => {
      const exists = prev.some((s) => s.content_id === res.script.content_id);
      return exists
        ? prev.map((s) => (s.content_id === res.script.content_id ? res.script : s))
        : [res.script, ...prev];
    });
    setActiveScript(res.script);
    return res.script;
  };

  const handleScriptGenerated = (generated: ScriptRecord, info: LocalDbInfo) => {
    setDbInfo(info);
    setSavedScripts((prev) => {
      const exists = prev.some((s) => s.content_id === generated.content_id);
      return exists
        ? prev.map((s) => (s.content_id === generated.content_id ? generated : s))
        : [generated, ...prev];
    });
    setActiveScript(generated);
  };

  const handleDuplicateScript = async (copy: ScriptRecord) => {
    const fresh: ScriptRecord = {
      ...copy,
      content_id: copy.content_id || generateUniqueContentId('SCR'),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: settings.authorName || 'Team Member',
      synced_to_sheet: false,
      synced_at: undefined,
      source: 'db',
    };
    try {
      const saved = await handleSaveDraft(fresh);
      setEditingQueueContentId(null);
      setActivePage('generator');
      showToast(`Duplicated and saved "${saved.content_id}" to local SQLite database.`);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to duplicate script.');
    }
  };

  const handleDeleteSavedScript = async (contentId: string) => {
    try {
      const res = await studioApi.deleteScript(contentId);
      setDbInfo(res.info);
      setSavedScripts((prev) => prev.filter((s) => s.content_id !== contentId));
      if (activeScript?.content_id === contentId) {
        setActiveScript(null);
      }
      showToast(`Deleted "${contentId}" from local SQLite database.`);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to delete saved script.');
    }
  };

  const handleSaveToQueue = async (
    script: ScriptRecord,
    isUpdatingExistingRow: boolean
  ) => {
    if (isUpdatingExistingRow) {
      const res = await studioApi.updateQueueRow(script.content_id, script);
      setEditingQueueContentId(null);
      if (res.sheetWarning) {
        setBannerError(res.sheetWarning);
      }
      showToast(
        res.sheetSynced
          ? `Updated "${script.content_id}" in local SQLite & Google Sheets.`
          : `Updated PENDING job "${script.content_id}" in local SQLite database.`
      );
    } else {
      const res = await studioApi.saveToQueue(script);
      if (res.sheetWarning) {
        setBannerError(res.sheetWarning);
      }
      showToast(
        res.sheetSynced
          ? `Saved "${script.content_id}" to local SQLite & mirrored to Google Sheets (PENDING).`
          : `Saved "${script.content_id}" to local SQLite Production Queue (status: PENDING).`
      );
    }
    await refreshAllFromDb(false);
  };

  const handleOpenScriptInEditor = (script: ScriptRecord) => {
    if (script.source === 'template') {
      setEditingQueueContentId(null);
      setActiveScript({
        ...script,
        content_id: generateUniqueContentId('SCR'),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        created_by: settings.authorName || 'Team Member',
        synced_to_sheet: false,
        source: 'db',
      });
      setActivePage('generator');
      return;
    }

    if (script.source === 'queue' && script.sheet_status === 'PENDING') {
      setEditingQueueContentId(script.content_id);
      setActiveScript(script);
      setActivePage('generator');
      return;
    }

    setEditingQueueContentId(null);
    setActiveScript(script);
    setActivePage('generator');
  };

  const handleEditPendingQueueRow = (row: QueueRow) => {
    const record = queueRowToScriptRecord(row, {
      defaultCategory: settings.defaultCategory,
      defaultMotionStyle: settings.defaultMotionStyle,
      defaultAudience: settings.defaultAudience,
      defaultTone: settings.defaultTone,
    });
    setActiveScript(record);
    setEditingQueueContentId(row.content_id);
    setActivePage('generator');
  };

  const handleDeleteQueueRow = async (contentId: string) => {
    const res = await studioApi.deleteQueueRow(contentId);
    if (res.sheetWarning) {
      setBannerError(res.sheetWarning);
    }
    showToast(
      res.sheetSynced
        ? `Deleted "${contentId}" from local SQLite & Google Sheets.`
        : `Deleted "${contentId}" from local SQLite Production Queue.`
    );
    await refreshAllFromDb(false);
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>): Promise<AppSettings> => {
    const res = await studioApi.updateSettings(patch);
    setSettings(res.settings);
    setCachedSheetsWebAppUrl(res.settings.sheetsWebAppUrl);
    return res.settings;
  };

  const isSheetConnected = Boolean(settings.sheetsWebAppUrl);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        scriptCount={libraryScripts.length}
        queueCount={queueRows.length}
        sheetConnected={isSheetConnected}
        dbPath={dbInfo?.dbPath || 'data/content_studio.db'}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activePage={activePage}
          queueCount={queueRows.length}
          sheetConnected={isSheetConnected}
          spreadsheetTitle={sheetConnection?.spreadsheetTitle || settings.spreadsheetTitle}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onNavigate={setActivePage}
          onNewScript={() => {
            setEditingQueueContentId(null);
            setActiveScript(null);
            setActivePage('generator');
          }}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto space-y-6">
          <AnimatePresence initial={false}>
            {bannerError && (
              <motion.div
                key="app-banner-error"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                role="alert"
                className="text-xs text-[var(--status-error)] bg-[var(--status-error-bg)] border border-[var(--status-error-border)] rounded-xl px-4 py-3 flex items-center justify-between gap-3"
              >
                <span>{bannerError}</span>
                <button
                  type="button"
                  onClick={() => setBannerError(null)}
                  className="btn-press font-medium text-[var(--text-primary)] hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </motion.div>
            )}

            {toastMessage && (
              <motion.div
                key={`app-toast-${toastMessage}`}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                role="status"
                className="text-xs text-[var(--status-success)] bg-[var(--status-success-bg)] border border-[var(--status-success-border)] rounded-xl px-4 py-3"
              >
                {toastMessage}
              </motion.div>
            )}
          </AnimatePresence>

          {activePage === 'dashboard' && (
            <OverviewDashboard
              libraryScripts={libraryScripts}
              queueRows={queueRows}
              loading={loadingDb}
              syncingSheets={syncingSheets}
              settings={settings}
              dbInfo={dbInfo}
              onNavigate={setActivePage}
              onEditScript={handleOpenScriptInEditor}
              onRefreshQueue={() => refreshAllFromDb(false)}
              onSyncSheets={handleSyncSheets}
            />
          )}

          {activePage === 'generator' && (
            <ContentGeneratorPage
              settings={settings}
              activeScript={activeScript}
              editingQueueContentId={editingQueueContentId}
              onSaveDraft={handleSaveDraft}
              onScriptGenerated={handleScriptGenerated}
              onSaveToQueue={handleSaveToQueue}
              onCancelQueueEdit={() => {
                setEditingQueueContentId(null);
                setActivePage('queue');
              }}
            />
          )}

          {activePage === 'library' && (
            <ScriptStudioPage
              scripts={libraryScripts}
              onEditScript={handleOpenScriptInEditor}
              onDuplicateScript={handleDuplicateScript}
              onDeleteSavedScript={handleDeleteSavedScript}
              onSaveToQueue={handleSaveToQueue}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'queue' && (
            <ContentQueuePage
              rows={queueRows}
              loading={loadingDb}
              syncingSheets={syncingSheets}
              lastFetchedAt={queueFetchedAt}
              error={queueError}
              settings={settings}
              dbInfo={dbInfo}
              onRefresh={() => refreshAllFromDb(false)}
              onSyncSheets={handleSyncSheets}
              onEditPendingRow={handleEditPendingQueueRow}
              onDeleteRow={handleDeleteQueueRow}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'sheets' && (
            <GoogleSheetsPage
              settings={settings}
              connection={sheetConnection}
              syncing={syncingSheets}
              lastSync={lastSheetSync}
              onConnected={(conn, nextSettings) => {
                setSheetConnection(conn);
                setSettings(nextSettings);
                setCachedSheetsWebAppUrl(nextSettings.sheetsWebAppUrl);
                showToast(`Connected spreadsheet "${conn.spreadsheetTitle}".`);
              }}
              onDisconnected={(nextSettings) => {
                setSheetConnection(null);
                setLastSheetSync(null);
                setSettings(nextSettings);
                setCachedSheetsWebAppUrl('');
                showToast('Disconnected Google Spreadsheet.');
              }}
              onSyncNow={handleSyncSheets}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'database' && (
            <LocalDatabasePage
              dbInfo={dbInfo}
              loading={loadingDb}
              onRefresh={() => refreshAllFromDb(false)}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'settings' && (
            <AutomationSettingsPage
              settings={settings}
              dbPath={dbInfo?.dbPath || 'data/content_studio.db'}
              onSaveSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ScriptGeneratorWorkspace />
    </ErrorBoundary>
  );
}
