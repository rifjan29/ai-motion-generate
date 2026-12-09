import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Pause, Pencil, Play, Volume2 } from 'lucide-react';
import type { ScriptRecord, StoryboardScene } from '../shared/types';

interface VerticalStagePreviewProps {
  script: ScriptRecord;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onEditClick?: () => void;
}

function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VerticalStagePreview({
  script,
  selectedIndex,
  onSelectIndex,
  onEditClick,
}: VerticalStagePreviewProps) {
  const [playing, setPlaying] = useState(false);

  const safeIndex = Math.min(Math.max(0, selectedIndex), Math.max(0, script.scenes.length - 1));
  const activeScene: StoryboardScene | undefined = script.scenes[safeIndex];

  // Auto-advance scenes when walkthrough playback is toggled on (capped to pleasant 2.8s preview beat)
  useEffect(() => {
    if (!playing || script.scenes.length <= 1) return;
    const timer = window.setTimeout(() => {
      if (safeIndex + 1 < script.scenes.length) {
        onSelectIndex(safeIndex + 1);
      } else {
        setPlaying(false);
        onSelectIndex(0);
      }
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [playing, safeIndex, script.scenes.length, onSelectIndex]);

  if (!activeScene) return null;

  const sceneDuration = Math.max(1, activeScene.end_time - activeScene.start_time);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Column: Realistic 9:16 Vertical Shorts Monitor */}
      <div className="lg:col-span-5 flex flex-col items-center space-y-4">
        <div
          aria-label="9:16 vertical video preview monitor"
          className="relative w-full max-w-[300px] aspect-[9/16] rounded-[28px] bg-[#0D1117] text-[#F8FAFC] p-5 flex flex-col justify-between overflow-hidden shadow-[0_0_0_1px_rgba(17,21,28,0.16),0_20px_48px_-16px_rgba(17,21,28,0.45)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.1),0_24px_56px_-16px_rgba(0,0,0,0.85)]"
        >
          {/* Subtle architectural lighting gradient */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_22%,rgba(59,130,246,0.22),transparent_58%),linear-gradient(180deg,rgba(15,23,42,0.1)_0%,rgba(11,15,20,0.88)_100%)]"
          />

          {/* Top Monitor Bar */}
          <div className="relative z-10 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#94A3B8]">
            <span>
              Scene {safeIndex + 1}/{script.scenes.length}
            </span>
            <span>
              {formatTimecode(activeScene.start_time)} — {formatTimecode(activeScene.end_time)}
            </span>
          </div>

          {/* Center Kinetic On-Screen Typography */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-2 py-6">
            <AnimatePresence initial={false} mode="wait">
              <motion.div
                key={`${script.content_id}-${safeIndex}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-3 w-full"
              >
                <p className="text-[11px] font-mono text-[#60A5FA] tracking-wide">
                  {activeScene.animation_style} · {activeScene.transition}
                </p>
                <h4 className="font-display text-2xl font-bold tracking-tight text-white leading-tight">
                  {activeScene.main_text}
                </h4>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  {activeScene.supporting_text}
                </p>
                <div className="pt-3 border-t border-white/10">
                  <p className="text-[11px] text-[#94A3B8] leading-relaxed line-clamp-3">
                    {activeScene.visual_description}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Voiceover Subtitle Overlay */}
          <div className="relative z-10 space-y-2.5">
            <div className="rounded-xl bg-black/55 backdrop-blur-sm border border-white/10 px-3.5 py-2.5 text-center">
              <p className="text-[11.5px] text-[#F1F5F9] leading-relaxed line-clamp-3">
                “{activeScene.narration}”
              </p>
            </div>
            <div className="flex items-center justify-between text-[10.5px] font-mono text-[#94A3B8]">
              <span className="inline-flex items-center gap-1 truncate max-w-[190px]">
                <Volume2 className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                <span className="truncate">{activeScene.sound_effect}</span>
              </span>
              <span className="tabular-nums shrink-0">{sceneDuration}s</span>
            </div>
          </div>
        </div>

        {/* Playback Transport Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous scene"
            disabled={safeIndex === 0}
            onClick={() => {
              setPlaying(false);
              onSelectIndex(safeIndex - 1);
            }}
            className="btn-press btn-secondary p-2 rounded-lg disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="btn-press btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            {playing ? (
              <>
                <Pause className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
                <span>Pause Walkthrough</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 -ml-0.5" strokeWidth={2} />
                <span>Play Walkthrough</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-label="Next scene"
            disabled={safeIndex >= script.scenes.length - 1}
            onClick={() => {
              setPlaying(false);
              onSelectIndex(safeIndex + 1);
            }}
            className="btn-press btn-secondary p-2 rounded-lg disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Right Column: Editorial Cue Sheet & Full Narration */}
      <div className="lg:col-span-7 space-y-6">
        <div className="space-y-2.5 pb-5 border-b border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-muted)]">
              {script.category} · {script.motion_style} · {script.language} ·{' '}
              <span className="font-mono tabular-nums">{script.duration}s</span>
            </p>
            {onEditClick && (
              <button
                type="button"
                onClick={onEditClick}
                className="btn-press btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5 -ml-0.5" strokeWidth={1.5} />
                <span>Edit Script &amp; Details</span>
              </button>
            )}
          </div>
          <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            {script.youtube_title}
          </h3>
          <p className="text-sm font-medium text-[var(--accent-brand)]">
            Hook: {script.hook}
          </p>
          {(script.target_audience || script.tone) && (
            <p className="text-xs text-[var(--text-muted)]">
              {script.target_audience ? `Audience: ${script.target_audience}` : ''}
              {script.target_audience && script.tone ? ' · ' : ''}
              {script.tone ? `Tone: ${script.tone}` : ''}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-[var(--text-muted)]">
            Full Voiceover Narration
          </h4>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
            {script.narration}
          </p>
        </div>

        <div className="space-y-2 pt-4 border-t border-[var(--border-hairline)]">
          <h4 className="text-xs font-semibold text-[var(--text-muted)]">
            Scene Cue Sheet (Click a scene to inspect on stage)
          </h4>
          <div className="divide-y divide-[var(--border-hairline)]">
            {script.scenes.map((scene, idx) => {
              const isSelected = idx === safeIndex;
              return (
                <button
                  key={`${scene.scene_id}-${idx}`}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    onSelectIndex(idx);
                  }}
                  className={`w-full text-left py-3 px-3 -mx-3 rounded-xl transition-colors duration-150 grid grid-cols-12 gap-3 text-xs ${
                    isSelected
                      ? 'bg-[var(--accent-brand-soft)]'
                      : 'hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-[var(--accent-brand)] font-semibold">
                    {formatTimecode(scene.start_time)}–{formatTimecode(scene.end_time)}
                  </div>
                  <div className="col-span-9 sm:col-span-10 space-y-1">
                    <p className="font-semibold text-[var(--text-primary)]">{scene.main_text}</p>
                    <p className="text-[var(--text-secondary)] leading-relaxed">{scene.narration}</p>
                    <p className="text-[var(--text-muted)]">
                      {scene.animation_style} · {scene.transition} · {scene.sound_effect}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
