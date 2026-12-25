import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, LoaderCircle, X } from 'lucide-react';

export function Spinner({ size = 18, className = '' }: { size?: number; className?: string }) {
  return <LoaderCircle size={size} className={`pc-spin ${className}`.trim()} aria-hidden="true" />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="pc-page-loader" role="status">
      <Spinner size={22} />
      <span>{label}</span>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  size = 'md',
  bare = false,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  bare?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useRef(`pc-modal-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => {
      if (!dialogRef.current) return;
      const focusable = dialogRef.current.querySelector<HTMLElement>('[data-autofocus], input:not([type="hidden"]), select, textarea, button:not([data-modal-close])');
      (focusable || dialogRef.current).focus({ preventScroll: true });
    }, 30);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = overflow;
      previous?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="pc-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`pc-modal pc-modal-${size}${bare ? ' pc-modal-bare' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId.current : undefined}
        tabIndex={-1}
      >
        {!bare && (
          <div className="pc-modal-head">
            <div>
              {eyebrow && <span className="pc-eyebrow">{eyebrow}</span>}
              {title && <h2 id={titleId.current}>{title}</h2>}
            </div>
            <button type="button" className="pc-icon-btn" onClick={onClose} aria-label="Close dialog" data-modal-close>
              <X size={18} />
            </button>
          </div>
        )}
        <div className={bare ? 'pc-modal-bare-body' : 'pc-modal-body'}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall back below */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({
  text,
  label,
  copiedLabel = 'Copied',
  className = 'pc-btn pc-btn-ghost pc-btn-sm',
  iconOnly = false,
  title,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  iconOnly?: boolean;
  title?: string;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | null>(null);
  const copy = useCallback(async () => {
    const ok = await writeClipboard(text);
    setState(ok ? 'copied' : 'failed');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 1900);
  }, [text]);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);
  return (
    <button
      type="button"
      className={className + (state === 'copied' ? ' pc-copied' : '')}
      onClick={() => void copy()}
      title={title || label || 'Copy'}
      aria-label={title || label || 'Copy'}
    >
      {state === 'copied' ? <Check size={14} /> : <Copy size={14} />}
      {!iconOnly && <span>{state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy failed' : label}</span>}
    </button>
  );
}

export function Notice({ kind = 'info', children, onDismiss }: { kind?: 'info' | 'error' | 'success' | 'warn'; children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className={`pc-notice pc-notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div className="pc-notice-text">{children}</div>
      {onDismiss && (
        <button type="button" className="pc-icon-btn pc-icon-btn-sm" onClick={onDismiss} aria-label="Dismiss message">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: 'draft' | 'published' }) {
  return (
    <span className={`pc-badge ${status === 'published' ? 'pc-badge-live' : 'pc-badge-draft'}`}>
      <span className="pc-badge-dot" />
      {status === 'published' ? 'Published' : 'Draft'}
    </span>
  );
}

export function VisibilityBadge({ visibility, hasPassword }: { visibility: 'private' | 'unlisted' | 'public'; hasPassword?: boolean }) {
  const labels = { private: 'Private', unlisted: 'Unlisted link', public: 'Public' } as const;
  return (
    <span className="pc-badge pc-badge-soft">
      {hasPassword ? 'Password protected' : labels[visibility]}
    </span>
  );
}
