import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Archive, ArrowRight, CalendarDays, Check, Download, Lock, Play, Plus, StopCircle, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { AssignForms, complete, type Assignment } from '../components/AssignForms';
import { useToast } from '../lib/toast';
import { fmtDate, plural } from '../lib/format';
import { Badge, Button, ConfirmDialog, Donut, Empty, ErrorState, Field, Loading, Modal, PageHeader, Pagination, ProgressBar, Rating, SearchInput, STATUS_COLORS, useFetch, usePaged } from '../components/ui';
import { AdminTabs } from '../components/AdminTabs';
import { ResultView } from '../components/ResultView';
import { RatersDialog } from '../components/RatersDialog';
import { SubmittedForm } from '../components/EvaluationForm';

export function Cycles() {
  const { data, error, reload } = useFetch(() => api.get('/admin/cycles'), []);
  return (
    <>
      <PageHeader title="Admin" crumbs={[{ label: 'Admin' }, { label: 'Evaluation cycles' }]} actions={<Link className="btn primary" to="/admin/cycles/new"><Plus size={16} />New cycle</Link>} />
      <AdminTabs />
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <div className="card"><Loading /></div> : (
        <div className="card">{data.cycles.map((c: any) => (
          <div className="task" key={c.id}><span className="task-icon"><CalendarDays size={17} /></span><div className="task-main"><b>{c.name}</b><div className="cell-sub">{fmtDate(c.startDate)} to {fmtDate(c.dueDate)} · {plural(c.employees, 'employee')}</div></div>
            <div style={{ width: 170 }}><div className="cell-sub">{c.finished} of {c.employees} acknowledged</div><ProgressBar value={(c.finished / Math.max(1, c.employees)) * 100} tone="success" /></div><Badge>{c.status}</Badge>
            <Link className="btn secondary sm" to={`/admin/cycles/${c.id}`} aria-label={`Open ${c.name}`}>Open<ArrowRight size={14} /></Link></div>))}</div>)}
    </>
  );
}

/** Step 1.2 – everything on one page, with sensible values already filled in. */
export function NewCycle() {
  const nav = useNavigate(); const toast = useToast();
  const { data, error } = useFetch(() => api.get('/admin/cycle-options'), []);
  const [f, setF] = useState<any>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Assignment[]>([]); const [plan, setPlan] = useState<any>(null);
  const formId = f.formId ?? data?.forms[0]?.id ?? ''; const towers: string[] = f.towers ?? data?.towers.map((t: any) => t.name) ?? [];
  // The server works out who gets which questionnaire, with the same rules it uses to create the cycle.
  const ask = JSON.stringify({ formId, towers, assignments: rows.filter(complete).map(({ type, value, formId }) => ({ type, value, formId })) });
  useEffect(() => {
    if (!formId) return;
    let live = true;
    if (!towers.length) { setPlan(null); return; }
    api.post('/admin/cycle-preview', JSON.parse(ask)).then((r) => { if (live) setPlan(r); }).catch(() => { if (live) setPlan(null); });
    return () => { live = false; };
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorState error={error} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  const fy = f.fy ?? data.defaults.fy;
  const v = { name: `FY${fy} Annual Review`, startDate: data.defaults.startDate, dueDate: data.defaults.dueDate, weights: data.weights, ...f, formId, towers, fy };
  const set = (k: string, x: any) => setF({ ...f, [k]: x });
  const total = Object.values(v.weights).reduce((a: number, x: any) => a + (Number(x) || 0), 0) as number;
  async function create() {
    setErr(''); setBusy(true);
    if (!v.towers.length) { setErr('Choose at least one tower.'); setBusy(false); return; }
    if (rows.some((r) => !complete(r))) { setErr('Finish or remove every questionnaire row.'); setBusy(false); return; }
    try { const r = await api.post('/admin/cycles', { ...v, assignments: rows, fy: Number(v.fy) }); toast(`Cycle created for ${plural(r.included, 'employee')}.${r.skipped ? ` ${r.skipped} skipped: already in an open cycle.` : ''}`); nav(`/admin/cycles/${r.id}`); } catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return (
    <>
      <PageHeader title="New evaluation cycle" subtitle="Managers first confirm their team members. Evaluations go out on the start date." crumbs={[{ label: 'Admin', to: '/admin/cycles' }, { label: 'New cycle' }]} />
      <div className="stack" style={{ maxWidth: 820 }}>
        <div className="card pad stack">
          <div className="grid cols-2"><Field label="Fiscal year" required>{(i) => <input id={i} className="input" type="number" value={v.fy} onChange={(e) => set('fy', e.target.value)} />}</Field><Field label="Cycle name" required>{(i) => <input id={i} className="input" value={v.name} onChange={(e) => set('name', e.target.value)} />}</Field>
            <Field label="Start date" required>{(i) => <input id={i} className="input" type="date" min={data.today} value={v.startDate} onChange={(e) => set('startDate', e.target.value)} />}</Field><Field label="Due date" required>{(i) => <input id={i} className="input" type="date" min={v.startDate} value={v.dueDate} onChange={(e) => set('dueDate', e.target.value)} />}</Field></div>
        </div>
        <div className="card pad stack"><div><div className="section-title">Who is included</div><p className="muted">{plural(plan?.included ?? 0, 'employee')} will be included{plan?.skipped > 0 && `. ${plan.skipped} skipped: already in an open cycle`}</p></div>
          <div className="row wrap" style={{ gap: 18 }}>{data.towers.map((t: any) => { const on = v.towers.includes(t.name); return <label className="check" key={t.name}><input type="checkbox" checked={on} onChange={() => set('towers', on ? v.towers.filter((x: string) => x !== t.name) : [...v.towers, t.name])} />{t.name} ({t.count})</label>; })}</div></div>
        <AssignForms forms={data.forms} assignTo={data.assignTo} formId={formId} onForm={(x) => set('formId', x)} rows={rows} onRows={(r) => { setRows(r); setErr(''); }} plan={plan} />
        <details className="card pad"><summary><span className="section-title">Rating weights</span> <span className="muted">· {data.groups.map((g: any) => `${g.label} ${v.weights[g.key]}%`).join(', ')}</span></summary>
          <p className="muted" style={{ margin: '10px 0' }}>Set Peers to 0% to collect peer feedback without changing the rating.</p>
          <div className="grid cols-3">{data.groups.map((g: any) => <Field key={g.key} label={`${g.label} (%)`} hint={g.min > 1 ? `Needs ${g.min} responses` : undefined}>{(i) => <input id={i} className="input" type="number" step="any" min={0} max={100} value={v.weights[g.key]} onChange={(e) => set('weights', { ...v.weights, [g.key]: e.target.value === '' ? '' : Number(e.target.value) })} />}</Field>)}</div>
          <p className={total === 100 ? 'help' : 'err-text'} style={{ marginTop: 10 }}>Total: {total}%{total !== 100 && '. It must be 100%.'}</p></details>
        {err && <div className="callout warn" role="alert">{err}</div>}
        <div className="row"><Button variant="primary" loading={busy} disabled={total !== 100} onClick={create}><Check size={16} />Create cycle</Button><Button onClick={() => nav('/admin/cycles')}>Cancel</Button></div>
      </div>
    </>
  );
}

export function CycleDetail() {
  const { id } = useParams(); const toast = useToast();
  const { data, error, reload } = useFetch(() => api.get(`/admin/cycles/${id}`), [id]);
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [dlg, setDlg] = useState<string | null>(null); const [due, setDue] = useState(''); const [add, setAdd] = useState(''); const [busy, setBusy] = useState(false);
  const rows = (data?.rows ?? []).filter((r: any) => (!status || r.status === status) && `${r.employee.name} ${r.employee.id} ${r.manager?.name}`.toLowerCase().includes(q.toLowerCase()));
  const pg = usePaged<any>(rows, 10);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  const c = data.cycle; const open = c.status !== 'Closed'; const total = data.rows.length; const acked = data.counts.Acknowledged;
  const overdue = data.rows.filter((r: any) => r.overdueManager); const rejected = data.rows.filter((r: any) => r.rejected);
  const post = (path: string, body: any, msg: string | ((r: any) => string)) => async () => { try { const r = await api.post(`/admin/cycles/${id}/${path}`, body); toast(typeof msg === 'string' ? msg : msg(r)); reload(); } catch (e: any) { toast(e.message, 'error'); throw e; } };
  return (
    <>
      <PageHeader title={c.name} subtitle={`${fmtDate(c.startDate)} to ${fmtDate(c.dueDate)} · ${data.forms.length === 1 ? data.forms[0] : `${data.forms.length} questionnaires`}`} crumbs={[{ label: 'Admin', to: '/admin/cycles' }, { label: c.name }]}
        actions={<><Badge>{c.status}</Badge>{['pdf', 'xlsx'].map((x) => <Button key={x} disabled={busy} onClick={async () => { setBusy(true); try { await api.download(`/admin/cycles/${id}/export?format=${x}`, `PEA-FY${c.fy}.${x}`); toast(`${x === 'pdf' ? 'PDF' : 'Excel'} downloaded.`); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); } }}><Download size={16} />{x === 'pdf' ? 'PDF' : 'Excel'}</Button>)}</>} />
      <div className="stack">
        {data.unconfirmed > 0 && open && <div className="callout warn"><span style={{ flex: '1 1 260px' }}><b>{plural(data.unconfirmed, 'employee')} not confirmed by their manager yet.</b> Managers were asked to confirm by {fmtDate(c.confirmBy)}.</span><Button size="sm" onClick={() => setDlg('confirm')}>Confirm for managers</Button></div>}
        {open && rejected.length > 0 && <section className="card" aria-label="Rejected by manager"><div className="section-head"><div><span className="section-title">Rejected by their manager</span><p>They will not be evaluated until you give them the right manager or remove them.</p></div></div>
          {rejected.map((r: any) => <div className="task" key={r.id}><div className="task-main"><b>{r.employee.name}</b><div className="cell-sub">{r.manager.name}: {r.rejected.reason}</div></div>{!r.restricted && <Link className="btn primary sm" to={`/admin/employees/${r.id}`} aria-label={`Fix ${r.employee.name}`}>Fix<ArrowRight size={14} /></Link>}</div>)}</section>}
        {overdue.length > 0 && <div className="callout warn"><span><b>Overdue manager evaluations:</b> {overdue.map((r: any) => `${r.manager.name} for ${r.employee.name}`).join(', ')}.</span></div>}
        <div className="grid cols-2">
          <div className="card pad"><div className="section-title" style={{ marginBottom: 12 }}>Progress</div><Donut centerLabel="Employees" data={Object.entries(data.counts as Record<string, number>).filter(([, n]) => n > 0).map(([label, value]) => ({ label, value, color: STATUS_COLORS[label] }))} /></div>
          <div className="card pad stack"><div className="section-title">Manage this cycle</div>
            {open ? <><div className="row wrap">
              {c.status === 'Preparing' && <Button onClick={() => setDlg('start')}><Play size={16} />Start now</Button>}
              {!c.periodEnded && <Button onClick={() => { setDue(c.dueDate); setDlg('due'); }}><CalendarDays size={16} />Change due date</Button>}
              {c.status === 'Active' && !c.periodEnded && <Button onClick={() => setDlg('end')}><StopCircle size={16} />End evaluations now</Button>}
              {data.canAdd.length > 0 && <Button onClick={() => { setAdd(''); setDlg('add'); }}><UserPlus size={16} />Add employee</Button>}</div>
              <hr style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%', margin: 0 }} />
              <div className="row wrap"><span className="muted" style={{ flex: '1 1 200px' }}>{acked === total ? 'Every result has been acknowledged.' : `${acked} of ${total} results acknowledged. You can close the cycle when all are.`}</span><Button variant={acked === total ? 'primary' : 'secondary'} disabled={acked !== total} onClick={() => setDlg('close')}><Archive size={16} />Close cycle</Button></div></>
              : <p className="muted">This cycle is closed. Its results are read-only.</p>}</div>
        </div>
        <section className="card" aria-label="Progress by team"><div className="section-head"><span className="section-title">Progress by team</span></div>
          <div className="table-wrap"><table className="table"><thead><tr><th>Manager</th><th>Employees</th><th>Evaluations in</th><th>Acknowledged</th><th>Overdue</th></tr></thead>
            <tbody>{data.teams.map((t: any) => <tr key={t.manager.id}><td className="cell-main">{t.manager.name}</td><td className="mono">{t.employees}</td><td><div style={{ maxWidth: 150 }}><div className="cell-sub">{t.done} of {t.total}</div><ProgressBar value={(t.done / Math.max(1, t.total)) * 100} /></div></td><td className="mono">{t.acknowledged} of {t.employees}</td><td>{t.overdue.length ? <Badge tone="danger">{t.overdue.join(', ')}</Badge> : <span className="muted">None</span>}</td></tr>)}</tbody></table></div></section>
        <section className="card" aria-label="Employees"><div className="toolbar"><SearchInput value={q} onChange={setQ} placeholder="Search employee or manager" /><select className="select" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.keys(data.counts).map((s) => <option key={s}>{s}</option>)}</select></div>
          {rows.length === 0 ? <Empty title="No employees match" /> : <div className="table-wrap"><table className="table"><thead><tr><th>Employee</th><th>Manager</th>{data.forms.length > 1 && <th>Questionnaire</th>}<th>Status</th><th>Evaluations in</th><th>Rating</th><th className="actions">Action</th></tr></thead>
            <tbody>{pg.slice.map((r: any) => <tr key={r.id}><td><div className="cell-main">{r.employee.name}</div><div className="cell-sub">{r.employee.id} · {r.employee.tower}</div></td><td>{r.manager?.name}</td>{data.forms.length > 1 && <td>{r.form}</td>}<td><Badge>{r.status}</Badge>{r.rejected && <div className="err-text">Rejected by manager</div>}</td><td className="mono">{r.progress.total ? `${r.progress.done} of ${r.progress.total}` : '—'}</td><td>{r.restricted ? <span className="muted">Restricted</span> : <Rating value={r.rating} />}</td>
              <td className="actions">{r.restricted ? <span className="muted row" style={{ justifyContent: 'flex-end' }} title={`Not available for HR Level ${data.viewerLevel}, or it is your own record`}><Lock size={14} />No access</span> : <Link className="btn secondary sm" to={`/admin/employees/${r.id}`} aria-label={`Open ${r.employee.name}`}>Open</Link>}</td></tr>)}</tbody></table></div>}
          {rows.length > 10 && <Pagination page={pg.page} pageSize={10} total={rows.length} onPage={pg.setPage} />}</section>
      </div>
      {dlg === 'confirm' && <ConfirmDialog title="Confirm for managers?" description={`This confirms that ${plural(data.unconfirmed, 'employee')} report to the manager shown, and keeps the suggested peers.`} onClose={() => setDlg(null)} onConfirm={post('confirm', {}, (r) => `${plural(r.confirmed, 'employee')} confirmed.`)} />}
      {dlg === 'start' && <ConfirmDialog title="Start this cycle now?" description="Evaluations go out today for everyone whose manager confirmed them." confirmLabel="Start now" onClose={() => setDlg(null)} onConfirm={post('start', {}, 'Cycle started.')} />}
      {dlg === 'end' && <ConfirmDialog danger title="End evaluations now?" description="Unfinished self and peer evaluations are dropped. Missing manager evaluations stay open and go to the Tower Head to follow up." confirmLabel="End evaluations" onClose={() => setDlg(null)} onConfirm={post('end-period', {}, 'Evaluation period ended.')} />}
      {dlg === 'due' && <ConfirmDialog title="Change due date" confirmLabel="Save" onClose={() => setDlg(null)} onConfirm={async () => post('due-date', { dueDate: due }, 'Due date changed.')()}><Field label="New due date" required>{(i) => <input id={i} type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} />}</Field></ConfirmDialog>}
      {dlg === 'add' && <ConfirmDialog title="Add an employee" description="Their manager is asked to confirm them." confirmLabel="Add" onClose={() => setDlg(null)} onConfirm={async () => post('employees', { employeeId: add }, 'Employee added.')()}><Field label="Employee" required>{(i) => <select id={i} className="select" style={{ width: '100%' }} value={add} onChange={(e) => setAdd(e.target.value)}><option value="">Select an employee</option>{data.canAdd.map((e: any) => <option key={e.id} value={e.id}>{e.name} · {e.title}</option>)}</select>}</Field></ConfirmDialog>}
      {dlg === 'close' && <ConfirmDialog danger title="Close this cycle?" description={`Results become read-only and ratings can no longer be reopened.`} confirmLabel="Close cycle" onClose={() => setDlg(null)} onConfirm={post('close', {}, 'Cycle closed.')} />}
    </>
  );
}

export function HrEmployee() {
  const { pid } = useParams(); const toast = useToast(); const nav = useNavigate();
  const { data, error, reload } = useFetch(() => api.get(`/admin/employees/${pid}`), [pid]);
  const [dlg, setDlg] = useState<string | null>(null); const [drop, setDrop] = useState(true);
  if (error) return <ErrorState error={error} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  const m = data.manage; const back = `/admin/cycles/${data.cycle.id}`;
  const download = (format: string) => async () => { try { await api.download(`/admin/employees/${pid}/export?format=${format}`, `PEA-${data.employee.id}-FY${data.cycle.fy}.${format}`); toast(`${format === 'pdf' ? 'PDF' : 'Excel'} downloaded.`); } catch (e: any) { toast(e.message, 'error'); } };
  const formPdf = async (f: any) => { try { await api.download(`/admin/evaluations/${f.id}/pdf`, `PEA-${data.employee.id}-FY${data.cycle.fy}-${f.group === 'Self' ? 'Self' : 'Manager'}-evaluation.pdf`); toast('PDF downloaded.'); } catch (e: any) { toast(e.message, 'error'); } };
  return (
    <>
      <PageHeader title={data.employee.name} subtitle={data.cycle.name} crumbs={[{ label: 'Admin', to: '/admin/cycles' }, { label: data.cycle.name, to: back }, { label: data.employee.name }]}
        actions={data.result && <><Button onClick={download('pdf')}><Download size={16} />PDF</Button><Button onClick={download('xlsx')}><Download size={16} />Excel</Button></>} />
      <ResultView data={data} aside={<>
        {data.rejected && <div className="callout warn"><span style={{ flex: '1 1 260px' }}><b>{data.rejected.byName} says {data.employee.name} is not on their team:</b> {data.rejected.reason}<br />Change the manager, remove them from the cycle, or ask {data.rejected.byName} to check again.</span>
          <Button size="sm" variant="primary" onClick={() => setDlg('manager')}>Change manager</Button><Button size="sm" onClick={async () => { try { await api.post(`/admin/employees/${pid}/undo-reject`); toast(`${data.manager.name} was asked to check again.`); reload(); } catch (e: any) { toast(e.message, 'error'); } }}>Ask again</Button></div>}
        {(m.form || m.raters || m.manager || m.remove) && <div className="callout"><span className="muted" style={{ flex: '1 1 160px' }}>Changes during the cycle</span>{m.form && <Button size="sm" onClick={() => setDlg('form')}>Change questionnaire</Button>}{m.raters && <Button size="sm" onClick={() => setDlg('raters')}><Users size={14} />Change peers</Button>}{m.manager && !data.rejected && <Button size="sm" onClick={() => setDlg('manager')}>Change manager</Button>}{m.remove && <Button size="sm" variant="danger-outline" onClick={() => setDlg('remove')}><Trash2 size={14} />Remove from cycle</Button>}</div>}
        {data.forms.length > 0 && <div className="card"><div className="section-head"><div><span className="section-title">Submitted forms</span><p>{data.viewerLevel >= 3 ? 'Opening a peer form shows who wrote it. Each view is logged.' : 'Peer forms are anonymous. Only HR Level 3 can open them.'} Self and manager evaluations can be downloaded as PDF.</p></div></div>
          {data.forms.map((f: any) => <div className="task" key={f.id}><div className="task-main"><b>{f.group}</b> <span className="muted">· {f.rater}</span></div><Badge>{f.status}</Badge>{f.canOpen && <Link className="btn secondary sm" to={`/admin/evaluations/${f.id}`} aria-label={`Open ${f.group} form, ${f.rater}`}>{f.anonymous && <Lock size={13} />}Open form</Link>}{f.canOpen && !f.anonymous && <Button size="sm" onClick={() => formPdf(f)} aria-label={`Download ${f.group} evaluation as PDF`}><Download size={14} />PDF</Button>}</div>)}</div>}
      </>} />
      {dlg === 'raters' && <RatersDialog url={`/admin/employees/${pid}/raters`} onClose={() => setDlg(null)} onSaved={reload} />}
      {dlg === 'form' && <FormDialog pid={pid!} current={data.formId} onClose={() => setDlg(null)} onSaved={reload} />}
      {dlg === 'manager' && <ManagerDialog pid={pid!} current={data.manager.id} onClose={() => setDlg(null)} onSaved={reload} />}
      {dlg === 'remove' && <ConfirmDialog danger title={`Remove ${data.employee.name} from this cycle?`} description="Their open evaluations are cancelled and they will not get a result." confirmLabel="Remove" onClose={() => setDlg(null)}
        onConfirm={async () => { try { await api.del(`/admin/employees/${pid}${drop ? '?dropTasks=1' : ''}`); toast('Employee removed from the cycle.'); nav(back); } catch (e: any) { toast(e.message, 'error'); throw e; } }}><label className="check"><input type="checkbox" checked={drop} onChange={(e) => setDrop(e.target.checked)} />Also cancel the evaluations they still need to write for others</label></ConfirmDialog>}
    </>
  );
}

function FormDialog({ pid, current, onClose, onSaved }: { pid: string; current: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const { data } = useFetch(() => api.get('/admin/forms'), []); const [id, setId] = useState(''); const [busy, setBusy] = useState(false);
  const list = (data?.forms ?? []).filter((x: any) => x.status === 'Published' && x.id !== current);
  async function save() { setBusy(true); try { await api.put(`/admin/employees/${pid}/form`, { formId: id }); toast('Questionnaire changed.'); onClose(); onSaved(); } catch (e: any) { toast(e.message, 'error'); setBusy(false); } }
  return <Modal title="Change questionnaire" description="Everyone who rates this employee gets the new questionnaire. You can change it only until the evaluations are sent." onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!id} onClick={save}>Save</Button></>}>
    {!data ? <Loading rows={2} /> : !list.length ? <p>There is no other published form. Create one in Forms first.</p> : <Field label="New questionnaire" required>{(i) => <select id={i} className="select" style={{ width: '100%' }} value={id} onChange={(e) => setId(e.target.value)}><option value="">Select a form</option>{list.map((x: any) => <option key={x.id} value={x.id}>{x.name} (version {x.version}) · {plural(x.questions, 'question')}</option>)}</select>}</Field>}</Modal>;
}

function ManagerDialog({ pid, current, onClose, onSaved }: { pid: string; current: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const { data } = useFetch(() => api.get(`/admin/employees/${pid}/raters`), [pid]); const [id, setId] = useState(''); const [busy, setBusy] = useState(false);
  async function save() { setBusy(true); try { await api.put(`/admin/employees/${pid}/manager`, { managerId: id }); toast('Manager changed.'); onClose(); onSaved(); } catch (e: any) { toast(e.message, 'error'); setBusy(false); } }
  return <Modal title="Change manager" description="The new manager takes over for this cycle. If the evaluations are not sent yet, they are asked to confirm first. This does not change Salesforce." onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!id} onClick={save}>Save</Button></>}>
    {!data ? <Loading rows={2} /> : <Field label="New manager" required>{(i) => <select id={i} className="select" style={{ width: '100%' }} value={id} onChange={(e) => setId(e.target.value)}><option value="">Select a manager</option>{data.managers.filter((x: any) => x.id !== current).map((x: any) => <option key={x.id} value={x.id}>{x.name} · {x.title}</option>)}</select>}</Field>}</Modal>;
}

export function HrForm() {
  const { id } = useParams(); const { data, error } = useFetch(() => api.get(`/admin/evaluations/${id}`), [id]);
  if (error) return <ErrorState error={error} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  return <><PageHeader title={`Evaluation of ${data.employee.name}`} subtitle={`Written by ${data.rater}`} crumbs={[{ label: 'Admin', to: '/admin/cycles' }, { label: data.employee.name, to: `/admin/employees/${data.participantId}` }, { label: 'Form' }]} />
    {data.anonymous && <div className="callout warn" style={{ marginBottom: 16 }}><Lock size={16} /><span>This form is anonymous to everyone else. Your view was logged. Do not share who wrote it.</span></div>}<SubmittedForm data={data} /></>;
}
