import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Save } from 'lucide-react';
import {
  CONTENT_CATEGORIES,
  MOTION_STYLES,
  type AppSettings,
  type ContentCategory,
  type MotionStyle,
} from '../shared/types';
import {
  isValidAppsScriptWebAppUrl,
  normalizeAppsScriptWebAppUrl,
} from '../shared/scriptLogic';

interface AutomationSettingsPageProps {
  settings: AppSettings;
  dbPath: string;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
}

export function AutomationSettingsPage({
  settings,
  dbPath,
  onSaveSettings,
}: AutomationSettingsPageProps) {
  const [sheetsWebAppUrl, setSheetsWebAppUrl] = useState(settings.sheetsWebAppUrl);
  const [authorName, setAuthorName] = useState(settings.authorName);
  const [defaultLanguage, setDefaultLanguage] = useState(settings.defaultLanguage);
  const [defaultDuration, setDefaultDuration] = useState(settings.defaultDuration);
  const [defaultMotionStyle, setDefaultMotionStyle] = useState<MotionStyle>(
    settings.defaultMotionStyle
  );
  const [defaultCategory, setDefaultCategory] = useState<ContentCategory>(
    settings.defaultCategory
  );
  const [defaultAudience, setDefaultAudience] = useState(settings.defaultAudience);
  const [defaultTone, setDefaultTone] = useState(settings.defaultTone);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setSheetsWebAppUrl(settings.sheetsWebAppUrl);
    setAuthorName(settings.authorName);
    setDefaultLanguage(settings.defaultLanguage);
    setDefaultDuration(settings.defaultDuration);
    setDefaultMotionStyle(settings.defaultMotionStyle);
    setDefaultCategory(settings.defaultCategory);
    setDefaultAudience(settings.defaultAudience);
    setDefaultTone(settings.defaultTone);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(null);

    const trimmedUrl = sheetsWebAppUrl.trim();
    if (trimmedUrl && !isValidAppsScriptWebAppUrl(trimmedUrl)) {
      setErrorMsg(
        'Google Apps Script Web App URL must start with https://script.google.com/macros/s/ and end with /exec.'
      );
      return;
    }

    setSaving(true);
    try {
      await onSaveSettings({
        sheetsWebAppUrl: trimmedUrl ? normalizeAppsScriptWebAppUrl(trimmedUrl) : '',
        authorName: authorName.trim() || 'Team Member',
        defaultLanguage: defaultLanguage.trim() || 'Indonesian',
        defaultDuration: Math.max(15, Math.min(180, Math.round(Number(defaultDuration) || 60))),
        defaultMotionStyle,
        defaultCategory,
        defaultAudience: defaultAudience.trim() || 'Kreator digital & audiens muda Indonesia',
        defaultTone: defaultTone.trim() || 'Informatif, padat, dan menarik',
      });
      setSavedNotice(`Preferences saved to local SQLite database (${dbPath}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save preferences to local SQLite database.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Configure studio defaults saved directly in your local SQLite database (
          <span className="font-mono text-[var(--text-primary)]">{dbPath}</span>
          ) so preferences stay intact across restarts.
        </p>
      </div>

      <AnimatePresence initial={false}>
        {errorMsg && (
          <motion.div
            key="settings-error"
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

        {savedNotice && (
          <motion.div
            key="settings-saved"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            role="status"
            className="text-xs text-[var(--status-success)] bg-[var(--status-success-bg)] border border-[var(--status-success-border)] rounded-xl px-4 py-3"
          >
            {savedNotice}
          </motion.div>
        )}
      </AnimatePresence>

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-6 space-y-6">
        <div className="space-y-4">
          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            Creator Profile &amp; Optional Spreadsheet Sync
          </h3>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-webapp-url"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Google Apps Script Web App URL (Optional)
              </label>
              <input
                id="settings-webapp-url"
                type="text"
                value={sheetsWebAppUrl}
                onChange={(e) => setSheetsWebAppUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="input-field w-full px-3.5 py-2 text-sm font-mono rounded-lg"
              />
              <p className="text-xs text-[var(--text-muted)]">
                Saved in local SQLite. When set, every queued job mirrors automatically to your Google Spreadsheet <span className="font-mono text-[var(--text-primary)]">CONTENT_QUEUE</span>.
              </p>
            </div>
            <div className="space-y-1.5 max-w-md">
              <label
                htmlFor="settings-author"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Display Name (Optional, No Login Required)
              </label>
              <input
                id="settings-author"
                type="text"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="e.g., Andi / Team Creator"
                className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-5 border-t border-[var(--border-hairline)]">
          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            Default Studio Preferences
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-lang"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Default Language
              </label>
              <input
                id="settings-lang"
                type="text"
                value={defaultLanguage}
                onChange={(e) => setDefaultLanguage(e.target.value)}
                className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-duration"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Default Duration (seconds)
              </label>
              <input
                id="settings-duration"
                type="number"
                min={15}
                max={180}
                value={defaultDuration}
                onChange={(e) => setDefaultDuration(Number(e.target.value))}
                className="input-field w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-category"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Default Category
              </label>
              <select
                id="settings-category"
                value={defaultCategory}
                onChange={(e) => setDefaultCategory(e.target.value as ContentCategory)}
                className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
              >
                {CONTENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-style"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Default Motion Style
              </label>
              <select
                id="settings-style"
                value={defaultMotionStyle}
                onChange={(e) => setDefaultMotionStyle(e.target.value as MotionStyle)}
                className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
              >
                {MOTION_STYLES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-audience"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Default Target Audience
              </label>
              <input
                id="settings-audience"
                type="text"
                value={defaultAudience}
                onChange={(e) => setDefaultAudience(e.target.value)}
                className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-tone"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Default Tone
              </label>
              <input
                id="settings-tone"
                type="text"
                value={defaultTone}
                onChange={(e) => setDefaultTone(e.target.value)}
                className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-[var(--text-muted)] space-y-0.5">
            <p className="text-[var(--text-primary)] font-medium">
              Output Format: {settings.targetPlatform} · {settings.resolution} (9:16)
            </p>
            <p>
              Local Linux Worker Guard: Web app edits only{' '}
              <span className="font-mono font-medium text-[var(--status-warn)]">PENDING</span> rows and never overwrites worker-owned statuses.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="btn-press btn-brand inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
