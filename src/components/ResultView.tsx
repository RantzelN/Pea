import type { ReactNode } from 'react';
import { EyeOff } from 'lucide-react';
import { Badge, Empty, Rating } from './ui';
import { fmtDateTime, initials, plural } from '../lib/format';

/** The 360 result, shared by My Results, My Team, Approvals and Admin. It never contains rater names. */
export function ResultView({ data, aside, employeeView }: { data: any; aside?: ReactNode; employeeView?: boolean }) {
  const r = data.result;
  return (
    <div className="stack">
      <div className="card pad result-hero">
        <span className="avatar lg">{initials(data.employee.name)}</span>
        <div style={{ flex: '1 1 220px' }}><h2>{data.employee.name}</h2><p className="muted">{data.employee.title} · Manager: {data.manager?.name}{data.form && ` · ${data.form}`}</p><div style={{ marginTop: 6 }}><Badge>{data.status}</Badge></div></div>
        <div className="hero-rating"><span className="muted">{data.changedRating != null ? 'Changed rating' : 'Overall rating'}</span><Rating value={data.rating} big />{!employeeView && data.changedRating != null && <span className="cell-sub">Original: {r.overall.toFixed(2)}</span>}</div>
      </div>
      {data.returnNote && !employeeView && <div className="callout warn"><span><b>Returned by the Tower Head:</b> {data.returnNote}</span></div>}
      {aside}
      {!r ? <div className="card"><Empty title="No result yet" text={`${data.progress?.done ?? 0} of ${data.progress?.total ?? 0} evaluations submitted. The result appears when all are in, or after the due date.`} /></div> : (
        <>
          <div className="card">
            <div className="section-head"><div><span className="section-title">Ratings by group</span><p>Peer ratings are averages, shown without names.</p></div></div>
            <div className="table-wrap"><table className="table"><thead><tr><th>Group</th><th>Average</th><th>Responses</th><th>Share of rating</th></tr></thead>
              <tbody>{r.groups.filter((g: any) => g.responses > 0 || ['self', 'manager'].includes(g.key)).map((g: any) => (
                <tr key={g.key}><td className="cell-main">{g.label}</td><td>{g.average != null ? <Rating value={g.average} /> : <span className="muted row"><EyeOff size={14} />{g.anonymous ? 'Hidden: too few responses' : 'Not submitted'}</span>}</td><td className="mono">{g.responses}</td><td className="mono">{g.enough ? `${g.weightUsed}%` : '—'}</td></tr>))}</tbody></table></div>
          </div>
          <div className="card">
            <div className="section-head"><span className="section-title">Ratings by skill</span></div>
            <div className="table-wrap"><table className="table"><thead><tr><th>Skill</th>{r.groups.filter((g: any) => g.enough).map((g: any) => <th key={g.key} className="num">{g.label}</th>)}</tr></thead>
              <tbody>{r.competencies.map((c: any) => <tr key={c.name}><td className="cell-main">{c.name}</td>{r.groups.filter((g: any) => g.enough).map((g: any) => <td key={g.key} className="num">{c.scores[g.key].toFixed(2)}</td>)}</tr>)}</tbody></table></div>
          </div>
          {r.comments.length > 0 && <div className="card"><div className="section-head"><span className="section-title">Comments</span></div>
            <div className="comment-grid">{r.comments.map((g: any) => <div key={g.key}><h3>{g.label}</h3>{g.items.map((i: any) => <div key={i.prompt}><div className="label">{i.prompt}</div><ul>{i.texts.map((t: string, k: number) => <li key={k}>{t}</li>)}</ul></div>)}</div>)}</div></div>}
        </>
      )}
      {data.summary && <div className="card pad"><div className="section-title">Manager's summary</div><p style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{data.summary}</p></div>}
      {data.goals?.length > 0 && <div className="card pad"><div className="section-title">{plural(data.goals.length, 'goal')} for the next cycle</div><ul className="plain-list">{data.goals.map((g: string, i: number) => <li key={i}>{g}</li>)}</ul></div>}
      {data.employeeComment && <div className="card pad"><div className="section-title">Employee's comment</div><p style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{data.employeeComment}</p></div>}
      {!employeeView && data.history?.length > 0 && <details className="card pad"><summary className="section-title">History</summary><ul className="history-list" style={{ listStyle: 'none', margin: '10px 0 0', padding: 0 }}>{data.history.map((x: any, i: number) => <li key={i}><b>{x.action}</b> <span className="muted">· {x.byName} · {fmtDateTime(x.at)}</span>{x.remarks && <div>{x.remarks}</div>}</li>)}</ul></details>}
    </div>
  );
}
