import React from 'react';
import { normalizeQueueStatus } from '../shared/scriptLogic';

export function StatusText({ status }: { status: string }) {
  const normalized = normalizeQueueStatus(status);

  let colorClass = 'text-[var(--text-muted)]';
  if (normalized === 'PENDING') {
    colorClass = 'text-[var(--status-warn)]';
  } else if (
    normalized === 'CLAIMED' ||
    normalized === 'DOWNLOADING' ||
    normalized === 'RENDERING' ||
    normalized === 'PROCESSING' ||
    normalized === 'UPLOADING'
  ) {
    colorClass = 'text-[var(--status-info)]';
  } else if (
    normalized === 'COMPLETED' ||
    normalized === 'UPLOADED' ||
    normalized === 'PUBLISHED' ||
    normalized === 'DONE'
  ) {
    colorClass = 'text-[var(--status-success)]';
  } else if (normalized === 'FAILED' || normalized === 'ERROR') {
    colorClass = 'text-[var(--status-error)]';
  }

  return (
    <span className={`font-mono text-xs font-semibold tracking-wide whitespace-nowrap ${colorClass}`}>
      {normalized}
    </span>
  );
}
