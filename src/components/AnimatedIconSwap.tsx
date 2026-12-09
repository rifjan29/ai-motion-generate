import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface AnimatedIconSwapProps {
  activeKey: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Contextual icon state transition following the exact spring spec:
 * scale 0.25 -> 1, opacity 0 -> 1, blur 4px -> 0px, spring duration 0.3, bounce 0.
 * Uses initial={false} so the default icon never animates on first render.
 */
export function AnimatedIconSwap({
  activeKey,
  children,
  className = 'w-3.5 h-3.5',
}: AnimatedIconSwapProps) {
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={activeKey}
          initial={{ opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
          transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
          className="inline-flex items-center justify-center"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
