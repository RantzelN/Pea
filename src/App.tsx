import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from './lib/auth';
import { canOpen, type Page } from './lib/permissions';
import { Layout } from './components/Layout';
import { Empty, Loading } from './components/ui';
import { Login } from './pages/Gate';
import { MyTasks, TaskForm } from './pages/Tasks';
import { MyResults, MyResult } from './pages/Results';
import { MyTeam, TeamMember } from './pages/Team';
import { Approvals, ApprovalDetail } from './pages/Approvals';
import { Cycles, NewCycle, CycleDetail, HrEmployee, HrForm } from './pages/AdminCycles';
import { Forms, FormBuilder } from './pages/AdminForms';
import { SystemAdmin } from './pages/AdminSystem';

/** Client-side guard. This only improves the experience; the server re-checks every request. */
function Guard({ any, children }: { any: Page[]; children: JSX.Element }) {
  const { pages } = useAuth();
  if (canOpen(pages, any)) return children;
  return <div className="card"><Empty icon={<Lock size={20} />} title="You do not have access to this page" text="Your roles do not include it. Contact HR Admin if you think this is a mistake." action={<Link className="btn primary" to="/tasks">Go to My Tasks</Link>} /></div>;
}
function Protected() { const { user } = useAuth(); return user ? <Layout /> : <Navigate to="/login" replace />; }
function AdminHome() { const { pages } = useAuth(); return <Navigate to={pages.includes('hr') ? '/admin/cycles' : '/admin/system'} replace />; }

export function App() {
  const { loading } = useAuth();
  if (loading) return <div className="gate"><div className="gate-main"><div className="card" style={{ width: 360 }}><Loading /></div></div></div>;
  const g = (p: Page, el: JSX.Element) => <Guard any={[p]}>{el}</Guard>;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected />}>
        <Route index element={<Navigate to="/tasks" replace />} />
        <Route path="/tasks" element={<MyTasks />} />
        <Route path="/tasks/:id" element={<TaskForm />} />
        <Route path="/results" element={<MyResults />} />
        <Route path="/results/:pid" element={<MyResult />} />
        <Route path="/team" element={g('team', <MyTeam />)} />
        <Route path="/team/:pid" element={g('team', <TeamMember />)} />
        <Route path="/approvals" element={g('approvals', <Approvals />)} />
        <Route path="/approvals/:pid" element={g('approvals', <ApprovalDetail />)} />
        <Route path="/admin" element={<Guard any={['hr', 'system']}><AdminHome /></Guard>} />
        <Route path="/admin/cycles" element={g('hr', <Cycles />)} />
        <Route path="/admin/cycles/new" element={g('hr', <NewCycle />)} />
        <Route path="/admin/cycles/:id" element={g('hr', <CycleDetail />)} />
        <Route path="/admin/employees/:pid" element={g('hr', <HrEmployee />)} />
        <Route path="/admin/evaluations/:id" element={g('hr', <HrForm />)} />
        <Route path="/admin/forms" element={g('hr', <Forms />)} />
        <Route path="/admin/forms/new" element={g('hr', <FormBuilder key="new" />)} />
        <Route path="/admin/forms/:id" element={g('hr', <FormBuilder />)} />
        <Route path="/admin/system" element={g('system', <SystemAdmin />)} />
        <Route path="*" element={<div className="card"><Empty title="Page not found" action={<Link className="btn primary" to="/tasks">Go to My Tasks</Link>} /></div>} />
      </Route>
    </Routes>
  );
}
