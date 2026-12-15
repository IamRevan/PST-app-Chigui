import React from 'react';
import { WifiOff, Plus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5" role="status" aria-label="Cargando contenido">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="pq-card rounded-2xl p-4 space-y-3 animate-pulse"
          aria-hidden="true"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-1/2 rounded-full bg-[var(--pq-surface-2)]" />
            <div className="h-5 w-20 rounded-full bg-[var(--pq-surface-2)]" />
          </div>
          <div className="h-3.5 w-3/4 rounded-full bg-[var(--pq-surface-2)]" />
          <div className="h-3.5 w-1/3 rounded-full bg-[var(--pq-surface-2)]" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: LucideIcon;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="pq-card rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-2.5">
      <div className="w-12 h-12 rounded-2xl bg-[var(--pq-warn-bg)] text-[var(--pq-accent-text)] flex items-center justify-center">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <h3 className="font-display font-bold text-base text-[var(--pq-on-surface)]">{title}</h3>
      <p className="text-sm text-[var(--pq-on-surface-muted)] max-w-md">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#ffc107] text-[#261a00] px-4 py-2 text-sm font-bold shadow-sm hover:brightness-95 active:scale-[0.98] transition"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-[var(--pq-danger-text)]/25 bg-[var(--pq-error-container)]/40 p-6 text-center flex flex-col items-center gap-2.5">
      <WifiOff className="w-7 h-7 text-[var(--pq-danger-text)]" aria-hidden="true" />
      <p className="text-sm font-semibold text-[var(--pq-danger-text)]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded-xl bg-[#ffc107] text-[#261a00] px-4 py-2 text-xs font-bold shadow-sm hover:brightness-95 transition"
        >
          Reintentar conexión
        </button>
      )}
    </div>
  );
}

export type BadgeTone = 'ok' | 'warn' | 'err' | 'info' | 'neutral';

export function StatusBadge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  const tones: Record<BadgeTone, string> = {
    ok: 'bg-[var(--pq-success-bg)] text-[var(--pq-success-text)]',
    warn: 'bg-[var(--pq-warn-bg)] text-[var(--pq-warn-text)]',
    err: 'bg-[var(--pq-error-container)] text-[var(--pq-on-error-container)]',
    info: 'bg-[var(--pq-info-bg)] text-[var(--pq-info-text)]',
    neutral: 'bg-[var(--pq-surface-2)] text-[var(--pq-on-surface-muted)]',
  };
  return (
    <span
      className={`pq-num inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
