import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Plus, Rocket, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { fmtDate, plural } from '../lib/format';
import { Badge, Button, ErrorState, Field, Loading, PageHeader, useFetch } from '../components/ui';
import { AdminTabs } from '../components/AdminTabs';

export function Forms() {
  const toast = useToast(); const nav = useNavigate();
  const { data, error, reload } = useFetch(() => api.get('/admin/forms'), []);
  const copy = async (id: string) => { try { const f = await api.post(`/admin/forms/${id}/copy`); toast('Copy created.'); nav(`/admin/forms/${f.id}`); } catch (e: any) { toast(e.message, 'error'); } };
  return (
    <>
      <PageHeader title="Admin" crumbs={[{ label: 'Admin' }, { label: 'Forms' }]} actions={<Link className="btn primary" to="/admin/forms/new"><Plus size={16} />New form</Link>} />
      <AdminTabs />
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <div className="card"><Loading /></div> : (
        <div className="card"><div className="table-wrap"><table className="table"><thead><tr><th>Form</th><th>Version</th><th>Status</th><th>Questions</th><th>Updated</th><th className="actions">Action</th></tr></thead>
          <tbody>{data.forms.map((f: any) => <tr key={f.id}><td><div className="cell-main">{f.name}</div><div className="cell-sub">Used in {plural(f.usedBy, 'cycle')}</div></td><td className="mono">{f.version}</td><td><Badge>{f.status}</Badge></td><td className="mono">{f.questions}</td><td>{fmtDate(f.updatedAt)}</td>
            <td className="actions"><Button size="sm" aria-label={`Copy ${f.name} version ${f.version}`} onClick={() => copy(f.id)}><Copy size={14} />Copy</Button> <Link className="btn secondary sm" to={`/admin/forms/${f.id}`} aria-label={`Open ${f.name} version ${f.version}`}>{f.status === 'Replaced' ? 'View' : 'Edit'}</Link></td></tr>)}</tbody></table></div></div>)}
    </>
  );
}

const newSection = () => ({ name: '', questions: [{ text: '' }] });
export function FormBuilder() {
  const { id } = useParams(); const nav = useNavigate(); const toast = useToast();
  const { data, error, loading } = useFetch(() => (id ? api.get(`/admin/forms/${id}`) : Promise.resolve({ name: '', status: 'New', version: 1, competencies: [newSection()] })), [id]);
  const [f, setF] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  useEffect(() => { setF(data ? JSON.parse(JSON.stringify(data)) : null); setErr(''); }, [data]);
  if (error) return <ErrorState error={error} />;
  if (loading || !f) return <div className="card"><Loading rows={6} /></div>;
  const ro = f.status === 'Replaced';
  const upd = (fn: (d: any) => void) => setF((s: any) => { const d = JSON.parse(JSON.stringify(s)); fn(d); return d; });
  const count = f.competencies.reduce((a: number, c: any) => a + c.questions.length, 0);
  async function save(publish: boolean) {
    setErr(''); setBusy(publish ? 'publish' : 'save');
    try {
      const r = !id ? await api.post('/admin/forms', { ...f, publish }) : publish ? await api.post(`/admin/forms/${id}/publish`, f) : await api.put(`/admin/forms/${id}`, f);
      toast(publish ? `Version ${r.version} published.` : 'Draft saved.');
      if (publish) nav('/admin/forms'); else { setF(r); if (r.id !== id) nav(`/admin/forms/${r.id}`, { replace: true }); }
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  }
  return (
    <>
      <PageHeader title={id ? data.name || 'Form' : 'New form'} subtitle={id ? `Version ${f.version} · ${f.status}` : 'Rating questions, grouped into sections.'} crumbs={[{ label: 'Admin', to: '/admin/forms' }, { label: 'Forms', to: '/admin/forms' }, { label: id ? 'Edit' : 'New' }]} />
      <div className="stack" style={{ maxWidth: 860 }}>
        {f.status === 'Published' && <div className="callout info">Saving creates version {f.version + 1}. Cycles that already use this version do not change.</div>}
        {ro && <div className="callout info">This version was replaced by a newer one and is read-only.</div>}
        <div className="card pad"><Field label="Form name" required>{(i) => <input id={i} className="input" disabled={ro} value={f.name} onChange={(e) => upd((d) => { d.name = e.target.value; })} />}</Field></div>
        {f.competencies.map((c: any, ci: number) => (
          <div className="card pad stack" key={ci}>
            <div className="row" style={{ alignItems: 'flex-end' }}><div style={{ flex: 1 }}><Field label={`Section ${ci + 1}`} required>{(i) => <input id={i} className="input" disabled={ro} placeholder="For example, Teamwork" value={c.name} onChange={(e) => upd((d) => { d.competencies[ci].name = e.target.value; })} />}</Field></div>
              {!ro && <button className="icon-btn danger" aria-label={`Delete section ${ci + 1}`} disabled={f.competencies.length < 2} onClick={() => upd((d) => { d.competencies.splice(ci, 1); })}><Trash2 size={17} /></button>}</div>
            {c.questions.map((q: any, qi: number) => <div className="row" key={qi}><input className="input" disabled={ro} aria-label={`Section ${ci + 1} question ${qi + 1}`} placeholder="Rated from 1 to 5" value={q.text} onChange={(e) => upd((d) => { d.competencies[ci].questions[qi].text = e.target.value; })} />{!ro && <button className="icon-btn sm danger" aria-label={`Delete section ${ci + 1} question ${qi + 1}`} disabled={c.questions.length < 2} onClick={() => upd((d) => { d.competencies[ci].questions.splice(qi, 1); })}><Trash2 size={16} /></button>}</div>)}
            {!ro && <div><Button size="sm" onClick={() => upd((d) => { d.competencies[ci].questions.push({ text: '' }); })}><Plus size={14} />Add question</Button></div>}
          </div>))}
        {!ro && <div className="row wrap"><Button onClick={() => upd((d) => { d.competencies.push(newSection()); })}><Plus size={16} />Add section</Button><span className={count > 15 ? 'err-text' : 'help'}>{plural(count, 'question')}{count > 15 ? '. 10 to 15 is easier to complete.' : ''}</span></div>}
        <p className="help">Every form ends with two optional comment boxes: "What does this person do well?" and "What could they improve?"</p>
      </div>
      {!ro && <div className="sticky-actions">{err && <span className="err-text" role="alert" style={{ marginRight: 'auto' }}>{err}</span>}<span className="spacer" /><Button onClick={() => nav('/admin/forms')}>Cancel</Button><Button loading={busy === 'save'} onClick={() => save(false)}><Save size={16} />Save draft</Button><Button variant="primary" loading={busy === 'publish'} onClick={() => save(true)}><Rocket size={16} />Publish</Button></div>}
    </>
  );
}
