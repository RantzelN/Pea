import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ClipboardList, Flag } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { dueText, fmtDate, initials } from '../lib/format';
import { Badge, Empty, ErrorState, Loading, PageHeader, useFetch } from '../components/ui';
import { EvaluationForm, SubmittedForm } from '../components/EvaluationForm';

const RELATION: Record<string, string> = { self: 'Self-evaluation', manager: 'You are their manager', peer: 'You are their peer' };
const DONE: Record<string, string> = { self: 'Self-evaluation', manager: 'As their manager', peer: 'As their peer' };

export function MyTasks() {
  const { user } = useAuth();
  const { data, error, reload } = useFetch(() => api.get('/tasks'), []);
  const n = data ? data.evaluations.length + data.actions.length : 0;
  return (
    <>
      <PageHeader title="My Tasks" subtitle={data ? (n ? `Hello ${user!.name.split(' ')[0]}. You have ${n} ${n === 1 ? 'thing' : 'things'} to do.` : `Hello ${user!.name.split(' ')[0]}. You are all caught up.`) : ' '} crumbs={[{ label: 'My Tasks' }]} />
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <div className="card"><Loading /></div> : (
        <div className="stack lg">
          {n === 0 && <div className="card"><Empty icon={<CheckCircle2 size={20} />} title="Nothing to do right now" text="We will email you when something needs your attention." /></div>}
          {data.actions.length > 0 && (
            <section className="card" aria-label="Needs your action"><div className="section-head"><span className="section-title">Needs your action</span></div>
              {data.actions.map((a: any) => <div className="task" key={a.key + a.to}><span className="task-icon"><Flag size={17} /></span><div className="task-main"><b>{a.text}</b>{a.names.length > 0 && <div className="cell-sub">{a.names.join(', ')}{a.count > a.names.length ? ` and ${a.count - a.names.length} more` : ''}{a.cycle && ` · ${a.cycle}`}</div>}</div><Link className="btn primary sm" to={a.to} aria-label={`Open: ${a.text}`}>Open<ArrowRight size={14} /></Link></div>)}
            </section>)}
          {data.evaluations.length > 0 && (
            <section className="card" aria-label="Evaluations to complete"><div className="section-head"><div><span className="section-title">Evaluations to complete</span><p>Each one is a single short page. Your answers save automatically.</p></div></div>
              {data.evaluations.map((e: any) => (
                <div className="task" key={e.id}>
                  <span className="avatar lg">{initials(e.employee.name)}</span>
                  <div className="task-main"><b>{e.group === 'self' ? 'Yourself' : e.employee.name}</b><div className="cell-sub">{RELATION[e.group]} · {e.cycle}</div></div>
                  {e.returned && <Badge tone="warning">Returned</Badge>}
                  <Badge tone={e.overdue ? 'danger' : e.daysLeft <= 3 ? 'warning' : 'plain'}>{dueText(e.daysLeft)}</Badge>
                  <Link className="btn primary sm" to={`/tasks/${e.id}`} aria-label={`${e.answered ? 'Continue' : 'Start'} evaluation of ${e.group === 'self' ? 'yourself' : e.employee.name}`}>{e.answered ? `Continue (${e.answered}/${e.questions})` : 'Start'}<ArrowRight size={14} /></Link>
                </div>))}
            </section>)}
          {data.submitted.length > 0 && (
            <details className="card"><summary className="section-head" style={{ borderBottom: 0 }}><span className="section-title">Submitted evaluations ({data.submitted.length})</span></summary>
              {data.submitted.map((e: any) => <div className="task" key={e.id}><span className="task-icon"><ClipboardList size={17} /></span><div className="task-main"><b>{e.group === 'self' ? 'Yourself' : e.employee.name}</b><div className="cell-sub">{DONE[e.group]} · {e.cycle} · Submitted {fmtDate(e.submittedAt)}</div></div><Link className="btn secondary sm" to={`/tasks/${e.id}`}>View</Link></div>)}
            </details>)}
        </div>)}
    </>
  );
}

export function TaskForm() {
  const { id } = useParams(); const nav = useNavigate(); const toast = useToast();
  const { data, error, loading } = useFetch(() => api.get(`/tasks/${id}`), [id]);
  if (error) return <ErrorState error={error} />;
  if (loading || !data) return <div className="card"><Loading rows={6} /></div>;
  const title = data.group === 'self' ? 'Self-evaluation' : `Evaluate ${data.employee.name}`;
  return (
    <>
      <PageHeader title={title} crumbs={[{ label: 'My Tasks', to: '/tasks' }, { label: title }]} />
      {data.readOnly ? <SubmittedForm data={data} /> : (
        <EvaluationForm key={data.id} data={data} onSave={(answers) => api.put(`/tasks/${id}/draft`, { answers })}
          onSubmit={async (answers) => { try { await api.post(`/tasks/${id}/submit`, { answers }); toast('Evaluation submitted. Thank you.'); nav('/tasks'); } catch (e: any) { toast(e.message, 'error'); throw e; } }} />)}
    </>
  );
}
