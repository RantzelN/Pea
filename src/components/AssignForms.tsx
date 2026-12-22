import { Plus, Trash2 } from 'lucide-react';
import { Button, Field } from './ui';
import { plural } from '../lib/format';

export interface Assignment { key: number; type: string; value: string; formId: string }
export const complete = (r: Assignment) => !!(r.type && r.value && r.formId);
const who = (names?: string[]) => (!names ? '' : !names.length ? 'No employees' : `${plural(names.length, 'employee')}: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`);

/** One default questionnaire, plus optional ones for a tower, a project team or a manager's direct reports. */
export function AssignForms({ forms, assignTo, formId, onForm, rows, onRows, plan }: { forms: any[]; assignTo: any[]; formId: string; onForm: (id: string) => void; rows: Assignment[]; onRows: (r: Assignment[]) => void; plan: any }) {
  const upd = (key: number, x: Partial<Assignment>) => onRows(rows.map((r) => (r.key === key ? { ...r, ...x } : r)));
  const options = forms.map((x) => <option key={x.id} value={x.id}>{x.name} · {plural(x.questions, 'question')}</option>);
  const done = rows.filter(complete);
  const add = () => onRows([...rows, { key: Math.max(0, ...rows.map((r) => r.key)) + 1, type: '', value: '', formId: forms.find((x) => x.id !== formId)?.id ?? formId }]);
  return (
    <section className="card pad stack" aria-label="Questionnaires">
      <div><div className="section-title">Questionnaires</div><p className="muted">Give a team its own questions, or use one form for everyone.</p></div>
      {rows.map((r, n) => {
        const names = complete(r) ? plan?.assignments[done.indexOf(r)] : undefined;
        return (
          <div className="assign" key={r.key}>
            <Field label="Team" required hint={who(names) || undefined}>{(i) => (
              <select id={i} className="select" value={r.type ? `${r.type}:${r.value}` : ''} onChange={(e) => { const [type, ...v] = e.target.value.split(':'); upd(r.key, { type, value: v.join(':') }); }}>
                <option value="">Select a team</option>
                {assignTo.map((g) => <optgroup key={g.type} label={g.label}>{g.options.map((o: any) => { const taken = rows.some((x) => x.key !== r.key && x.type === g.type && x.value === o.value); return <option key={o.value} value={`${g.type}:${o.value}`} disabled={taken}>{g.type === 'manager' ? `${o.name}'s direct reports` : g.type === 'project' ? `${o.name} team` : `${o.name} (tower)`}</option>; })}</optgroup>)}
              </select>)}</Field>
            <Field label="Form" required>{(i) => <select id={i} className="select" value={r.formId} onChange={(e) => upd(r.key, { formId: e.target.value })}>{options}</select>}</Field>
            <button type="button" className="icon-btn danger" aria-label={`Remove questionnaire ${n + 1}`} onClick={() => onRows(rows.filter((x) => x.key !== r.key))}><Trash2 size={17} /></button>
          </div>);
      })}
      <Field label={rows.length ? 'Everyone else' : 'Everyone'} required hint={rows.length ? who(plan?.default) || undefined : undefined}>{(i) => <select id={i} className="select" style={{ width: '100%' }} value={formId} onChange={(e) => onForm(e.target.value)}>{options}</select>}</Field>
      <div><Button size="sm" onClick={add}><Plus size={14} />Add a team questionnaire</Button></div>
      {rows.length > 0 && <p className="help">If someone matches more than one row, their manager's row is used first, then the project team, then the tower. Ratings from different forms are harder to compare, so keep some questions the same in every form.</p>}
    </section>
  );
}
