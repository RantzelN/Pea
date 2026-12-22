import { useState } from 'react';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { Button, ErrorState, Loading, Modal, SearchInput, useFetch } from './ui';

/** Choose peers. Self and manager are always included. */
export function RatersDialog({ url, onClose, onSaved }: { url: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { data, error } = useFetch(() => api.get(url), [url]);
  const [ids, setIds] = useState<string[] | null>(null); const [q, setQ] = useState(''); const [busy, setBusy] = useState(false);
  const picked = ids ?? data?.peers.map((p: any) => p.id) ?? [];
  const list = (data?.choices ?? []).filter((p: any) => `${p.name} ${p.title} ${p.project}`.toLowerCase().includes(q.toLowerCase())).sort((a: any, b: any) => Number(picked.includes(b.id)) - Number(picked.includes(a.id)) || a.name.localeCompare(b.name));
  async function save() { setBusy(true); try { await api.put(url, { peerIds: picked }); toast('Peers updated.'); onSaved(); onClose(); } catch (e: any) { toast(e.message, 'error'); setBusy(false); } }
  return (
    <Modal title={data ? `Peers for ${data.employee.name}` : 'Peers'} description={data?.locked?.length ? 'Evaluations are already sent, so you can add peers but not remove them. Up to 5 in total.' : 'Pick 3 to 5 people who worked closely with them. Their manager is already included, and people who report to them cannot be peers.'} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!data} onClick={save}>Save peers</Button></>}>
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <div className="stack">
          <SearchInput value={q} onChange={setQ} placeholder="Search people" />
          <div className="pick-list">{list.map((p: any) => { const on = picked.includes(p.id); return (
            <label key={p.id} className="check"><input type="checkbox" checked={on} disabled={data.locked?.includes(p.id) || (!on && picked.length >= data.max)} onChange={() => setIds(on ? picked.filter((x: string) => x !== p.id) : [...picked, p.id])} /><span><b>{p.name}</b> <span className="muted">· {p.title}</span></span></label>); })}</div>
          <span className={picked.length < data.min ? 'err-text' : 'help'}>{picked.length} of {data.max} selected.{picked.length < data.min ? ` With fewer than ${data.min}, peer feedback will not count.` : ''}</span>
        </div>)}
    </Modal>
  );
}
