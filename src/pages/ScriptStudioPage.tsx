import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Copy,
  Database,
  Download,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CONTENT_CATEGORIES,
  type NavPageId,
  type ScriptRecord,
} from '../shared/types';
import {
  generateUniqueContentId,
  toExportableScriptJson,
  validateScriptForQueue,
} from '../shared/scriptLogic';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ScriptStudioPageProps {
  scripts: ScriptRecord[];
  onEditScript: (script: ScriptRecord) => void;
  onDuplicateScript: (script: ScriptRecord) => void;
  onDeleteSavedScript: (contentId: string) => Promise<void>;
  onSaveToQueue: (script: ScriptRecord, isUpdate: boolean) => Promise<void>;
  onNavigate: (page: NavPageId) => void;
}

export function ScriptStudioPage({
  scripts,
  onEditScript,
  onDuplicateScript,
  onDeleteSavedScript,
  onSaveToQueue,
  onNavigate,
}: ScriptStudioPageProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(scripts[0]?.content_id || null);

  const [pendingQueueScript, setPendingQueueScript] = useState<ScriptRecord | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scripts.filter((s) => {
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.topic.toLowerCase().includes(q) ||
        s.content_id.toLowerCase().includes(q) ||
        s.youtube_title.toLowerCase().includes(q)
      );
    });
  }, [scripts, query, categoryFilter]);

  const selected = useMemo(
    () => filtered.find((s) => s.content_id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  const handleExportJson = (script: ScriptRecord) => {
    const json = JSON.stringify(toExportableScriptJson(script), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${script.content_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRequestQueuePush = (script: ScriptRecord) => {
    setErrorMsg(null);
    // Assign fresh unique ID if pushing from a starter template or already-queued row
    const prepared: ScriptRecord =
      script.source === 'template' || script.source === 'queue'
        ? {
            ...script,
            content_id: generateUniqueContentId('SCR'),
            created_at: new Date().toISOString(),
            synced_to_sheet: false,
          }
        : script;

    const check = validateScriptForQueue(prepared);
    if (!check.valid) {
      setErrorMsg(`Cannot save to queue: ${check.errors.join(' ')}`);
      return;
    }
    setPendingQueueScript(prepared);
  };

  const handleConfirmQueuePush = async () => {
    if (!pendingQueueScript) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onSaveToQueue(pendingQueueScript, false);
      setPendingQueueScript(null);
    } catch (err: any) {
      setPendingQueueScript(null);
      setErrorMsg(err?.message || 'Failed to save script to local SQLite queue.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteId) return;
    setBusy(true);
    try {
      await onDeleteSavedScript(pendingDeleteId);
      setPendingDeleteId(null);
    } finally {
      setBusy(false);
    }
  };

  const getSourceLabel = (script: ScriptRecord): string => {
    if (script.source === 'queue') return `Queued (${script.sheet_status || 'PENDING'})`;
    if (script.source === 'db') return 'Saved in DB';
    return 'Starter Template';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Script Library
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            All scripts saved permanently in your local SQLite database (
            <span className="font-mono text-[var(--text-primary)]">data/content_studio.db</span>
            ) plus reusable starter templates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('generator')}
          className="btn-press btn-primary px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          New Script with Gemini
        </button>
      </div>

      <AnimatePresence initial={false}>
        {errorMsg && (
          <motion.div
            key="library-error"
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
      </AnimatePresence>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            type="text"
            aria-label="Search scripts"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by topic, content ID, or YouTube title..."
            className="input-field w-full pl-10 pr-4 py-2.5 text-sm rounded-xl"
          />
        </div>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="input-field px-3.5 py-2.5 text-sm rounded-xl"
        >
          <option value="ALL">All Categories</option>
          {CONTENT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center space-y-2.5">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            No scripts match your search
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Clear your filter or generate a fresh YouTube Shorts script using Gemini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Script List */}
          <div className="xl:col-span-5 surface-card rounded-2xl overflow-hidden divide-y divide-[var(--border-hairline)]">
            {filtered.map((script) => {
              const isSelected = selected?.content_id === script.content_id;
              return (
                <button
                  key={`${script.source || 's'}-${script.content_id}`}
                  type="button"
                  onClick={() => setSelectedId(script.content_id)}
                  className={`w-full text-left p-4 transition-colors duration-150 space-y-1.5 ${
                    isSelected
                      ? 'bg-[var(--accent-brand-soft)]'
                      : 'hover:bg-[var(--bg-subtle)]/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-[var(--accent-brand)]">
                      {script.content_id}
                    </span>
                    <span
                      className={
                        script.source === 'queue'
                          ? 'text-[var(--status-success)] font-medium'
                          : script.source === 'db'
                            ? 'text-[var(--accent-brand)] font-medium'
                            : 'text-[var(--text-muted)]'
                      }
                    >
                      {getSourceLabel(script)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)] line-clamp-2">
                    {script.topic}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {script.category} · {script.motion_style} ·{' '}
                    <span className="font-mono tabular-nums">{script.duration}s</span> ·{' '}
                    <span className="font-mono tabular-nums">{script.scenes.length} scenes</span>
                  </p>
                </button>
              );
            })}
          </div>

          {/* Selected Script Preview */}
          {selected && (
            <div className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
                <div className="space-y-1 min-w-0">
                  <p className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    {selected.content_id} · {selected.language} · {selected.duration}s
                  </p>
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    {selected.topic}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Status: {getSourceLabel(selected)} · Motion: {selected.motion_style}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditScript(selected)}
                    className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
                    <span>Open in Editor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onDuplicateScript({
                        ...selected,
                        content_id: generateUniqueContentId('SCR'),
                        synced_to_sheet: false,
                        synced_at: undefined,
                        source: 'db',
                      })
                    }
                    className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Export ${selected.content_id} JSON`}
                    onClick={() => handleExportJson(selected)}
                    className="btn-press btn-secondary p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  {selected.source === 'db' && (
                    <button
                      type="button"
                      aria-label={`Delete saved script ${selected.content_id}`}
                      onClick={() => setPendingDeleteId(selected.content_id)}
                      className="btn-press btn-secondary p-1.5 text-[var(--text-muted)] hover:text-[var(--status-error)] rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[var(--text-muted)]">Hook</p>
                <p className="text-sm font-medium text-[var(--accent-brand)] leading-relaxed">
                  {selected.hook}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[var(--text-muted)]">Narration</p>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {selected.narration}
                </p>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--border-hairline)]">
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  Storyboard ({selected.scenes.length} scenes)
                </p>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {selected.scenes.map((scene) => (
                    <div key={scene.scene_id} className="py-2.5 flex items-start gap-3 text-xs">
                      <span className="font-mono tabular-nums font-medium text-[var(--accent-brand)] shrink-0 w-16">
                        {scene.start_time}s–{scene.end_time}s
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {scene.main_text}
                        </p>
                        <p className="text-[var(--text-secondary)]">{scene.narration}</p>
                        <p className="text-[var(--text-muted)]">
                          {scene.animation_style} · {scene.transition}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--text-muted)] truncate max-w-md">
                  YouTube Title:{' '}
                  <span className="text-[var(--text-primary)] font-medium">
                    {selected.youtube_title}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => handleRequestQueuePush(selected)}
                  className="btn-press btn-brand inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  <Database className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
                  <span>Save to Production Queue</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingQueueScript)}
        title={`Save "${pendingQueueScript?.content_id}" to Local Queue?`}
        description="This inserts the validated script, complete storyboard JSON, and YouTube metadata into your local SQLite production_queue table with status PENDING."
        details={
          pendingQueueScript
            ? [
                'Database: SQLite (data/content_studio.db)',
                `Topic: ${pendingQueueScript.topic}`,
                `Duration: ${pendingQueueScript.duration}s (${pendingQueueScript.scenes.length} scenes)`,
              ]
            : []
        }
        confirmLabel="Confirm & Save to Queue"
        busy={busy}
        onConfirm={handleConfirmQueuePush}
        onCancel={() => setPendingQueueScript(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteId)}
        title={`Delete saved script "${pendingDeleteId}"?`}
        description="This removes the script from the local SQLite scripts table. Queued jobs already inside production_queue are not affected."
        confirmLabel="Delete Script"
        destructive
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}
