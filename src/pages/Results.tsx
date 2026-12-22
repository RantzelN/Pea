import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Check, Star } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { fmtDate } from '../lib/format';
import { Badge, Button, ConfirmDialog, Empty, ErrorState, Loading, PageHeader, Rating, useFetch } from '../components/ui';
import { ResultView } from '../components/ResultView';

export function MyResults() {
  const { data, error, reload } = useFetch(() => api.get('/results'), []);
  return (
    <>
      <PageHeader title="My Results" subtitle="Your results appear here after your manager shares them with you." crumbs={[{ label: 'My Results' }]} />
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <div className="card"><Loading /></div> : (
        <div className="stack">
          {data.inProgress.map((p: any) => <div className="callout info" key={p.id}><span><b>{p.cycle}</b> is in progress. Your result is not ready yet.</span></div>)}
          <div className="card">{data.results.length === 0 ? <Empty icon={<Star size={20} />} title="No results yet" /> : data.results.map((r: any) => (
            <div className="task" key={r.id}><div className="task-main"><b>{r.cycle.name}</b><div className="cell-sub">{fmtDate(r.cycle.startDate)} to {fmtDate(r.cycle.dueDate)}</div></div><Rating value={r.rating} /><Badge tone={r.status === 'Shared' ? 'warning' : 'success'}>{r.status === 'Shared' ? 'New' : 'Acknowledged'}</Badge><Link className={`btn ${r.status === 'Shared' ? 'primary' : 'secondary'} sm`} to={`/results/${r.id}`} aria-label={`View ${r.cycle.name}`}>View<ArrowRight size={14} /></Link></div>))}</div>
        </div>)}
    </>
  );
}

export function MyResult() {
  const { pid } = useParams(); const toast = useToast();
  const { data, error, reload } = useFetch(() => api.get(`/results/${pid}`), [pid]);
  const [ack, setAck] = useState(false); const [comment, setComment] = useState('');
  if (error) return <ErrorState error={error} />;
  if (!data) return <div className="card"><Loading rows={6} /></div>;
  return (
    <>
      <PageHeader title={data.cycle.name} crumbs={[{ label: 'My Results', to: '/results' }, { label: data.cycle.name }]} />
      <ResultView data={data} employeeView aside={data.status === 'Shared'
        ? <div className="callout brand"><span style={{ flex: '1 1 260px' }}>Please confirm that you have seen this result. It does not mean you agree with it.</span><Button variant="primary" onClick={() => setAck(true)}><Check size={16} />Acknowledge</Button></div>
        : <div className="callout info"><Check size={16} /><span>{data.acknowledgedAt ? `You acknowledged this result on ${fmtDate(data.acknowledgedAt)}.` : 'You acknowledged this result.'}</span></div>} />
      {ack && <ConfirmDialog title="Acknowledge your result" description="Your manager will see your comment, if you add one." confirmLabel="Acknowledge" onClose={() => setAck(false)}
        onConfirm={async () => { try { await api.post(`/results/${pid}/acknowledge`, { comment }); toast('Thank you. Your result is acknowledged.'); reload(); } catch (e: any) { toast(e.message, 'error'); throw e; } }}>
        <div className="field"><label htmlFor="ack-comment">Comment (optional)</label><textarea id="ack-comment" className="textarea" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} /></div>
      </ConfirmDialog>}
    </>
  );
}
