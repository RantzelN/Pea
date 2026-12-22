import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, RefreshCw } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useToast } from '../lib/toast';
import { fmtDateTime, plural } from '../lib/format';
import { Badge, Button, Empty, ErrorState, Loading, PageHeader, Pagination, SearchInput, useFetch } from '../components/ui';
import { AdminTabs } from '../components/AdminTabs';

export function SystemAdmin() {
  const toast = useToast();
  const { data: s, error: sErr, reload: reloadS } = useFetch(() => api.get('/admin/system'), []);
  const [q, setQ] = useState(''); const [dq, setDq] = useState(''); const [area, setArea] = useState(''); const [dir, setDir] = useState('desc'); const [page, setPage] = useState(1); const [busy, setBusy] = useState('');
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  const { data, error, reload } = useFetch(() => api.get(`/admin/change-logs${qs({ q: dq, area, dir, page, pageSize: 10 })}`), [dq, area, dir, page]);
  const run = (key: string, msg: (r: any) => string) => async () => { setBusy(key); try { toast(msg(await api.post(`/admin/system/${key}`))); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); reloadS(); reload(); } };
  return (
    <>
      <PageHeader title="Admin" crumbs={[{ label: 'Admin' }, { label: 'Data and logs' }]} />
      <AdminTabs />
      <div className="stack">
        <div className="callout info">Salesforce, Salary Adjustment and email are not connected in this build. Everything below is simulated.</div>
        {sErr ? <ErrorState error={sErr} onRetry={reloadS} /> : !s ? <div className="card"><Loading /></div> : (
          <div className="grid cols-3">
            <div className="card pad stack sm"><div className="row"><b>Employee data</b><span className="spacer" /><Badge tone={s.sync.status === 'OK' ? 'success' : 'danger'}>{s.sync.status}</Badge></div><p className="muted">Syncs from Salesforce every day. Last: {fmtDateTime(s.sync.last)}</p><div><Button size="sm" loading={busy === 'sync'} onClick={run('sync', () => 'Sync complete (simulated).')}><RefreshCw size={14} />Sync now</Button></div></div>
            <div className="card pad stack sm"><div className="row"><b>Ratings sent</b><span className="spacer" /><Badge tone={s.failed.length ? 'danger' : 'success'}>{s.failed.length ? `${s.failed.length} failed` : 'OK'}</Badge></div><p className="muted">{plural(s.sent, 'rating')} sent after approval.{s.failed.length > 0 && ` Not sent: ${s.failed.map((f: any) => f.employee).join(', ')}.`}</p>{s.failed.length > 0 && <div><Button size="sm" variant="primary" loading={busy === 'retry'} onClick={run('retry', (r) => (r.failed ? `${r.failed} still failing.` : 'All ratings sent (simulated).'))}><RefreshCw size={14} />Try again</Button></div>}</div>
            <div className="card pad stack sm"><b>Emails</b><p className="muted">{plural(s.emails, 'email')} recorded, none delivered.</p>{s.latestEmails.slice(0, 2).map((m: any, i: number) => <div className="cell-sub" key={i}>{m.toName}: {m.subject}</div>)}</div>
          </div>)}
        <div className="card">
          <div className="section-head"><span className="section-title">Change log</span></div>
          <div className="toolbar"><SearchInput value={q} onChange={setQ} placeholder="Search by person or action" /><select className="select" aria-label="Area" value={area} onChange={(e) => { setArea(e.target.value); setPage(1); }}><option value="">All areas</option>{(data?.areas ?? []).map((a: string) => <option key={a}>{a}</option>)}</select></div>
          {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : data.rows.length === 0 ? <Empty title="No changes match" /> : (
            <div className="table-wrap"><table className="table"><thead><tr><th aria-sort={dir === 'asc' ? 'ascending' : 'descending'}><button className="th-btn" onClick={() => { setDir(dir === 'asc' ? 'desc' : 'asc'); setPage(1); }}>Date{dir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />}</button></th><th>Done by</th><th>Action</th><th>About</th></tr></thead>
              <tbody>{data.rows.map((r: any) => <tr key={r.id}><td className="mono">{fmtDateTime(r.date)}</td><td>{r.actorName}</td><td><div className="cell-main">{r.action}</div>{r.detail && <div className="cell-sub">{r.detail}</div>}</td><td>{r.subject || '—'}</td></tr>)}</tbody></table></div>)}
          {data && data.total > 10 && <Pagination page={page} pageSize={10} total={data.total} onPage={setPage} />}
        </div>
      </div>
    </>
  );
}
