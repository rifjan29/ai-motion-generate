import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  Film,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CONTENT_CATEGORIES,
  MOTION_STYLES,
  type AppSettings,
  type ContentCategory,
  type LocalDbInfo,
  type MotionStyle,
  type ScriptRecord,
  type StoryboardScene,
} from '../shared/types';
import {
  calculateStoryboardDuration,
  generateUniqueContentId,
  rebalanceSceneTimings,
  toExportableScriptJson,
  validateScriptForQueue,
} from '../shared/scriptLogic';
import { studioApi } from '../lib/api';
import { copyTextToClipboard } from '../lib/clipboard';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AnimatedIconSwap } from '../components/AnimatedIconSwap';
import { VerticalStagePreview } from '../components/VerticalStagePreview';

interface ContentGeneratorPageProps {
  settings: AppSettings;
  activeScript: ScriptRecord | null;
  editingQueueContentId: string | null;
  onSaveDraft: (script: ScriptRecord) => Promise<ScriptRecord>;
  onScriptGenerated: (script: ScriptRecord, info: LocalDbInfo) => void;
  onSaveToQueue: (script: ScriptRecord, isUpdatingExistingRow: boolean) => Promise<void>;
  onCancelQueueEdit: () => void;
}

type PreviewTab = 'editor' | 'preview' | 'json';

function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ContentGeneratorPage({
  settings,
  activeScript,
  editingQueueContentId,
  onSaveDraft,
  onScriptGenerated,
  onSaveToQueue,
  onCancelQueueEdit,
}: ContentGeneratorPageProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const [draft, setDraft] = useState<ScriptRecord | null>(activeScript);
  const [activeTab, setActiveTab] = useState<PreviewTab>('preview');
  const [selectedSceneIndex, setSelectedSceneIndex] = useState<number>(0);

  const [generating, setGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [regeneratingSceneId, setRegeneratingSceneId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const [confirmQueueOpen, setConfirmQueueOpen] = useState(false);
  const [pushingToQueue, setPushingToQueue] = useState(false);

  useEffect(() => {
    if (activeScript) {
      setDraft(activeScript);
      setTitle(activeScript.topic);
      setDescription(activeScript.youtube_description || activeScript.hook || '');
      setSelectedSceneIndex(0);
      setFormError(null);
    } else {
      setDraft(null);
      setTitle('');
      setDescription('');
      setSelectedSceneIndex(0);
      setFormError(null);
      setStatusNotice(null);
    }
  }, [activeScript]);

  const validation = useMemo(() => {
    if (!draft) return null;
    return validateScriptForQueue(draft);
  }, [draft]);

  const totalSceneDuration = useMemo(
    () => (draft ? calculateStoryboardDuration(draft.scenes) : 0),
    [draft]
  );

  const exportableJson = useMemo(() => {
    if (!draft) return '';
    return JSON.stringify(toExportableScriptJson(draft), null, 2);
  }, [draft]);

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);
    setStatusNotice(null);

    if (title.trim().length < 3) {
      setFormError('Enter a video title (at least 3 characters) before generating.');
      return;
    }

    setGenerating(true);
    try {
      const res = await studioApi.generateScript({
        title: title.trim(),
        description: description.trim() || undefined,
        createdBy: settings.authorName || 'Team Member',
      });
      setDraft(res.script);
      setSelectedSceneIndex(0);
      onScriptGenerated(res.script, res.info);
      setActiveTab('preview');
      setStatusNotice(
        `AI generated & saved ${res.script.scenes.length} scenes (${res.script.duration}s · ${res.script.category} · ${res.script.motion_style}) to local SQLite DB. Preview and edit anything below before queueing.`
      );
    } catch (err: any) {
      setFormError(
        err?.message || 'Gemini failed to generate script. Please check your configuration and retry.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraftToDb = async () => {
    if (!draft) return;
    setFormError(null);
    setSavingDraft(true);
    try {
      const saved = await onSaveDraft({
        ...draft,
        updated_at: new Date().toISOString(),
      });
      setDraft(saved);
      setStatusNotice(
        `Saved "${saved.content_id}" to local SQLite database (data/content_studio.db).`
      );
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save draft to local SQLite database.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleOpenQueueConfirm = () => {
    setFormError(null);
    setStatusNotice(null);
    if (!draft) return;

    const check = validateScriptForQueue(draft);
    if (!check.valid) {
      setFormError(`Fix before saving to production queue: ${check.errors.join(' ')}`);
      return;
    }

    setConfirmQueueOpen(true);
  };

  const handleConfirmSaveToQueue = async () => {
    if (!draft) return;
    setPushingToQueue(true);
    setFormError(null);
    try {
      const isUpdate = Boolean(editingQueueContentId && editingQueueContentId === draft.content_id);
      await onSaveToQueue(draft, isUpdate);
      setDraft((prev) =>
        prev ? { ...prev, synced_to_sheet: true, synced_at: new Date().toISOString(), source: 'queue' } : prev
      );
      setConfirmQueueOpen(false);
      setStatusNotice(
        isUpdate
          ? `Updated PENDING row "${draft.content_id}" in local SQLite production_queue.`
          : `Saved "${draft.content_id}" to local SQLite production_queue with status PENDING.`
      );
    } catch (err: any) {
      setConfirmQueueOpen(false);
      setFormError(err?.message || 'Failed to save script to local production queue.');
    } finally {
      setPushingToQueue(false);
    }
  };

  const updateDraftField = <K extends keyof ScriptRecord>(key: K, value: ScriptRecord[K]) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateScene = (index: number, patch: Partial<StoryboardScene>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextScenes = prev.scenes.map((scene, idx) =>
        idx === index ? { ...scene, ...patch } : scene
      );
      return { ...prev, scenes: nextScenes };
    });
  };

  const handleAutoBalanceScenes = () => {
    if (!draft) return;
    const balanced = rebalanceSceneTimings(draft.scenes, draft.duration);
    setDraft({ ...draft, scenes: balanced });
    setStatusNotice(`Rebalanced ${balanced.length} scenes to match ${draft.duration}s exactly.`);
  };

  const handleAddScene = () => {
    if (!draft) return;
    const newScene: StoryboardScene = {
      scene_id: draft.scenes.length + 1,
      start_time: draft.duration,
      end_time: draft.duration + 8,
      narration: 'Tambahkan narasi adegan baru di sini.',
      main_text: 'TEKS UTAMA',
      supporting_text: 'Teks pendukung singkat',
      visual_description: 'Clean 3D motion graphics frame matching the video theme.',
      animation_style: draft.motion_style,
      transition: 'Slide Left',
      background: 'Studio slate #0D1015',
      sound_effect: 'Soft whoosh',
    };
    const balanced = rebalanceSceneTimings([...draft.scenes, newScene], draft.duration);
    setDraft({ ...draft, scenes: balanced });
    setSelectedSceneIndex(balanced.length - 1);
  };

  const handleDeleteScene = (index: number) => {
    if (!draft || draft.scenes.length <= 1) return;
    const remaining = draft.scenes.filter((_, idx) => idx !== index);
    const balanced = rebalanceSceneTimings(remaining, draft.duration);
    setDraft({ ...draft, scenes: balanced });
    setSelectedSceneIndex((curr) => Math.min(curr, balanced.length - 1));
  };

  const handleMoveScene = (index: number, direction: -1 | 1) => {
    if (!draft) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= draft.scenes.length) return;
    const copy = [...draft.scenes];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const balanced = rebalanceSceneTimings(copy, draft.duration);
    setDraft({ ...draft, scenes: balanced });
    setSelectedSceneIndex(targetIdx);
  };

  const handleRegenerateScene = async (index: number) => {
    if (!draft) return;
    const scene = draft.scenes[index];
    if (!scene) return;
    setRegeneratingSceneId(scene.scene_id);
    setFormError(null);
    try {
      const res = await studioApi.regenerateScene({
        topic: draft.topic,
        language: draft.language,
        motionStyle: draft.motion_style,
        scene,
      });
      updateScene(index, res.scene);
      setStatusNotice(`Regenerated Scene #${scene.scene_id} with Gemini.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to regenerate scene.');
    } finally {
      setRegeneratingSceneId(null);
    }
  };

  const handleCopyJson = async () => {
    if (!exportableJson) return;
    const copied = await copyTextToClipboard(exportableJson);
    if (copied) {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    }
  };

  const handleDownloadJson = () => {
    if (!draft || !exportableJson) return;
    const blob = new Blob([exportableJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.content_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTimelineJump = (idx: number) => {
    setSelectedSceneIndex(idx);
    if (activeTab === 'editor') {
      const el = document.getElementById(`storyboard-scene-${idx}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const isEditingQueueRow = Boolean(
    editingQueueContentId && draft && editingQueueContentId === draft.content_id
  );

  return (
    <div className="space-y-6">
      {/* Studio Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
            {isEditingQueueRow
              ? `Editing Queued Script (${editingQueueContentId})`
              : 'Script & Storyboard Studio'}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Enter a video title and short description — AI generates the entire script, motion style, storyboard, and YouTube metadata and saves automatically to your local SQLite database.
          </p>
        </div>

        {isEditingQueueRow && (
          <button
            type="button"
            onClick={onCancelQueueEdit}
            className="btn-press btn-secondary px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            Exit Queue Edit Mode
          </button>
        )}
      </div>

      {/* Inline Feedback */}
      <AnimatePresence initial={false}>
        {formError && (
          <motion.div
            key="gen-form-error"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            role="alert"
            className="text-xs text-[var(--status-error)] bg-[var(--status-error-bg)] border border-[var(--status-error-border)] rounded-xl px-4 py-3 flex items-center justify-between gap-3"
          >
            <span>{formError}</span>
          </motion.div>
        )}

        {statusNotice && (
          <motion.div
            key={`gen-status-${statusNotice}`}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            role="status"
            className="text-xs text-[var(--status-success)] bg-[var(--status-success-bg)] border border-[var(--status-success-border)] rounded-xl px-4 py-3"
          >
            {statusNotice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Simple 2-Field Brief Composer (Title + Description Only) */}
      <form onSubmit={handleGenerate} className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="gen-title" className="block text-xs font-medium text-[var(--text-secondary)]">
              Video Title
            </label>
            <input
              id="gen-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Pengenalan Kamera: Cara Kerja Lensa, Sensor, dan Segitiga Eksposur dalam 3D"
              className="input-field w-full px-3.5 py-2.5 text-sm font-medium rounded-xl"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="gen-description" className="block text-xs font-medium text-[var(--text-secondary)]">
              Description / Brief
            </label>
            <textarea
              id="gen-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what the video should cover, visual style, or language (optional — AI handles category, motion style, duration, narration, and all scenes automatically)"
              className="input-field w-full px-3.5 py-2.5 text-sm rounded-xl leading-relaxed"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
          <p className="text-xs text-[var(--text-muted)]">
            AI auto-fills category, motion style, language, duration, storyboard scenes &amp; YouTube metadata · Preview &amp; edit before submitting
          </p>
          <div className="flex items-center gap-2.5">
            {draft && (
              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={generating}
                className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  strokeWidth={1.5}
                  className={`w-3.5 h-3.5 -ml-0.5 ${generating ? 'animate-spin' : ''}`}
                />
                <span>Regenerate</span>
              </button>
            )}
            <button
              type="submit"
              disabled={generating}
              className={`btn-press inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60 ${
                draft ? 'btn-primary' : 'btn-brand'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
              <span>{generating ? 'Generating Everything...' : 'Generate All with AI'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Main Storyboard & Preview Workbench */}
      {draft ? (
        <div className="surface-card rounded-2xl overflow-hidden">
          {/* Workbench Toolbar */}
          <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3.5">
              {/* Concentric Mode Switcher: outer 12px (rounded-xl) = inner 8px (rounded-lg) + 4px (p-1) */}
              <div className="surface-recessed inline-flex items-center p-1 rounded-xl gap-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg whitespace-nowrap ${
                    activeTab === 'preview'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[0_1px_2px_rgba(17,21,28,0.08)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
                      : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" strokeWidth={activeTab === 'preview' ? 2 : 1.5} />
                  <span>9:16 Stage Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('editor')}
                  className={`btn-press px-3 py-1.5 text-xs rounded-lg whitespace-nowrap ${
                    activeTab === 'editor'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[0_1px_2px_rgba(17,21,28,0.08)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
                      : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                  }`}
                >
                  Edit Script &amp; Storyboard
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('json')}
                  className={`btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg whitespace-nowrap ${
                    activeTab === 'json'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[0_1px_2px_rgba(17,21,28,0.08)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
                      : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" strokeWidth={activeTab === 'json' ? 2 : 1.5} />
                  <span>JSON</span>
                </button>
              </div>

              <div className="text-xs text-[var(--text-muted)] flex items-center gap-2 font-mono tabular-nums">
                <span className="text-[var(--text-secondary)]">{draft.content_id}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    totalSceneDuration === draft.duration
                      ? 'text-[var(--status-success)] font-medium'
                      : 'text-[var(--status-error)] font-medium'
                  }
                >
                  {totalSceneDuration}s / {draft.duration}s
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isEditingQueueRow && (
                <button
                  type="button"
                  onClick={() => updateDraftField('content_id', generateUniqueContentId('SCR'))}
                  className="btn-press btn-secondary px-3 py-2 text-xs font-medium text-[var(--text-secondary)] rounded-lg whitespace-nowrap shrink-0"
                >
                  New ID
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveDraftToDb}
                disabled={savingDraft}
                className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
                <span>{savingDraft ? 'Saving...' : 'Save Draft'}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenQueueConfirm}
                className="btn-press btn-brand inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Database className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
                <span>{isEditingQueueRow ? 'Update Queue Row' : 'Save to Production Queue'}</span>
              </button>
            </div>
          </div>

          {/* Interactive Proportional Scene Timeline Strip */}
          <div className="px-4 sm:px-5 py-3 bg-[var(--bg-subtle)]/75 border-b border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text-secondary)]">
                Scene Pacing Timeline ({draft.scenes.length} scenes)
              </span>
              <span className="font-mono tabular-nums">
                00:00 — {formatShortTime(draft.duration)}
              </span>
            </div>
            <div className="flex items-stretch gap-1 w-full overflow-x-auto pb-0.5">
              {draft.scenes.map((scene, idx) => {
                const dur = Math.max(1, scene.end_time - scene.start_time);
                const isActive = selectedSceneIndex === idx;
                return (
                  <button
                    key={`timeline-${scene.scene_id}-${idx}`}
                    type="button"
                    style={{ flexGrow: dur, flexBasis: '0%' }}
                    onClick={() => handleTimelineJump(idx)}
                    title={`Scene ${idx + 1}: ${scene.main_text} (${scene.start_time}s–${scene.end_time}s)`}
                    className={`btn-press min-w-[78px] text-left px-2.5 py-2 rounded-lg border transition-colors ${
                      isActive
                        ? 'bg-[var(--bg-surface)] border-[var(--accent-brand)] shadow-[0_1px_2px_rgba(29,78,216,0.12)]'
                        : 'bg-[var(--bg-surface)]/70 border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-[10.5px] tabular-nums">
                      <span
                        className={
                          isActive
                            ? 'font-semibold text-[var(--accent-brand)]'
                            : 'text-[var(--text-muted)]'
                        }
                      >
                        S{idx + 1}
                      </span>
                      <span className="text-[var(--text-muted)]">{dur}s</span>
                    </div>
                    <p className="text-[11px] font-medium text-[var(--text-primary)] truncate mt-0.5">
                      {scene.main_text}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration Mismatch Helper */}
          {validation && !validation.valid && (
            <div className="px-5 py-3 bg-[var(--status-warn-bg)] border-b border-[var(--status-warn-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--status-warn)]">
              <span className="font-medium">{validation.errors[0]}</span>
              {totalSceneDuration !== draft.duration && (
                <button
                  type="button"
                  onClick={handleAutoBalanceScenes}
                  className="btn-press px-3 py-1.5 font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg whitespace-nowrap shrink-0"
                >
                  Auto-Balance to {draft.duration}s
                </button>
              )}
            </div>
          )}

          {/* TAB 1: FULL STORYBOARD EDITOR */}
          {activeTab === 'editor' && (
            <div className="p-5 sm:p-6 space-y-7">
              {/* Editable AI-Generated Video Settings */}
              <div className="space-y-3.5 pb-6 border-b border-[var(--border-hairline)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      AI-Generated Video Details
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Automatically filled from your title &amp; description — adjust any setting before submitting.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                  <div className="lg:col-span-6 space-y-1">
                    <label htmlFor="edit-topic" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Topic / Title
                    </label>
                    <input
                      id="edit-topic"
                      type="text"
                      value={draft.topic}
                      onChange={(e) => updateDraftField('topic', e.target.value)}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm font-medium rounded-lg"
                    />
                  </div>

                  <div className="lg:col-span-3 space-y-1">
                    <label htmlFor="edit-category" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Category
                    </label>
                    <select
                      id="edit-category"
                      value={draft.category}
                      onChange={(e) => updateDraftField('category', e.target.value as ContentCategory)}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm rounded-lg"
                    >
                      {CONTENT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-3 space-y-1">
                    <label htmlFor="edit-style" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Motion Style
                    </label>
                    <select
                      id="edit-style"
                      value={draft.motion_style}
                      onChange={(e) => updateDraftField('motion_style', e.target.value as MotionStyle)}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm rounded-lg"
                    >
                      {MOTION_STYLES.map((style) => (
                        <option key={style} value={style}>
                          {style}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                  <div className="lg:col-span-3 space-y-1">
                    <label htmlFor="edit-language" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Language
                    </label>
                    <input
                      id="edit-language"
                      type="text"
                      value={draft.language}
                      onChange={(e) => updateDraftField('language', e.target.value)}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm rounded-lg"
                    />
                  </div>

                  <div className="lg:col-span-2 space-y-1">
                    <label htmlFor="edit-duration" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Duration (s)
                    </label>
                    <input
                      id="edit-duration"
                      type="number"
                      min={15}
                      max={180}
                      value={draft.duration}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                duration: raw,
                                scenes:
                                  raw >= 15 && raw <= 180
                                    ? rebalanceSceneTimings(prev.scenes, Math.round(raw))
                                    : prev.scenes,
                              }
                            : prev
                        );
                      }}
                      onBlur={() => {
                        setDraft((prev) => {
                          if (!prev) return prev;
                          const clamped = Math.max(
                            15,
                            Math.min(180, Math.round(Number(prev.duration) || 60))
                          );
                          return {
                            ...prev,
                            duration: clamped,
                            scenes: rebalanceSceneTimings(prev.scenes, clamped),
                          };
                        });
                      }}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-lg"
                    />
                  </div>

                  <div className="lg:col-span-4 space-y-1">
                    <label htmlFor="edit-audience" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Target Audience
                    </label>
                    <input
                      id="edit-audience"
                      type="text"
                      value={draft.target_audience}
                      onChange={(e) => updateDraftField('target_audience', e.target.value)}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm rounded-lg"
                    />
                  </div>

                  <div className="lg:col-span-3 space-y-1">
                    <label htmlFor="edit-tone" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Tone
                    </label>
                    <input
                      id="edit-tone"
                      type="text"
                      value={draft.tone}
                      onChange={(e) => updateDraftField('tone', e.target.value)}
                      className="input-field w-full px-3 py-2 text-xs sm:text-sm rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Hook & Full Narration */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label htmlFor="edit-hook" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Opening Hook (0–3s)
                  </label>
                  <textarea
                    id="edit-hook"
                    rows={3}
                    value={draft.hook}
                    onChange={(e) => updateDraftField('hook', e.target.value)}
                    className="input-field w-full px-3.5 py-2.5 text-sm rounded-xl leading-relaxed"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="edit-narration" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Full Voiceover Narration
                  </label>
                  <textarea
                    id="edit-narration"
                    rows={3}
                    value={draft.narration}
                    onChange={(e) => updateDraftField('narration', e.target.value)}
                    className="input-field w-full px-3.5 py-2.5 text-sm rounded-xl leading-relaxed"
                  />
                </div>
              </div>

              {/* Scene-by-Scene Storyboard */}
              <div className="space-y-4 pt-5 border-t border-[var(--border-hairline)]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Scene-by-Scene Storyboard ({draft.scenes.length} scenes)
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Scene timings must sum to exactly{' '}
                      <span className="font-mono text-[var(--text-primary)]">{draft.duration}s</span>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAutoBalanceScenes}
                      className="btn-press btn-secondary px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                    >
                      Auto-Balance Timings
                    </button>
                    <button
                      type="button"
                      onClick={handleAddScene}
                      className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--accent-brand)] bg-[var(--accent-brand-soft)] border border-[var(--accent-brand-ring)] rounded-lg whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
                      <span>Add Scene</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {draft.scenes.map((scene, idx) => {
                    const isFocused = selectedSceneIndex === idx;
                    return (
                      <div
                        id={`storyboard-scene-${idx}`}
                        key={`${scene.scene_id}-${idx}`}
                        onClick={() => setSelectedSceneIndex(idx)}
                        className={`py-5 first:pt-3 space-y-3.5 transition-colors duration-150 ${
                          isFocused ? 'bg-[var(--accent-brand-soft)]/40 -mx-5 sm:-mx-6 px-5 sm:px-6' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 text-xs">
                            <span className="font-mono font-semibold text-[var(--accent-brand)]">
                              Scene {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="text-[var(--text-muted)]" aria-hidden="true">
                              ·
                            </span>
                            <div className="flex items-center gap-1.5 font-mono tabular-nums text-[var(--text-secondary)]">
                              <input
                                type="number"
                                min={0}
                                max={draft.duration}
                                aria-label={`Scene ${idx + 1} start time`}
                                value={scene.start_time}
                                onChange={(e) =>
                                  updateScene(idx, { start_time: Number(e.target.value) })
                                }
                                className="input-field w-14 px-2 py-1 text-xs rounded-md text-center"
                              />
                              <span>s –</span>
                              <input
                                type="number"
                                min={1}
                                max={draft.duration}
                                aria-label={`Scene ${idx + 1} end time`}
                                value={scene.end_time}
                                onChange={(e) =>
                                  updateScene(idx, { end_time: Number(e.target.value) })
                                }
                                className="input-field w-14 px-2 py-1 text-xs rounded-md text-center"
                              />
                              <span className="text-[var(--text-muted)]">
                                s ({Math.max(0, scene.end_time - scene.start_time)}s)
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleRegenerateScene(idx)}
                              disabled={regeneratingSceneId === scene.scene_id}
                              className="btn-press btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap"
                            >
                              <RefreshCw
                                strokeWidth={1.5}
                                className={`w-3 h-3 ${
                                  regeneratingSceneId === scene.scene_id ? 'animate-spin' : ''
                                }`}
                              />
                              <span>Regenerate</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Move scene ${idx + 1} up`}
                              onClick={() => handleMoveScene(idx, -1)}
                              disabled={idx === 0}
                              className="btn-press p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 rounded-md"
                            >
                              <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move scene ${idx + 1} down`}
                              onClick={() => handleMoveScene(idx, 1)}
                              disabled={idx === draft.scenes.length - 1}
                              className="btn-press p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 rounded-md"
                            >
                              <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete scene ${idx + 1}`}
                              onClick={() => handleDeleteScene(idx)}
                              disabled={draft.scenes.length <= 1}
                              className="btn-press p-1.5 text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          <div className="lg:col-span-2 space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Narration
                            </label>
                            <textarea
                              rows={2}
                              value={scene.narration}
                              onChange={(e) => updateScene(idx, { narration: e.target.value })}
                              className="input-field w-full px-3 py-2 text-xs rounded-lg leading-relaxed"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Main On-Screen Text
                            </label>
                            <input
                              type="text"
                              value={scene.main_text}
                              onChange={(e) => updateScene(idx, { main_text: e.target.value })}
                              className="input-field w-full px-3 py-2 text-xs font-semibold rounded-lg"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Supporting Text
                            </label>
                            <input
                              type="text"
                              value={scene.supporting_text}
                              onChange={(e) =>
                                updateScene(idx, { supporting_text: e.target.value })
                              }
                              className="input-field w-full px-3 py-2 text-xs rounded-lg"
                            />
                          </div>
                          <div className="lg:col-span-2 space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Visual Direction &amp; 3D Asset Description
                            </label>
                            <input
                              type="text"
                              value={scene.visual_description}
                              onChange={(e) =>
                                updateScene(idx, { visual_description: e.target.value })
                              }
                              className="input-field w-full px-3 py-2 text-xs rounded-lg"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Animation Style
                            </label>
                            <input
                              type="text"
                              value={scene.animation_style}
                              onChange={(e) =>
                                updateScene(idx, { animation_style: e.target.value })
                              }
                              className="input-field w-full px-3 py-2 text-xs rounded-lg"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Transition
                            </label>
                            <input
                              type="text"
                              value={scene.transition}
                              onChange={(e) => updateScene(idx, { transition: e.target.value })}
                              className="input-field w-full px-3 py-2 text-xs rounded-lg"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Background &amp; Sound Effect
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                aria-label={`Scene ${idx + 1} background`}
                                value={scene.background}
                                onChange={(e) => updateScene(idx, { background: e.target.value })}
                                placeholder="Background"
                                className="input-field w-full px-2.5 py-2 text-xs rounded-lg"
                              />
                              <input
                                type="text"
                                aria-label={`Scene ${idx + 1} sound effect`}
                                value={scene.sound_effect}
                                onChange={(e) => updateScene(idx, { sound_effect: e.target.value })}
                                placeholder="SFX"
                                className="input-field w-full px-2.5 py-2 text-xs rounded-lg"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* YouTube Metadata & Thumbnail Concept */}
              <div className="space-y-4 pt-5 border-t border-[var(--border-hairline)]">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  YouTube Metadata &amp; Thumbnail Concept
                </h3>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="yt-title" className="block text-xs font-medium text-[var(--text-secondary)]">
                      YouTube Title
                    </label>
                    <input
                      id="yt-title"
                      type="text"
                      value={draft.youtube_title}
                      onChange={(e) => updateDraftField('youtube_title', e.target.value)}
                      className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="yt-tags" className="block text-xs font-medium text-[var(--text-secondary)]">
                      YouTube Tags (comma-separated)
                    </label>
                    <input
                      id="yt-tags"
                      type="text"
                      value={draft.youtube_tags.join(', ')}
                      onChange={(e) =>
                        updateDraftField(
                          'youtube_tags',
                          e.target.value
                            .split(',')
                            .map((t) => t.trim())
                            .filter(Boolean)
                        )
                      }
                      className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="yt-desc" className="block text-xs font-medium text-[var(--text-secondary)]">
                      YouTube Description
                    </label>
                    <textarea
                      id="yt-desc"
                      rows={3}
                      value={draft.youtube_description}
                      onChange={(e) => updateDraftField('youtube_description', e.target.value)}
                      className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="yt-thumb" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Thumbnail Prompt
                    </label>
                    <textarea
                      id="yt-thumb"
                      rows={3}
                      value={draft.thumbnail_prompt}
                      onChange={(e) => updateDraftField('thumbnail_prompt', e.target.value)}
                      className="input-field w-full px-3.5 py-2 text-sm rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INTERACTIVE 9:16 VERTICAL STAGE PREVIEW */}
          {activeTab === 'preview' && (
            <div className="p-5 sm:p-7">
              <VerticalStagePreview
                script={draft}
                selectedIndex={selectedSceneIndex}
                onSelectIndex={setSelectedSceneIndex}
                onEditClick={() => setActiveTab('editor')}
              />
            </div>
          )}

          {/* TAB 3: EXACT JSON PREVIEW */}
          {activeTab === 'json' && (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Validated output JSON matching the local Linux renderer contract.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    <AnimatedIconSwap activeKey={copiedJson ? 'copied' : 'copy'}>
                      {copiedJson ? (
                        <Check
                          className="w-3.5 h-3.5 text-[var(--status-success)]"
                          strokeWidth={2}
                        />
                      ) : (
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </AnimatedIconSwap>
                    <span>{copiedJson ? 'Copied' : 'Copy JSON'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
                    <span>Export JSON</span>
                  </button>
                </div>
              </div>
              <pre className="p-4 text-xs font-mono text-[var(--text-secondary)] surface-recessed rounded-xl overflow-x-auto max-h-[540px] whitespace-pre-wrap break-words leading-relaxed">
                {exportableJson}
              </pre>
            </div>
          )}
        </div>
      ) : (
        <div className="surface-card rounded-2xl p-12 text-center space-y-3">
          <Sparkles className="w-7 h-7 text-[var(--accent-brand)] mx-auto" strokeWidth={1.5} />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Enter a video title &amp; short description above
          </p>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
            AI will automatically choose the category, motion style, language, duration, storyboard scenes, and YouTube metadata — saved locally in SQLite so you can preview and edit before submitting to your Linux production queue.
          </p>
        </div>
      )}

      {/* Confirmation Dialog Before Writing to Local SQLite Production Queue */}
      <ConfirmDialog
        open={confirmQueueOpen}
        title={
          isEditingQueueRow
            ? `Update "${draft?.content_id}" in Local Queue?`
            : `Save "${draft?.content_id}" to Local Production Queue?`
        }
        description={
          isEditingQueueRow
            ? 'This updates the script and storyboard columns for this PENDING job in your local SQLite database without touching worker status columns.'
            : 'This saves the validated script and storyboard JSON into your local SQLite production_queue table with status PENDING so your local Linux renderer can pick it up.'
        }
        details={
          draft
            ? [
                'Database: SQLite (data/content_studio.db)',
                settings.sheetsWebAppUrl
                  ? `Google Sheet Mirror: ${settings.spreadsheetTitle || 'Connected Spreadsheet'} (CONTENT_QUEUE)`
                  : 'Table: production_queue (status: PENDING)',
                `Content ID: ${draft.content_id}`,
                `Topic: ${draft.topic}`,
                `Duration: ${draft.duration}s across ${draft.scenes.length} scenes`,
              ]
            : []
        }
        confirmLabel={isEditingQueueRow ? 'Confirm Update' : 'Confirm & Save to Queue'}
        busy={pushingToQueue}
        onConfirm={handleConfirmSaveToQueue}
        onCancel={() => setConfirmQueueOpen(false)}
      />
    </div>
  );
}
