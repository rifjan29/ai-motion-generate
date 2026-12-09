import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open || busy) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onCancel]);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="confirm-dialog-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) {
              onCancel();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1015]/55 dark:bg-black/72 backdrop-blur-[3px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <motion.div
            key="confirm-dialog-panel"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md surface-dialog rounded-2xl p-6 space-y-4"
          >
            <div className="space-y-2">
              <h2 id="confirm-dialog-title" className="text-base font-semibold text-[var(--text-primary)]">
                {title}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{description}</p>
            </div>

            {details && details.length > 0 && (
              <ul className="space-y-1.5 border-t border-b border-[var(--border-hairline)] py-3 text-xs text-[var(--text-secondary)]">
                {details.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    • {item}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="btn-press btn-secondary px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className={`btn-press px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50 ${
                  destructive
                    ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_4px_14px_-4px_rgba(220,38,38,0.45)]'
                    : 'btn-brand'
                }`}
              >
                {busy ? 'Processing...' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
