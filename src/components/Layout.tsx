import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X, DoorOpen } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { navFor, mainRole } from '../lib/permissions';
import { initials } from '../lib/format';
import { APP_NAME, APP_VERSION, COMPANY, COMPANY_URL, GATEWAY_URL } from '../lib/config';

export const Logo = ({ className = '' }: { className?: string }) => (
  // Placeholder mark – replace with the official Seven Seven GSI logo asset.
  <span className={`logo ${className}`} aria-label="Seven Seven Global Services Inc.">77</span>
);

function Sidebar({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle: () => void; onNavigate: () => void }) {
  const { pages } = useAuth();
  const { pathname } = useLocation();
  const isOn = (to: string) => pathname === to || pathname.startsWith(to + '/');
  return (
    <aside className="sidebar" aria-label="Primary">
      <div className="brand">
        <Logo />
        <div className="brand-text"><b>Seven Seven</b><small>GLOBAL SERVICES INC.</small></div>
      </div>
      <nav className="nav">
        <div className="nav-group">
          {navFor(pages).map((it) => (
            <NavLink key={it.to} to={it.to} title={collapsed ? it.label : undefined} onClick={onNavigate}
              className={isOn(it.to) ? 'active' : ''} aria-current={isOn(it.to) ? 'page' : undefined}>
              <it.icon size={19} strokeWidth={1.75} /><span>{it.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
      <div className="side-foot desktop-only">
        <button onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen size={19} strokeWidth={1.75} /> : <PanelLeftClose size={19} strokeWidth={1.75} />}<span>Collapse</span>
        </button>
      </div>
    </aside>
  );
}

function ProfileMenu() {
  const { user, roles, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', click); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key); };
  }, [open]);
  if (!user) return null;
  const go = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div className="profile" ref={ref}>
      <button className="profile-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="avatar">{initials(user.name)}</span>
        <span className="profile-name">{user.name}<small>{mainRole(roles)}</small></span>
        <ChevronDown size={15} className="muted" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head"><b>{user.name}</b><span>{user.title}</span><span>{mainRole(roles)} · {user.id}</span></div>
          <button role="menuitem" onClick={go(async () => { await logout(); if (/^https?:/.test(GATEWAY_URL)) window.location.assign(GATEWAY_URL); else nav(GATEWAY_URL); })}><DoorOpen size={16} />Return to Gateway</button>
          <hr />
          <button role="menuitem" className="danger" onClick={go(async () => { await logout(); nav('/login'); })}><LogOut size={16} />Log out</button>
        </div>
      )}
    </div>
  );
}

export function Layout() {
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('pea.collapsed') === '1');
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { setDrawer(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const toggle = () => setCollapsed((c) => { localStorage.setItem('pea.collapsed', c ? '0' : '1'); return !c; });
  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''} ${drawer ? 'drawer-open' : ''}`}>
      <Sidebar collapsed={collapsed} onToggle={toggle} onNavigate={() => setDrawer(false)} />
      <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />
      <header className="header">
        <button className="icon-btn mobile-only" aria-label={drawer ? 'Close navigation' : 'Open navigation'} onClick={() => setDrawer(!drawer)}>{drawer ? <X size={20} /> : <Menu size={20} />}</button>
        <Link to="/" className="app-name" style={{ color: 'inherit' }}>{APP_NAME}</Link>
        <span className="spacer" />
        <span className="demo-pill desktop-only" title="This build uses sample data">Sample data</span>
        <ProfileMenu />
      </header>
      <div className="main">
        <main className="content" id="main"><Outlet /></main>
        <footer className="footer">
          <Logo /><span><b style={{ color: 'var(--text)' }}>{APP_NAME}</b> · v{APP_VERSION}</span><span className="spacer" />
          {COMPANY_URL ? <a href={COMPANY_URL} target="_blank" rel="noreferrer">{COMPANY}</a> : <span>{COMPANY}</span>}
        </footer>
      </div>
    </div>
  );
}
