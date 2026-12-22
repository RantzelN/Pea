// ─────────────────────────────────────────────────────────────────────────────
// PEA reference backend – in-memory SAMPLE DATA (people, forms, logs).
// This stands in for the real PEA database and Salesforce. Everything here is demo data.
// The process rules live in process.js.
// ─────────────────────────────────────────────────────────────────────────────

/** Replaceable clock, so date-driven steps can be tested. */
export const clock = { now: () => new Date() };
export const nowIso = () => clock.now().toISOString();
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(clock.now());
export const addDays = (dateStr, n) => { const [y, m, d] = dateStr.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
export const daysBetween = (a, b) => { const t = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((t(b) - t(a)) / 864e5); };
export function addWorkingDays(dateStr, n) {
  let d = dateStr;
  while (n > 0) { d = addDays(d, 1); const [y, m, dd] = d.split('-').map(Number); const w = new Date(y, m - 1, dd).getDay(); if (w !== 0 && w !== 6) n--; }
  return d;
}

/** What each role can open. A user gets the pages of ALL their roles in one menu. */
export const ROLE_CAPABILITIES = { resource: [], manager: ['team'], tower_head: ['approvals'], hr_admin: ['hr'], system_admin: ['system'] };
export const capsOf = (user) => [...new Set(user.roles.flatMap((r) => ROLE_CAPABILITIES[r] ?? []))];

// ── Employees ────────────────────────────────────────────────────────────────
// hrLevel: 0 = non-HR, 1–3 = HR level.
const E = (id, name, title, tower, project, hrLevel, managerId, roles = ['resource']) => ({
  id, name, title, tower, project, hrLevel, managerId, roles: [...roles],
  email: name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ /g, '.') + '@example.test',
});
export const employees = [
  E('SS-1008', 'Sam Ortega', 'Group Director', 'Executive Office', 'Leadership', 0, null, ['resource', 'tower_head']),
  E('SS-1005', 'Tomas Villar', 'Tower Head', 'Digital Engineering', 'Digital Platform', 0, 'SS-1008', ['resource', 'tower_head']),
  E('SS-1003', 'Marco Lim', 'Engineering Manager', 'Digital Engineering', 'Digital Platform', 0, 'SS-1005'),
  E('SS-1004', 'Carla Mendoza', 'Operations Manager', 'Customer Operations', 'Service Desk', 0, 'SS-1005'),
  E('SS-1001', 'Ana Reyes', 'Software Engineer', 'Digital Engineering', 'Digital Platform', 0, 'SS-1003'),
  E('SS-1002', 'Ben Santos', 'QA Analyst', 'Digital Engineering', 'Digital Platform', 0, 'SS-1003'),
  E('SS-1009', 'Gina Flores', 'Senior Engineer', 'Digital Engineering', 'Routing Engine', 0, 'SS-1003'),
  E('SS-1010', 'Hugo Navarro', 'Support Lead', 'Customer Operations', 'Service Desk', 0, 'SS-1004'),
  E('SS-1011', 'Iris Bautista', 'Support Analyst', 'Customer Operations', 'Service Desk', 0, 'SS-1004'),
  E('SS-1006', 'Dana Cruz', 'HR Associate', 'Shared Services', 'People Operations', 1, 'SS-1004', ['resource', 'hr_admin']),
  E('SS-1007', 'Elena Park', 'HR Manager', 'Shared Services', 'People Operations', 3, 'SS-1005', ['resource', 'hr_admin']),
  E('SS-1012', 'Jon Aquino', 'Developer', 'Digital Engineering', 'Routing Engine', 0, 'SS-1009'),
  E('SS-1013', 'Kim Delos Reyes', 'Developer', 'Digital Engineering', 'Routing Engine', 0, 'SS-1009'),
  E('SS-1014', 'Leo Garcia', 'Support Analyst', 'Customer Operations', 'Service Desk', 0, 'SS-1010'),
  E('SS-1020', 'Ines Salazar', 'Systems Administrator', 'Shared Services', 'IT Systems', 0, 'SS-1004', ['resource', 'system_admin']),
  E('SS-1021', 'Luis Tan', 'Junior Developer', 'Digital Engineering', 'Digital Platform', 0, 'SS-1003'), // joined this year
  // A new tower that is not in any cycle yet, so a new cycle can be tried.
  E('SS-1015', 'Nina Torres', 'Field Services Manager', 'Field Services', 'Site Installation', 0, 'SS-1008'),
  E('SS-1016', 'Omar Diaz', 'Installation Technician', 'Field Services', 'Site Installation', 0, 'SS-1015'),
  E('SS-1017', 'Paula Chen', 'Installation Technician', 'Field Services', 'Site Installation', 0, 'SS-1015'),
  E('SS-1018', 'Quinn Ramos', 'Repair Technician', 'Field Services', 'Equipment Repair', 0, 'SS-1015'),
  E('SS-1019', 'Rita Gomez', 'Repair Technician', 'Field Services', 'Equipment Repair', 0, 'SS-1015'),
];
/** Joined after last year's cycle. */
export const NEW_HIRES = ['SS-1015', 'SS-1016', 'SS-1017', 'SS-1018', 'SS-1019', 'SS-1021'];
/** The six sample users on the sign-in page. "Peer" is not a permission: any employee can be chosen as a colleague's peer. */
export const DEMO_USERS = [
  { id: 'SS-1007', role: 'HR Admin', does: 'Creates cycles and forms, tracks progress' },
  { id: 'SS-1003', role: 'Manager', does: 'Confirms raters, reviews and shares results' },
  { id: 'SS-1001', role: 'Employee', does: 'Completes a self-evaluation, sees results' },
  { id: 'SS-1005', role: 'Tower Head', does: 'Approves final ratings' },
  { id: 'SS-1002', role: 'Peer', does: 'Gives a colleague anonymous feedback' },
  { id: 'SS-1020', role: 'System Admin', does: 'Checks Salesforce data and change logs' },
];
export const byId = (id) => employees.find((e) => e.id === id);
export const nameOf = (id) => byId(id)?.name ?? id ?? '—';
export const children = (id) => employees.filter((e) => e.managerId === id);
export function descendants(id) {
  const out = []; const queue = [...children(id)];
  while (queue.length) { const n = queue.shift(); out.push(n); queue.push(...children(n.id)); }
  return out;
}
export function ancestors(id) { const out = []; let e = byId(byId(id)?.managerId); while (e) { out.push(e); e = byId(e.managerId); } return out; }
// The Manager role comes from the reporting line: anyone with direct reports is a manager.
for (const e of employees) if (children(e.id).length && !e.roles.includes('manager')) e.roles.splice(1, 0, 'manager');

// ── Evaluation forms ─────────────────────────────────────────────────────────
export const RATING_SCALE = [
  { value: 1, label: 'Needs improvement' }, { value: 2, label: 'Below expectations' }, { value: 3, label: 'Meets expectations' },
  { value: 4, label: 'Exceeds expectations' }, { value: 5, label: 'Outstanding' },
];
/** Every form ends with the same two optional comment boxes. */
export const COMMENTS = [
  { id: 'strengths', text: 'What does this person do well?', selfText: 'What do you do well?' },
  { id: 'improve', text: 'What could they improve?', selfText: 'What could you improve?' },
];
const comp = (id, name, qs) => ({ id, name, questions: qs.map((text, i) => ({ id: `${id}q${i + 1}`, text })) });
const standard = [
  comp('c1', 'Work Quality', ['Delivers accurate, high-quality work', 'Meets agreed deadlines', 'Solves problems effectively']),
  comp('c2', 'Teamwork', ['Works well with teammates and stakeholders', 'Supports others when needed', 'Treats people with respect']),
  comp('c3', 'Communication', ['Communicates clearly and on time', 'Listens to and acts on feedback']),
  comp('c4', 'Ownership', ['Takes responsibility for results', 'Follows through on commitments']),
  comp('c5', 'Growth', ['Learns and applies new skills', 'Suggests better ways of working']),
];
// Shares three sections with the standard form, so ratings stay comparable.
const field = [
  comp('f1', 'Field Work', ['Completes site work safely', 'Follows installation and repair standards', 'Leaves the site clean and ready to use']),
  comp('f2', 'Customer Care', ['Explains the work clearly to customers', 'Responds to customer concerns']),
  ...standard.filter((c) => ['c2', 'c3', 'c4'].includes(c.id)),
];
/** status: Draft | Published | Replaced. Published forms never change; editing one makes a new version. */
export const forms = [
  { id: 'F-1', family: 'F-1', name: '360 Evaluation – Standard', version: 1, status: 'Published', competencies: standard, updatedAt: '2025-10-01T08:00:00Z' },
  { id: 'F-2', family: 'F-2', name: 'Field Services Evaluation', version: 1, status: 'Published', competencies: field, updatedAt: '2025-10-01T08:00:00Z' },
];

// ── Change log, simulated email, simulated Salesforce ────────────────────────
export const changeLogs = [];
let logSeq = 1;
/** actor: who did it ('System' for automatic steps). subject: which employee or item it concerns. */
export function logChange(actor, action, area, subject = '', detail = '') {
  changeLogs.unshift({ id: logSeq++, actor, actorName: actor === 'System' ? 'System' : nameOf(actor), action, area, subject, detail, date: nowIso() });
}
/** Email is NOT connected: messages are only recorded here. */
export const outbox = [];
export function email(toId, subject) { if (toId) outbox.unshift({ to: toId, toName: nameOf(toId), subject, at: nowIso() }); }

export const sync = { last: null, status: 'OK' };
/** Salesforce is NOT connected: this always succeeds unless `fail` is set (used by the tests). */
export const salesforce = {
  fail: false,
  pull() { if (this.fail) { sync.status = 'Failed'; return false; } sync.last = nowIso(); sync.status = 'OK'; return true; },
  send() { return !this.fail; },
};
