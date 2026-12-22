import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { BadgeCheck, CheckCircle2, Pencil, RotateCcw, Undo2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useToast } from '../lib/toast';
import { plural } from '../lib/format';
import { Badge, Button, ConfirmDialog, CycleSelect, Empty, ErrorState, Field, Loading, PageHeader, Rating, SearchInput, StatCard, useFetch } from '../components/ui';
import { ResultView } from '../components/ResultView';

export function Approvals() {
  const toast = useToast(); const [sp, setSp] = useSearchParams(); const cycle = sp.get('cycle') ?? '';
  const { data, error, reload } = useFetch(() => api.get(`/approvals${qs({ cycle })}`), [cycle]);
  // Stay on the cycle the server opened, also after its last task is done.
  useEffect(() => { if (!cycle && data) setSp({ cycle: data.cycle.id }, { replace: true }); }, [cycle, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState(''); const [show, setShow] = useState('waiting'); const [sel, setSel] = useState<string[]>([]); const [ask, setAsk] = useState(false);
  useEffect(() => setSel([]), [cycle, show, q]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  const waiting = data.rows.filter((r: any) => r.status === 'For Approval'); const done = data.rows.filter((r: any) => ['Approved', 'Shared', 'Acknowledged'].includes(r.status)); const overdue = data.rows.filter((r: any) => r.overdueManager);
  const rows = (show === 'waiting' ? waiting : show === 'done' ? done : data.rows).filter((r: any) => `${r.employee.name} ${r.employee.id}`.toLowerCase().includes(q.toLowerCase()));
  const can = rows.filter((r: any) => r.status === 'For Approval' && data.cycle.status !== 'Closed'); const all = can.length > 0 && can.every((r: any) => sel.includes(r.id));
  return (
    <>
      <PageHeader title="Approvals" subtitle="Approve the final ratings. Approved ratings go to Salesforce and Salary Adjustment." crumbs={[{ label: 'Approvals' }]} actions={<CycleSelect value={data.cycle.id} cycles={data.cycles} onChange={(id) => setSp({ cycle: id })} />} />
      <div className="stack">
        <div className="grid cols-3"><StatCard label="Waiting for you" value={waiting.length} /><StatCard label="Approved" value={done.length} /><StatCard label="Still being evaluated or reviewed" value={data.rows.length - waiting.length - done.length} /></div>
        {overdue.length > 0 && <div className="callout warn"><span><b>{plural(overdue.length, 'manager evaluation')} overdue:</b> {overdue.map((r: any) => `${r.manager.name} for ${r.employee.name}`).join(', ')}. Please follow up.</span></div>}
        <div className="card">
          <div className="toolbar"><SearchInput value={q} onChange={setQ} placeholder="Search by name or ID" />
            <select className="select" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}><option value="waiting">Waiting for approval</option><option value="done">Approved</option><option value="all">Everyone</option></select><span className="spacer" />
            <Button variant="primary" disabled={!sel.length} onClick={() => setAsk(true)}><BadgeCheck size={16} />Approve{sel.length ? ` (${sel.length})` : ''}</Button></div>
          {rows.length === 0 ? <Empty icon={<CheckCircle2 size={20} />} title={show === 'waiting' && !q ? 'Nothing is waiting for your approval' : 'No employees match'} /> : (
            <div className="table-wrap"><table className="table"><thead><tr><th style={{ width: 1 }}><input type="checkbox" aria-label="Select all" disabled={!can.length} checked={all} onChange={() => setSel(all ? [] : can.map((r: any) => r.id))} /></th><th>Employee</th><th>Manager</th><th>Status</th><th>Rating</th><th className="actions">Action</th></tr></thead>
              <tbody>{rows.map((r: any) => (
                <tr key={r.id} className={sel.includes(r.id) ? 'selected' : ''}><td>{can.includes(r) && <input type="checkbox" aria-label={`Select ${r.employee.name}`} checked={sel.includes(r.id)} onChange={() => setSel(sel.includes(r.id) ? sel.filter((x) => x !== r.id) : [...sel, r.id])} />}</td>
                  <td><div className="cell-main">{r.employee.name}</div><div className="cell-sub">{r.employee.id} · {r.employee.title}</div></td><td>{r.manager.name}</td><td><Badge>{r.status}</Badge></td><td><Rating value={r.rating} />{r.changed && <div className="cell-sub">Changed</div>}</td>
                  <td className="actions">{!['Preparing', 'Evaluating', 'Manager Review'].includes(r.status) && <Link className="btn secondary sm" to={`/approvals/${r.id}`} aria-label={`Open ${r.employee.name}`}>Open</Link>}</td></tr>))}</tbody></table></div>)}
        </div>
      </div>
      {ask && <ConfirmDialog title={`Approve ${plural(sel.length, 'rating')}?`} description="The ratings go to Salesforce and Salary Adjustment. You can reopen a rating until HR closes the cycle." confirmLabel="Approve" onClose={() => setAsk(false)}
        onConfirm={async () => { try { const r = await api.post('/approvals/approve', { ids: sel }); toast(`${plural(r.approved, 'rating')} approved.`); setSel([]); reload(); } catch (e: any) { toast(e.message, 'error'); throw e; } }} />}
    </>
  );
}

export function ApprovalDetail() {
  const { pid } = useParams(); const toast = useToast();
  const { data, error, reload } = useFetch(() => api.get(`/approvals/${pid}`), [pid]);
  const [dlg, setDlg] = useState<string | null>(null); const [rating, setRating] = useState(''); const [gone, setGone] = useState(false);
  if (gone) return <div className="card"><Empty icon={<CheckCircle2 size={20} />} title="Returned to the manager" text="You will be notified when it is submitted again." action={<Link className="btn primary" to="/approvals">Back to Approvals</Link>} /></div>;
  if (error) return <ErrorState error={error} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  const run = (path: string, body: any, msg: string) => async (remarks: string) => { try { await api.post(path === 'approve' ? '/approvals/approve' : `/approvals/${pid}/${path}`, { ...body, remarks }); toast(msg); if (path === 'return') setGone(true); else reload(); } catch (e: any) { toast(e.message, 'error'); throw e; } };
  const open = data.cycle.status !== 'Closed'; const remarks = { required: true };
  const panel = !open ? null : data.status === 'For Approval' ? (
    <div className="callout brand"><Button variant="primary" onClick={() => setDlg('approve')}><BadgeCheck size={16} />Approve {data.rating.toFixed(2)}</Button><span className="spacer" />
      <Button onClick={() => { setRating(data.rating.toFixed(2)); setDlg('change'); }}><Pencil size={16} />Change rating</Button>{data.changedRating != null && <Button onClick={() => setDlg('restore')}><RotateCcw size={16} />Restore original</Button>}<Button onClick={() => setDlg('return')}><Undo2 size={16} />Return to manager</Button></div>
  ) : <div className="callout info"><span style={{ flex: '1 1 240px' }}>{data.delivery?.status === 'Failed' ? 'Approved, but it could not be sent to Salesforce yet. System Admin has been notified.' : 'Approved and sent to Salesforce and Salary Adjustment (simulated).'}</span><Button onClick={() => setDlg('reopen')}><RotateCcw size={16} />Reopen</Button></div>;
  return (
    <>
      <PageHeader title={data.employee.name} subtitle={data.cycle.name} crumbs={[{ label: 'Approvals', to: `/approvals?cycle=${data.cycle.id}` }, { label: data.employee.name }]} />
      <ResultView data={data} aside={panel} />
      {dlg === 'approve' && <ConfirmDialog title={`Approve a rating of ${data.rating.toFixed(2)}?`} description="It goes to Salesforce and Salary Adjustment." confirmLabel="Approve" onClose={() => setDlg(null)} onConfirm={run('approve', { ids: [pid] }, 'Rating approved.')} />}
      {dlg === 'change' && <ConfirmDialog title="Change rating" description={`The original rating of ${data.result.overall.toFixed(2)} is always kept.`} confirmLabel="Change rating" remarks={remarks} onClose={() => setDlg(null)} onConfirm={run('change-rating', { rating }, 'Rating changed.')}><Field label="New rating (1 to 5)" required>{(i) => <input id={i} className="input" type="number" min={1} max={5} step={0.01} value={rating} onChange={(e) => setRating(e.target.value)} />}</Field></ConfirmDialog>}
      {dlg === 'restore' && <ConfirmDialog title="Restore the original rating?" description={`The rating goes back to ${data.result.overall.toFixed(2)}.`} confirmLabel="Restore" remarks={remarks} onClose={() => setDlg(null)} onConfirm={run('restore-rating', {}, 'Original rating restored.')} />}
      {dlg === 'return' && <ConfirmDialog title={`Return to ${data.manager.name}?`} description="The manager can update the summary and submit it again." confirmLabel="Return" remarks={remarks} onClose={() => setDlg(null)} onConfirm={run('return', {}, 'Returned to the manager.')} />}
      {dlg === 'reopen' && <ConfirmDialog title="Reopen this rating?" description="It goes back to For Approval. When you approve it again, a correction is sent. The employee cannot see the result until it is shared again." confirmLabel="Reopen" remarks={remarks} onClose={() => setDlg(null)} onConfirm={run('reopen', {}, 'Rating reopened.')} />}
    </>
  );
}
