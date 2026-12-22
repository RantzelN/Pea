import { useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { Search, ChevronLeft, ChevronRight, Inbox, AlertTriangle, ChevronRight as Sep } from 'lucide-react';
import { ApiError } from '../lib/api';

/* ── Buttons ─────────────────────────────────────────────────────────────── */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-outline' | 'dark'; size?: 'sm' | 'md'; loading?: boolean };
export function Button({ variant = 'secondary', size = 'md', loading, children, disabled, className = '', ...p }: BtnProps) {
  return (
    <button {...p} disabled={disabled || loading} className={`btn ${variant} ${size === 'sm' ? 'sm' : ''} ${className}`}>
      {loading && <span className="spinner" aria-hidden />}{children}
    </button>
  );
}

/* ── Status badges ───────────────────────────────────────────────────────── */
export const STATUS_COLORS: Record<string, string> = {
  Preparing: '#b9b9bd', Evaluating: '#d99a24', 'Manager Review': '#8b2418', 'For Approval': '#7a5bb5', Approved: '#3978b9', Shared: '#4fa3a5', Acknowledged: '#27834a',
};
const TONES: Record<string, string> = {
  Preparing: 'plain', Evaluating: 'warning', 'Manager Review': 'warning', 'For Approval': 'info', Approved: 'info', Shared: 'info', Acknowledged: 'success',
  Active: 'success', Closed: 'plain', Published: 'success', Draft: 'plain', Replaced: 'plain', Submitted: 'success', Open: 'warning',
};
export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone ?? TONES[String(children)] ?? ''}`}>{children}</span>;
}

/* ── Page header with breadcrumbs ────────────────────────────────────────── */
export interface Crumb { label: string; to?: string }
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {items.map((c, i) => (
        <span key={i} className="row" style={{ gap: 4 }}>
          {i > 0 && <Sep size={12} />}
          {c.to ? <Link to={c.to}>{c.label}</Link> : <span className="cur" aria-current="page">{c.label}</span>}
        </span>
      ))}
    </nav>
  );
}
export function PageHeader({ title, subtitle, crumbs, actions }: { title: string; subtitle?: ReactNode; crumbs: Crumb[]; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div style={{ flex: '1 1 300px' }}>
        <Breadcrumbs items={crumbs} />
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </div>
  );
}

/* ── Cards / stats ───────────────────────────────────────────────────────── */
export function StatCard({ label, value, hint, color }: { label: string; value: ReactNode; hint?: string; color?: string }) {
  return (
    <div className="card stat">
      <span className="label">{color && <i className="dot" style={{ background: color }} />}{label}</span>
      <span className="value">{value}</span>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

/* ── Inputs ──────────────────────────────────────────────────────────────── */
export function SearchInput({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="search">
      <Search size={16} />
      <input className="input" type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
export function Field({ label, required, error, hint, children }: { label: string; required?: boolean; error?: string | null; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden>*</span>}</label>
      {children(id)}
      {hint && !error && <span className="help">{hint}</span>}
      {error && <span className="err-text" role="alert">{error}</span>}
    </div>
  );
}
export function CycleSelect({ value, cycles, onChange }: { value: string; cycles: { id: string; name: string; status: string }[]; onChange: (id: string) => void }) {
  return (
    <select className="select" aria-label="Evaluation cycle" value={value} onChange={(e) => onChange(e.target.value)}>
      {cycles.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status === 'Closed' ? ' (closed)' : ''}</option>)}
    </select>
  );
}

/* ── Progress / rating ───────────────────────────────────────────────────── */
export function ProgressBar({ value, tone }: { value: number; tone?: 'success' }) {
  return <div className={`progress ${tone ?? ''}`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>;
}
const ratingColor = (v: number) => (v >= 4 ? 'var(--success)' : v >= 3 ? 'var(--info)' : v >= 2 ? 'var(--warning)' : 'var(--danger)');
export function Rating({ value, big }: { value?: number | null; big?: boolean }) {
  if (value == null) return <span className="muted">—</span>;
  return (
    <span className={`rating ${big ? 'big' : ''}`}>
      <b>{value.toFixed(2)}</b>
      {big && <span className="of">/ 5</span>}
      <span className="bar" aria-hidden><i style={{ width: `${(value / 5) * 100}%`, background: ratingColor(value) }} /></span>
    </span>
  );
}

/* ── Pagination ──────────────────────────────────────────────────────────── */
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  return (
    <div className="pagination">
      <span>{from}–{Math.min(total, page * pageSize)} of {total}</span>
      <span className="spacer" />
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={14} /></Button>
      <span>Page {page} of {pages}</span>
      <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={14} /></Button>
    </div>
  );
}
export function usePaged<T>(rows: T[], pageSize = 8) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  useEffect(() => { if (page > pages) setPage(pages); }, [pages, page]);
  return { page, setPage, slice: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, pageSize };
}

/* ── States ──────────────────────────────────────────────────────────────── */
export function Empty({ title, text, icon, action }: { title: string; text?: string; icon?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><div className="ring">{icon ?? <Inbox size={20} />}</div><b>{title}</b>{text && <span>{text}</span>}{action}</div>;
}
export function Loading({ rows = 4 }: { rows?: number }) {
  return <div className="loading-block" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton" style={{ width: `${100 - i * 9}%`, height: 14 }} />)}</div>;
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error as ApiError;
  const forbidden = e?.status === 403;
  return (
    <div className="card"><Empty
      icon={<AlertTriangle size={20} />}
      title={forbidden ? 'You cannot open this' : 'Something went wrong'}
      text={e?.message ?? 'Please try again.'}
      action={onRetry && !forbidden ? <Button onClick={onRetry}>Try again</Button> : undefined}
    /></div>
  );
}

/* ── Data fetching hook ──────────────────────────────────────────────────── */
export function useFetch<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    setLoading(true); setError(null);
    fn().then((d) => { if (id === seq.current) setData(d); }).catch((e) => { if (id === seq.current) setError(e); }).finally(() => { if (id === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}

/* ── Modal & confirm ─────────────────────────────────────────────────────── */
export function Modal({ title, description, onClose, children, footer, wide, icon, danger }: { title: string; description?: ReactNode; onClose: () => void; children?: ReactNode; footer?: ReactNode; wide?: boolean; icon?: ReactNode; danger?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const labelId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input,textarea,select,button.primary,button.danger') ?? ref.current;
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) { // focus trap
        const f = [...ref.current.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])')].filter((x) => !(x as any).disabled);
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelId} ref={ref} tabIndex={-1}>
        <div className="modal-head">
          {icon && <div className={`modal-icon ${danger ? 'danger' : ''}`}>{icon}</div>}
          <div><h2 id={labelId}>{title}</h2>{description && <p>{description}</p>}</div>
        </div>
        {children && <div className="modal-body">{children}</div>}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

interface ConfirmProps {
  title: string; description?: ReactNode; confirmLabel?: string; danger?: boolean; icon?: ReactNode;
  /** When set, a Remarks box is shown and is required before confirming. */
  remarks?: { required: boolean; label?: string };
  onClose: () => void;
  onConfirm: (remarks: string) => Promise<unknown> | unknown;
  children?: ReactNode;
}
export function ConfirmDialog({ title, description, confirmLabel = 'Confirm', danger, icon, remarks, onClose, onConfirm, children }: ConfirmProps) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const invalid = !!remarks?.required && text.trim().length < 3;
  async function go() {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    try { await onConfirm(text.trim()); onClose(); } catch { setBusy(false); /* caller shows the error toast */ }
  }
  return (
    <Modal title={title} description={description} onClose={busy ? () => {} : onClose} danger={danger} icon={icon ?? (danger ? <AlertTriangle size={18} /> : undefined)}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={go}>{confirmLabel}</Button></>}>
      {children}
      {remarks && (
        <Field label={remarks.label ?? 'Remarks'} required={remarks.required} error={touched && invalid ? 'Remarks are required to continue.' : null}>
          {(id) => <textarea id={id} className={`textarea ${touched && invalid ? 'invalid' : ''}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a short explanation for the record" />}
        </Field>
      )}
    </Modal>
  );
}

/* ── Donut chart ─────────────────────────────────────────────────────────── */
export function Donut({ data, size = 150, centerLabel }: { data: { label: string; value: number; color: string }[]; size?: number; centerLabel?: string }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className="donut-wrap">
      <svg width={size} height={size} viewBox="0 0 140 140" role="img" aria-label={data.map((d) => `${d.label}: ${d.value}`).join(', ')}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="#f0f0f1" strokeWidth="18" />
        {total > 0 && data.map((d) => {
          const len = (d.value / total) * c;
          const el = <circle key={d.label} cx="70" cy="70" r={r} fill="none" stroke={d.color} strokeWidth="18" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />;
          off += len; return el;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="24" fontWeight="600" fill="#242424">{total}</text>
        <text x="70" y="86" textAnchor="middle" fontSize="10" fill="#777">{centerLabel ?? 'Total'}</text>
      </svg>
      <div className="legend">{data.map((d) => <div key={d.label}><i style={{ background: d.color }} />{d.label}<b>{d.value}</b></div>)}</div>
    </div>
  );
}
