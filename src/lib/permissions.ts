// One menu for everyone. This ONLY shapes what is shown; the server decides which pages a user has
// (`pages` in the session) and re-checks every request.
import { ListChecks, Star, Users, BadgeCheck, Settings, type LucideIcon } from 'lucide-react';

export type Page = 'team' | 'approvals' | 'hr' | 'system';
export const ROLE_LABEL: Record<string, string> = { resource: 'Employee', manager: 'Manager', tower_head: 'Tower Head', hr_admin: 'HR Admin', system_admin: 'System Admin' };

/** The one role shown next to a person's name. */
export const mainRole = (roles: string[]) => ROLE_LABEL[['system_admin', 'hr_admin', 'tower_head', 'manager'].find((r) => roles.includes(r)) ?? 'resource'];

export interface NavItem { label: string; to: string; icon: LucideIcon; any?: Page[] }
export const NAV: NavItem[] = [
  { label: 'My Tasks', to: '/tasks', icon: ListChecks },
  { label: 'My Results', to: '/results', icon: Star },
  { label: 'My Team', to: '/team', icon: Users, any: ['team'] },
  { label: 'Approvals', to: '/approvals', icon: BadgeCheck, any: ['approvals'] },
  { label: 'Admin', to: '/admin', icon: Settings, any: ['hr', 'system'] },
];
export const canOpen = (pages: Page[], any?: Page[]) => !any || any.some((p) => pages.includes(p));
export const navFor = (pages: Page[]) => NAV.filter((n) => canOpen(pages, n.any));
