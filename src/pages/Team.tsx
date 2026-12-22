import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, Pencil, Send, Share2, Undo2, X, Users } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useToast } from '../lib/toast';
import { fmtDate, plural } from '../lib/format';
import { Badge, Button, ConfirmDialog, CycleSelect, Empty, ErrorState, Field, Loading, PageHeader, Rating, useFetch } from '../components/ui';
import { ResultView } from '../components/ResultView';
import { RatersDialog } from '../components/RatersDialog';

const NEXT: Record<string, string> = { 'Manager Review': 'Review', Approved: 'Discuss and share' };

export function MyTeam() {
  const toast = useToast(); const [sp, setSp] = useSearchParams(); const cycle = sp.get('cycle') ?? '';
  const { data, error, reload } = useFetch(() => api.get(`/team${qs({ cycle })}`), [cycle]);
  // Stay on the cycle the server opened, also after its last task is done.
  useEffect(() => { if (!cycle && data) setSp({ cycle: data.cycle.id }, { replace: true }); }, [cycle, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const [edit, setEdit] = useState<string | null>(null); const [reject, setReject] = useState<any>(null); const [busy, setBusy] = useState('');
  const rejected = (data?.rows ?? []).filter((r: any) => r.rejected);
  async function confirm(ids: string[]) {
    setBusy(ids.length > 1 ? 'all' : ids[0]);
    try {
      const r = await api.post('/team/confirm', { ids });
      toast(`${plural(r.confirmed, 'team member')} confirmed. ${data.cycle.status === 'Active' ? 'You can now evaluate them in My Tasks.' : `You can evaluate them from ${fmtDate(data.cycle.startDate)}.`}`); reload();
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  }
  async function undo(id: string) { setBusy(id); try { await api.post(`/team/${id}/undo-reject`); toast('Rejection removed.'); reload(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); } }
  return (
    <>
      <PageHeader title="My Team" subtitle={data ? `${data.cycle.name} · evaluations due ${fmtDate(data.cycle.dueDate)}` : ' '} crumbs={[{ label: 'My Team' }]} actions={data && <CycleSelect value={data.cycle.id} cycles={data.cycles} onChange={(id) => setSp({ cycle: id })} />} />
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <div className="card"><Loading /></div> : (
        <div className="stack lg">
          {data.toConfirm.length > 0 && (
            <section className="card" aria-label="Confirm your team members">
              <div className="section-head"><div style={{ flex: '1 1 260px' }}><span className="section-title">Are these your team members?</span><p>Confirm the people who report to you, and reject anyone who does not. You can evaluate them only after you confirm.</p></div>{data.toConfirm.length > 1 && <Button variant="primary" loading={busy === 'all'} disabled={!!busy} onClick={() => confirm(data.toConfirm.map((x: any) => x.id))}><Check size={16} />Confirm all ({data.toConfirm.length})</Button>}</div>
              {data.toConfirm.map((x: any) => (
                <div className="task" key={x.id}><div className="task-main"><b>{x.employee.name}</b><div className="cell-sub">{x.employee.title} · {x.employee.project}</div>
                  <div className="chips member-peers"><span className="cell-sub">Peers who will evaluate them:</span>{x.peers.map((p: any) => <span className="tag" key={p.id}>{p.name}</span>)}
                    <button type="button" className="link-btn" onClick={() => setEdit(x.id)} aria-label={`Change peers for ${x.employee.name}`}><Pencil size={13} />Assign peers</button>
                    {x.peers.length < data.minResponses.peer && <span className="err-text row"><AlertTriangle size={13} />{x.peers.length === 0 ? 'No peers suggested.' : 'Fewer than 3 peers.'} Peer feedback will not count.</span>}</div></div>
                  <Button size="sm" variant="danger-outline" disabled={!!busy} onClick={() => setReject(x)} aria-label={`Reject ${x.employee.name}`}><X size={14} />Reject</Button>
                  <Button size="sm" variant="primary" loading={busy === x.id} disabled={!!busy} onClick={() => confirm([x.id])} aria-label={`Confirm ${x.employee.name}`}><Check size={14} />Confirm</Button></div>))}
            </section>)}
          {rejected.length > 0 && (
            <section className="card" aria-label="Rejected"><div className="section-head"><div><span className="section-title">Rejected</span><p>HR Admin will move them to the right manager or remove them. You do not need to evaluate them.</p></div></div>
              {rejected.map((r: any) => <div className="task" key={r.id}><div className="task-main"><b>{r.employee.name}</b><div className="cell-sub">Your reason: {r.rejected.reason}</div></div>{data.cycle.status !== 'Closed' && <Button size="sm" loading={busy === r.id} disabled={!!busy} onClick={() => undo(r.id)} aria-label={`Undo rejection of ${r.employee.name}`}><Undo2 size={14} />Undo</Button>}</div>)}
            </section>)}
          <section className="card" aria-label="Direct reports"><div className="section-head"><span className="section-title">Your direct reports</span></div>
            {data.rows.length === rejected.length ? <Empty title="No direct reports in this cycle" /> : <TeamTable rows={data.rows.filter((r: any) => !r.rejected)} own onAssign={setEdit} />}</section>
          {data.organization.length > 0 && <details className="card"><summary className="section-head" style={{ borderBottom: 0 }}><span className="section-title">Rest of your organization ({data.organization.length})</span></summary><TeamTable rows={data.organization} /></details>}
        </div>)}
      {edit && <RatersDialog url={`/team/${edit}/raters`} onClose={() => setEdit(null)} onSaved={reload} />}
      {reject && <ConfirmDialog danger title={`Reject ${reject.employee.name}?`} description="Use this if they do not report to you. You will not evaluate them, and HR Admin will be asked to fix it." confirmLabel="Reject" remarks={{ required: true, label: 'Reason' }} onClose={() => setReject(null)}
        onConfirm={async (remarks) => { try { await api.post(`/team/${reject.id}/reject`, { remarks }); toast(`${reject.employee.name} rejected. HR Admin has been notified.`); reload(); } catch (e: any) { toast(e.message, 'error'); throw e; } }} />}
    </>
  );
}

function TeamTable({ rows, own, onAssign }: { rows: any[]; own?: boolean; onAssign?: (id: string) => void }) {
  return (
    <div className="table-wrap"><table className="table"><thead><tr><th>Employee</th>{!own && <th>Manager</th>}<th>Status</th><th>Evaluations in</th>{own && <><th>Rating</th><th className="actions">Action</th></>}</tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id}><td><div className="cell-main">{r.employee.name}</div><div className="cell-sub">{r.employee.title}</div></td>{!own && <td>{r.manager.name}</td>}
          <td><Badge>{r.status}</Badge>{own && r.status === 'Preparing' && <div className="cell-sub">{r.confirmed ? 'Confirmed' : 'Waiting for you to confirm'}</div>}{r.overdueManager && own && <div className="err-text">Your evaluation is overdue</div>}</td><td className="mono">{r.progress.total ? `${r.progress.done} of ${r.progress.total}` : '—'}</td>
          {own && <><td><Rating value={r.rating} /></td><td className="actions">{r.canAssignPeers && <Button size="sm" onClick={() => onAssign?.(r.id)} aria-label={`Assign peers for ${r.employee.name}`}><Users size={14} />Assign peers</Button>} <Link className={`btn ${NEXT[r.status] ? 'primary' : 'secondary'} sm`} to={`/team/${r.id}`} aria-label={`${NEXT[r.status] ?? 'View'} ${r.employee.name}`}>{NEXT[r.status] ?? 'View'}</Link></td></>}</tr>))}</tbody></table></div>
  );
}

export function TeamMember() {
  const { pid } = useParams(); const toast = useToast();
  const { data, error, reload } = useFetch(() => api.get(`/team/${pid}`), [pid]);
  const [summary, setSummary] = useState<string | null>(null); const [goals, setGoals] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [ret, setRet] = useState(false);
  if (error) return <ErrorState error={error} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  const first = data.employee.name.split(' ')[0]; const open = data.cycle.status !== 'Closed';
  async function act(path: string, body: any, msg: string) { setErr(''); setBusy(true); try { await api.post(`/team/${pid}/${path}`, body); toast(msg); reload(); window.scrollTo(0, 0); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }
  const text = summary ?? data.summary ?? '';
  let panel: JSX.Element | null = null;
  if (open && data.status === 'Manager Review') panel = (
    <div className="card pad stack">
      <Field label="Your summary" required error={err} hint={`${first} will see this when you share the result.`}>{(i) => <textarea id={i} className="textarea" maxLength={2000} value={text} onChange={(e) => setSummary(e.target.value)} placeholder="Main strengths, and what to work on next" />}</Field>
      <div className="row wrap"><Button variant="primary" loading={busy} onClick={() => act('submit', { summary: text }, 'Submitted for approval.')}><Send size={16} />Submit for approval</Button>
        {!data.selfReturned && data.result?.groups.find((g: any) => g.key === 'self')?.responses > 0 && <Button onClick={() => setRet(true)}><Undo2 size={16} />Return self-evaluation</Button>}</div>
      <p className="help">Concerned about peer feedback? Contact HR Admin, so raters stay anonymous.</p>
    </div>);
  if (open && data.status === 'Approved') panel = (
    <div className="card pad stack">
      <div><div className="section-title">Meet with {first}, then share the result</div><p className="muted">Agree on goals together. {first} sees the result only after you click Share.</p></div>
      <Field label="Goals for the next cycle" required error={err} hint="One goal per line.">{(i) => <textarea id={i} className="textarea" value={goals} onChange={(e) => setGoals(e.target.value)} />}</Field>
      <div><Button variant="primary" loading={busy} onClick={() => act('share', { goals: goals.split('\n') }, `Result shared with ${first}.`)}><Share2 size={16} />Share with {first}</Button></div>
    </div>);
  return (
    <>
      <PageHeader title={data.employee.name} subtitle={data.cycle.name} crumbs={[{ label: 'My Team', to: `/team?cycle=${data.cycle.id}` }, { label: data.employee.name }]} />
      <ResultView data={data} aside={panel} />
      {ret && <ConfirmDialog title={`Return ${first}'s self-evaluation?`} description={`${first} gets 5 working days to correct it. You can do this only once.`} confirmLabel="Return" remarks={{ required: true, label: 'What should they correct?' }} onClose={() => setRet(false)}
        onConfirm={async (remarks) => { try { await api.post(`/team/${pid}/return-self`, { remarks }); toast('Self-evaluation returned.'); reload(); } catch (e: any) { toast(e.message, 'error'); throw e; } }} />}
    </>
  );
}
