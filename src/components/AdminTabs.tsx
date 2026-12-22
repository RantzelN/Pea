import { NavLink } from 'react-router-dom';
import { useAuth } from '../lib/auth';
export function AdminTabs() {
  const { pages } = useAuth();
  return (
    <nav className="tabs" aria-label="Admin sections">
      {pages.includes('hr') && <><NavLink to="/admin/cycles">Evaluation cycles</NavLink><NavLink to="/admin/forms">Forms</NavLink></>}
      {pages.includes('system') && <NavLink to="/admin/system">Data and logs</NavLink>}
    </nav>
  );
}
