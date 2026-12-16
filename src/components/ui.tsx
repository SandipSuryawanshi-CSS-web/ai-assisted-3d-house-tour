import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { create } from 'zustand';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-stone-900 text-white hover:bg-stone-700 disabled:bg-stone-400',
  secondary: 'bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50 disabled:text-stone-400',
  ghost: 'text-stone-700 hover:bg-stone-200/70 disabled:text-stone-400',
  danger: 'bg-red-600 text-white hover:bg-red-500 disabled:bg-red-300',
};

export function Button({ variant = 'secondary', small, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed ${small ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm'} ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function IconButton({ label, active, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      {...rest}
      className={`inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-md px-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${active ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300' : 'text-stone-700 hover:bg-stone-200/70'} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-xs">
      <span className="mb-1 block font-medium text-stone-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-stone-500">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200';

export function NumberInput({ value, onCommit, step = 0.01, min, max, suffix, scale = 1, ariaLabel }: {
  value: number; onCommit: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string; scale?: number; ariaLabel?: string;
}) {
  const shown = +(value * scale).toFixed(scale >= 1000 ? 0 : 2);
  const [text, setText] = useState(String(shown));
  const latest = useRef(shown);
  latest.current = shown;
  useEffect(() => setText(String(shown)), [shown]);
  const commit = () => {
    const v = parseFloat(text);
    if (Number.isFinite(v)) {
      let n = v / scale;
      if (min !== undefined) n = Math.max(min, n);
      if (max !== undefined) n = Math.min(max, n);
      onCommit(n);
      // show what the editor actually accepted (it may clamp, e.g. floor items stay at 0)
      setTimeout(() => setText(String(latest.current)), 0);
    } else setText(String(shown));
  };
  return (
    <div className="flex items-center rounded-md border border-stone-300 bg-white focus-within:border-amber-500">
      <input
        aria-label={ariaLabel}
        className="w-full min-w-0 bg-transparent px-2 py-1 text-sm outline-none"
        inputMode="decimal"
        value={text}
        step={step}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') setText(String(shown));
        }}
      />
      {suffix && <span className="pr-2 text-xs text-stone-500">{suffix}</span>}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onLive, onCommit, format }: {
  label: string; value: number; min: number; max: number; step?: number; onLive: (v: number) => void; onCommit: () => void; format?: (v: number) => string;
}) {
  return (
    <label className="block text-xs">
      <span className="mb-1 flex justify-between font-medium text-stone-600">
        <span>{label}</span>
        <span className="tabular-nums text-stone-500">{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        className="w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onLive(parseFloat(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
    </label>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-stone-200 px-3 py-3 last:border-b-0">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-stone-600" role="status">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-stone-300 border-t-amber-500" />
      {label}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`max-h-[90vh] w-full overflow-auto rounded-t-xl bg-white shadow-2xl sm:rounded-xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-md'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          <button className="rounded p-1 text-stone-500 hover:bg-stone-100" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

// ---- toasts
interface Toast { id: number; text: string; tone: 'info' | 'error' | 'success' }
export const useToasts = create<{ toasts: Toast[]; push: (text: string, tone?: Toast['tone']) => void; dismiss: (id: number) => void }>((set) => ({
  toasts: [],
  push: (text, tone = 'info') => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'error' ? 7000 : 3500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
export const toast = (text: string, tone?: Toast['tone']) => useToasts.getState().push(text, tone);

export function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg px-3 py-2 text-sm shadow-lg ${t.tone === 'error' ? 'bg-red-700 text-white' : t.tone === 'success' ? 'bg-emerald-700 text-white' : 'bg-stone-900 text-white'}`}>
          <span>{t.text}</span>
          <button onClick={() => dismiss(t.id)} className="opacity-70 hover:opacity-100" aria-label="Dismiss">✕</button>
        </div>
      ))}
    </div>
  );
}
