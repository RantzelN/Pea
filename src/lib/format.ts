export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();
/** Plain dates (YYYY-MM-DD) are shown as that calendar day in every time zone. */
const parse = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s));
export const fmtDate = (s?: string | null) => (s ? parse(s).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
export const fmtDateTime = (s?: string | null) => (s ? new Date(s).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const dueText = (d: number) => (d < 0 ? `Overdue by ${plural(-d, 'day')}` : d === 0 ? 'Due today' : `Due in ${plural(d, 'day')}`);
