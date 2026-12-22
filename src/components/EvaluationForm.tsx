import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CloudOff, Send } from 'lucide-react';
import { Badge, Button, ProgressBar } from './ui';
import { fmtDate } from '../lib/format';

type Answers = Record<string, any>;
const INTRO: Record<string, string> = {
  self: 'Rate your own work this year.', manager: 'You are their manager.', peer: 'You are their peer. They and their manager will not see your name. Only HR Level 3 can open individual forms, and each view is logged.',
};

function Header({ data }: { data: any }) {
  return (
    <div className="card pad">
      <div className="row wrap">
        <div style={{ flex: '1 1 240px' }}>
          <div className="section-title">{data.group === 'self' ? 'Your self-evaluation' : data.employee.name}</div>
          <p className="muted">{data.group === 'self' ? data.cycle.name : `${data.employee.title} · ${data.cycle.name}`}</p>
        </div>
        {data.readOnly ? <Badge>{data.status}</Badge> : <Badge tone="info">{`Due ${fmtDate(data.cycle.dueDate)}`}</Badge>}
      </div>
    </div>
  );
}

function Scale({ q, value, onChange, scale, readOnly, bad }: { q: any; value?: number; onChange?: (n: number) => void; scale: any[]; readOnly?: boolean; bad?: boolean }) {
  const picked = scale.find((s) => s.value === value);
  return (
    <fieldset className={`rate ${bad ? 'bad' : ''}`} id={`q-${q.id}`} disabled={readOnly}>
      <legend>{q.text}</legend>
      <div className="rate-row">
        <div className="scale">
          {scale.map((s) => <label key={s.value} title={s.label} className={readOnly ? 'ro' : ''}><input type="radio" name={q.id} value={s.value} aria-label={`${s.value} ${s.label}`} checked={value === s.value} onChange={() => onChange?.(s.value)} />{s.value}</label>)}
        </div>
        <span className="rate-label">{picked?.label ?? ''}</span>
      </div>
      {bad && <div className="err-text" role="alert">Choose a rating.</div>}
    </fieldset>
  );
}

/** Read-only copy of a submitted evaluation. */
export function SubmittedForm({ data }: { data: any }) {
  return (
    <div className="stack">
      <Header data={data} />
      {data.form.competencies.map((c: any) => <div className="card" key={c.id}><div className="section-head"><span className="section-title">{c.name}</span></div>{c.questions.map((q: any) => <Scale key={q.id} q={q} value={data.answers[q.id]} scale={data.scale} readOnly />)}</div>)}
      <div className="card pad stack">{data.comments.map((c: any) => <div key={c.id}><div className="label">{c.text}</div><p style={{ whiteSpace: 'pre-wrap' }}>{data.answers[c.id] || <span className="muted">No comment</span>}</p></div>)}</div>
    </div>
  );
}

/** One short page, saved automatically, then a review page before submitting. */
export function EvaluationForm({ data, onSave, onSubmit }: { data: any; onSave: (a: Answers) => Promise<any>; onSubmit: (a: Answers) => Promise<void> }) {
  const [answers, setAnswers] = useState<Answers>(data.answers ?? {});
  const [review, setReview] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [save, setSave] = useState<'idle' | 'saving' | 'saved' | 'error'>(data.savedAt ? 'saved' : 'idle');
  const questions = data.form.competencies.flatMap((c: any) => c.questions);
  const done = questions.filter((q: any) => answers[q.id]).length;

  // Autosave: waits for a short pause, and saves right away when leaving the page.
  const latest = useRef(answers); const dirty = useRef(false); const saver = useRef(onSave); saver.current = onSave;
  latest.current = answers;
  const set = (id: string, v: any) => { dirty.current = true; setSave('saving'); setAnswers((a) => ({ ...a, [id]: v })); };
  const flush = () => { if (!dirty.current) return Promise.resolve(); dirty.current = false; return saver.current(latest.current).then(() => { if (!dirty.current) setSave('saved'); }).catch(() => { dirty.current = true; setSave('error'); }); };
  useEffect(() => { if (!dirty.current) return; const t = setTimeout(flush, 600); return () => clearTimeout(t); }, [answers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function toReview() {
    if (done < questions.length) { setTried(true); const first = questions.find((q: any) => !answers[q.id]); document.getElementById(`q-${first.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    setReview(true); window.scrollTo(0, 0);
  }
  async function submit() { setBusy(true); dirty.current = false; try { await onSubmit(answers); } catch { setBusy(false); } }

  return (
    <div className="stack">
      <Header data={data} />
      {data.returnRemarks && <div className="callout warn"><span><b>Your manager returned this for correction:</b> {data.returnRemarks}</span></div>}
      {!review ? (
        <>
          <div className="callout"><span style={{ flex: '1 1 260px' }}>{INTRO[data.group]} Choose from 1 (needs improvement) to 5 (outstanding).</span></div>
          {data.form.competencies.map((c: any) => (
            <div className="card" key={c.id}><div className="section-head"><span className="section-title">{c.name}</span></div>
              {c.questions.map((q: any) => <Scale key={q.id} q={q} value={answers[q.id]} onChange={(n) => set(q.id, n)} scale={data.scale} bad={tried && !answers[q.id]} />)}</div>
          ))}
          <div className="card"><div className="section-head"><div><span className="section-title">Comments</span><p>Optional, but helpful.{data.group === 'peer' ? ' Your name is not shown, but specific examples may identify you.' : ''}</p></div></div>
            <div className="stack" style={{ padding: 18 }}>{data.comments.map((c: any) => <div className="field" key={c.id}><label htmlFor={c.id}>{c.text}</label><textarea id={c.id} className="textarea" maxLength={2000} value={answers[c.id] ?? ''} onChange={(e) => set(c.id, e.target.value)} /></div>)}</div></div>
        </>
      ) : (
        <div className="card"><div className="section-head"><div><span className="section-title">Check your answers</span><p>You cannot change them after you submit.</p></div></div>
          <div style={{ padding: '6px 18px 14px' }}>
            {data.form.competencies.map((c: any) => <div key={c.id}><div className="label" style={{ margin: '14px 0 4px' }}>{c.name}</div>{c.questions.map((q: any) => <div className="review-q" key={q.id}><span>{q.text}</span><b>{answers[q.id]} · {data.scale.find((s: any) => s.value === answers[q.id])?.label}</b></div>)}</div>)}
            <div className="label" style={{ margin: '14px 0 4px' }}>Comments</div>
            {data.comments.map((c: any) => <div className="review-q" key={c.id}><span>{c.text}</span><span style={{ whiteSpace: 'pre-wrap', color: 'var(--text)' }}>{answers[c.id] || 'No comment'}</span></div>)}
          </div></div>
      )}
      <div className="wizard-foot">
        {review ? <Button onClick={() => setReview(false)} disabled={busy}><ArrowLeft size={16} />Back to edit</Button>
          : <div className="form-progress"><span>{done} of {questions.length} rated</span><ProgressBar value={(done / questions.length) * 100} /></div>}
        <span className="save-state" role="status">{save === 'saving' ? 'Saving…' : save === 'saved' ? <><Check size={14} />Saved</> : save === 'error' ? <><CloudOff size={14} />Not saved</> : ''}</span>
        <span className="spacer" />
        {review ? <Button variant="primary" loading={busy} onClick={submit}><Send size={16} />Submit</Button> : <Button variant="primary" onClick={toReview}>Review answers<ArrowRight size={16} /></Button>}
      </div>
    </div>
  );
}
