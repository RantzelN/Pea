import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { mainRole } from '../lib/permissions';
import { initials } from '../lib/format';
import { Logo } from '../components/Layout';
import { Loading } from '../components/ui';
import { useToast } from '../lib/toast';
import { APP_NAME } from '../lib/config';

function GateFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="gate">
      <div className="gate-top"><Logo /><b>{APP_NAME}</b></div>
      <div className="gate-main">{children}</div>
    </div>
  );
}

/** DEMO gateway: stands in for the company sign-in. No passwords are collected. */
export function Login() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [users, setUsers] = useState<{ main: any[]; others: any[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { api.get('/auth/demo-users').then(setUsers).catch(() => setUsers({ main: [], others: [] })); }, []);
  if (user) return <Navigate to="/tasks" replace />;
  async function pick(id: string) {
    setBusy(id);
    try { await login(id); nav('/tasks'); } catch (e: any) { toast(e.message, 'error'); setBusy(null); }
  }
  return (
    <GateFrame>
      <div className="gate-box login-box">
        <div className="gate-title">
          <h1>Sign in</h1>
          <p>Choose a sample user to try the app. In production, sign-in is handled by the company gateway.</p>
        </div>
        <div className="stack sm">
          {!users && <div className="card"><Loading rows={6} /></div>}
          {users?.main.map((u) => (
            <button key={u.role} className="user-pick" onClick={() => pick(u.id)} disabled={!!busy} aria-label={`Sign in as ${u.name}, ${u.role}`}>
              <span className="avatar lg">{initials(u.name)}</span>
              <span style={{ flex: 1 }}><b>{u.role}</b> <span className="muted">· {u.name}</span><span className="pick-does">{u.does}</span></span>
              {busy === u.id ? <span className="spinner" /> : <ArrowRight size={18} className="muted" />}
            </button>
          ))}
          {!!users?.others.length && <details className="more-users"><summary>Other sample employees</summary>
            <p className="help">Use these to finish the steps of other raters and managers.</p>
            {users.others.map((u) => <button key={u.id} className="pick-small" onClick={() => pick(u.id)} disabled={!!busy} aria-label={`Sign in as ${u.name}, ${mainRole(u.roles)}`}><b>{u.name}</b><span className="muted">{mainRole(u.roles)}</span></button>)}
          </details>}
        </div>
      </div>
    </GateFrame>
  );
}
