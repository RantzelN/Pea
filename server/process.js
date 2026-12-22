// ─────────────────────────────────────────────────────────────────────────────
// The PEA process: Set Up → Evaluate → Review & Approve → Share & Close.
// Step numbers refer to the "PEA TO BE" sheet. No HTTP here; app.js handles access control.
// ─────────────────────────────────────────────────────────────────────────────
import * as D from './data.js';
const { byId, children, descendants, ancestors, nameOf } = D;

export const GROUPS = [
  { key: 'self', label: 'Self', weightKey: 'self' },
  { key: 'manager', label: 'Manager', weightKey: 'manager' },
  { key: 'peer', label: 'Peers', weightKey: 'peer' },
];
export const ANONYMOUS = ['peer']; // employees never evaluate their manager
export const DEFAULT_WEIGHTS = { self: 12.5, manager: 62.5, peer: 25 };
export const MIN_RESPONSES = { self: 1, manager: 1, peer: 3 };
export const MAX_PEERS = 5;
export const REMINDER_DAYS = [7, 3, 1];
export const STATUSES = ['Preparing', 'Evaluating', 'Manager Review', 'For Approval', 'Approved', 'Shared', 'Acknowledged'];

/** cycle.status: Preparing (before the start date) | Active | Closed */
export const cycles = [];
/** One record per employee per cycle. */
export const participants = [];
/** One record per rater per employee. status: Open | Submitted | Dropped */
export const evaluations = [];
/** Ratings sent to Salesforce / Salary Adjustment (simulated). */
export const deliveries = [];

let seq = { c: 1, p: 1, e: 1, d: 1 };
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

export class ProcessError extends Error { constructor(message, status = 409, code = 'STATE') { super(message); this.status = status; this.code = code; } }
const stop = (m, s, c) => { throw new ProcessError(m, s, c); };

export const cycleById = (id) => cycles.find((c) => c.id === id);
export const participantById = (id) => participants.find((p) => p.id === id && p.status !== 'Removed');
export const inCycle = (cycleId) => participants.filter((p) => p.cycleId === cycleId && p.status !== 'Removed');
export const evalsFor = (pid) => evaluations.filter((e) => e.participantId === pid && e.status !== 'Dropped');
/** The questionnaire of one employee in one cycle. Everyone who rates that employee gets the same one. */
export const formOf = (p) => D.forms.find((f) => f.id === p.formId);
const participantOf = (ev) => participants.find((p) => p.id === ev.participantId);
export const finalRating = (p) => p.changedRating ?? p.result?.overall ?? null;
const note = (p, action, by, remarks = '') => p.history.unshift({ action, by, byName: by === 'System' ? 'System' : nameOf(by), remarks, at: D.nowIso() });
const assertOpen = (c) => { if (c.status === 'Closed') stop('This cycle is closed. Its results are read-only.'); };
const assertStatus = (p, ...allowed) => { if (!allowed.includes(p.status)) stop(`This action is not available while the status is ${p.status}.`); };
const needRemarks = (r) => { const t = String(r ?? '').trim(); if (t.length < 3) stop('Remarks are required.', 422, 'REMARKS'); return t; };

/** Approver = the nearest Tower Head above the manager; if there is none, the manager's own Tower Head role, else the top of the line. */
export function approverFor(empId, managerId) {
  const above = managerId ? ancestors(managerId).filter((e) => e.id !== empId) : [];
  const th = above.find((e) => e.roles.includes('tower_head'));
  if (th) return th.id;
  return byId(managerId)?.roles.includes('tower_head') ? managerId : (above.at(-1)?.id ?? managerId);
}

/** 1.2 – suggests up to 5 peers: same manager first, then same project, then same tower. */
export function suggestPeers(empId) {
  const e = byId(empId);
  const skip = new Set([empId, ...ancestors(empId).map((x) => x.id), ...descendants(empId).map((x) => x.id)]);
  return D.employees.filter((x) => !skip.has(x.id))
    .map((x) => ({ id: x.id, s: (x.managerId === e.managerId ? 4 : 0) + (x.project === e.project ? 2 : 0) + (x.tower === e.tower ? 1 : 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.id.localeCompare(b.id)).slice(0, MAX_PEERS).map((x) => x.id);
}
/** True if `personId` is anywhere below `bossId`. A move made during this cycle counts. Such a person can never be a peer, so nobody rates their own manager. */
export function reportsTo(cycleId, personId, bossId) {
  const seen = new Set();
  for (let id = personId; id && !seen.has(id);) {
    seen.add(id);
    id = participants.find((x) => x.cycleId === cycleId && x.employeeId === id && x.status !== 'Removed')?.managerId ?? byId(id)?.managerId;
    if (id === bossId) return true;
  }
  return false;
}
export function checkPeers(p, peerIds) {
  const ids = [...new Set(Array.isArray(peerIds) ? peerIds : [])];
  if (ids.length > MAX_PEERS) stop(`Choose up to ${MAX_PEERS} peers.`, 422, 'PEERS');
  for (const id of ids) {
    if (!byId(id)) stop('Unknown employee.', 422, 'PEERS');
    if (id === p.employeeId) stop('An employee cannot be their own peer.', 422, 'PEERS');
    if (id === p.managerId) stop(`${nameOf(id)} is already included as the manager.`, 422, 'PEERS');
    if (reportsTo(p.cycleId, id, p.employeeId)) stop(`${nameOf(id)} reports to ${nameOf(p.employeeId)}, so cannot be their peer.`, 422, 'PEERS');
  }
  return ids;
}

// ── Questionnaire assignment ─────────────────────────────────────────────────
/** Most specific first: the manager's direct reports, then the project team, then the tower. */
export const ASSIGN_BY = [
  { type: 'manager', label: 'Direct reports of', of: (managerId) => managerId },
  { type: 'project', label: 'Project team', of: (_m, e) => e.project },
  { type: 'tower', label: 'Tower', of: (_m, e) => e.tower },
];
/** Index of the assignment that applies to an employee, or -1 for the default form. */
function assignmentFor(assignments, empId, managerId) {
  for (const a of ASSIGN_BY) { const i = assignments.findIndex((x) => x.type === a.type && x.value === a.of(managerId, byId(empId))); if (i >= 0) return i; }
  return -1;
}
const formIdFor = (cycle, empId, managerId) => cycle.assignments[assignmentFor(cycle.assignments, empId, managerId)]?.formId ?? cycle.formId;
const publishedForm = (id) => D.forms.find((f) => f.id === id && f.status === 'Published') ?? stop('Choose a published evaluation form.', 422, 'INVALID');
function checkAssignments(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const by = ASSIGN_BY.find((a) => a.type === x?.type);
    if (!by || !D.employees.some((e) => e.managerId && by.of(e.managerId, e) === x.value)) stop('Choose who gets each questionnaire.', 422, 'INVALID');
    if (out.some((o) => o.type === x.type && o.value === x.value)) stop(`${x.type === 'manager' ? `${nameOf(x.value)}'s direct reports are` : `${x.value} is`} listed more than once.`, 422, 'INVALID');
    out.push({ type: x.type, value: x.value, formId: publishedForm(x.formId).id });
  }
  return out;
}
/** Who a new cycle would include, and which questionnaire each of them gets. */
function planCycle(b) {
  const form = publishedForm(b.formId); const assignments = checkAssignments(b.assignments);
  const towers = Array.isArray(b.towers) && b.towers.length ? b.towers : null;
  const wanted = D.employees.filter((e) => e.managerId && (!towers || towers.includes(e.tower)));
  return { form, assignments, wanted, people: wanted.filter((e) => !openCycleOf(e.id)) };
}
export function previewCycle(b) {
  const { assignments, wanted, people } = planCycle(b);
  const got = people.map((e) => ({ name: e.name, i: assignmentFor(assignments, e.id, e.managerId) }));
  const names = (i) => got.filter((x) => x.i === i).map((x) => x.name);
  return { included: people.length, skipped: wanted.length - people.length, default: names(-1), assignments: assignments.map((_a, i) => names(i)) };
}

const openCycleOf = (empId) => participants.find((p) => p.employeeId === empId && p.status !== 'Removed' && cycleById(p.cycleId).status !== 'Closed');
function addParticipant(cycle, empId) {
  const e = byId(empId);
  const p = {
    id: `P-${seq.p++}`, cycleId: cycle.id, employeeId: empId, managerId: e.managerId, approverId: approverFor(empId, e.managerId),
    formId: formIdFor(cycle, empId, e.managerId), formChosen: false,
    status: 'Preparing', confirmed: false, confirmedBy: null, rejected: null, peerIds: suggestPeers(empId),
    result: null, changedRating: null, summary: '', goals: [], returnNote: null, selfReturned: false, selfReturnDue: null,
    escalated: false, employeeComment: '', acknowledgedAt: null, history: [],
  };
  participants.push(p);
  return p;
}

// ── 1.2 Create the evaluation cycle ──────────────────────────────────────────
export function createCycle(by, b) {
  const name = String(b.name ?? '').trim(); const fy = Number(b.fy);
  const bad = (m) => stop(m, 422, 'INVALID');
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && D.addDays(s, 0) === s;
  if (name.length < 3) bad('Enter a cycle name.');
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) bad('Enter a valid fiscal year.');
  if (!isDate(b.startDate) || !isDate(b.dueDate)) bad('Enter the start date and due date.');
  if (b.startDate < D.today()) bad('The start date cannot be in the past.');
  if (b.dueDate <= b.startDate) bad('The due date must be after the start date.');
  const weights = {};
  for (const g of GROUPS) { const w = Number(b.weights?.[g.key] ?? DEFAULT_WEIGHTS[g.key]); if (!(w >= 0 && w <= 100)) bad('Weights must be between 0 and 100.'); weights[g.key] = w; }
  if (Math.abs(Object.values(weights).reduce((a, x) => a + x, 0) - 100) > 1e-6) bad('Weights must add up to 100%.');
  if (weights.manager <= 0) bad('The manager weight must be above 0%.');
  const { form, assignments, wanted, people } = planCycle(b);
  if (!people.length) bad(wanted.length ? 'Everyone you selected is already in an open cycle.' : 'No employees match your selection.');
  const c = { id: `C-${seq.c++}`, name, fy, startDate: b.startDate, dueDate: b.dueDate, confirmBy: D.addWorkingDays(D.today(), 5), formId: form.id, assignments, weights, status: 'Preparing', createdBy: by, createdAt: D.nowIso(), reminded: [], periodEnded: false, closedAt: null };
  if (c.confirmBy > c.startDate) c.confirmBy = c.startDate;
  cycles.push(c);
  const used = new Set(people.map((e) => addParticipant(c, e.id).formId)).size;
  D.logChange(by, 'Cycle Created', 'Cycle', c.name, `${people.length} employees, ${used} ${used === 1 ? 'questionnaire' : 'questionnaires'}`);
  for (const m of new Set(people.map((e) => e.managerId))) D.email(m, `Please confirm your team members for ${c.name}`);
  tick();
  return { cycle: c, included: people.length, skipped: wanted.length - people.length };
}

// ── 1.3 Confirm or reject team members, and their raters ──────────────────────────────────────────
export function setPeers(by, p, peerIds) {
  const c = cycleById(p.cycleId); assertOpen(c); assertStatus(p, 'Preparing', 'Evaluating');
  const ids = checkPeers(p, peerIds);
  const submitted = evalsFor(p.id).filter((e) => e.group === 'peer' && e.status === 'Submitted').map((e) => e.raterId);
  p.peerIds = [...new Set([...submitted, ...ids])]; // feedback already given is never discarded
  if (p.status === 'Evaluating') syncEvaluations(c, p);
  D.logChange(by, 'Raters Changed', 'Raters', nameOf(p.employeeId));
  calculateIfDone(p);
}
export function confirmRaters(by, list) {
  for (const p of list) { assertOpen(cycleById(p.cycleId)); assertStatus(p, 'Preparing'); if (p.rejected) stop(`${nameOf(p.employeeId)} was rejected. Undo the rejection first.`); }
  for (const p of list) {
    if (p.confirmed) continue;
    p.confirmed = true; p.confirmedBy = by; note(p, 'Confirmed as team member', by);
    D.logChange(by, by === p.managerId ? 'Team Member Confirmed' : 'Team Member Confirmed For Manager', 'Team', nameOf(p.employeeId));
  }
  tick();
}

/** The manager says this person is not on their team. Nobody evaluates them until HR Admin fixes it. */
export function rejectMember(by, p, remarks) {
  const c = cycleById(p.cycleId); assertOpen(c); assertStatus(p, 'Preparing');
  if (p.confirmed) stop(`${nameOf(p.employeeId)} is already confirmed. Contact HR Admin.`);
  if (p.rejected) stop(`${nameOf(p.employeeId)} was already rejected.`);
  const r = needRemarks(remarks); p.rejected = { by, reason: r, at: D.nowIso() };
  note(p, 'Rejected: not a team member', by, r); D.logChange(by, 'Team Member Rejected', 'Team', nameOf(p.employeeId), r);
  D.employees.filter((e) => e.roles.includes('hr_admin')).forEach((e) => D.email(e.id, `${nameOf(by)} says ${nameOf(p.employeeId)} is not on their team (${c.name})`));
}
/** The manager changes their mind, or HR Admin asks the same manager again. */
export function undoReject(by, p) {
  const c = cycleById(p.cycleId); assertOpen(c); if (!p.rejected) stop('This employee is not rejected.');
  p.rejected = null; note(p, 'Rejection removed', by); D.logChange(by, 'Rejection Removed', 'Team', nameOf(p.employeeId));
  if (by !== p.managerId) D.email(p.managerId, `Please check again: ${nameOf(p.employeeId)} is on your team (${c.name})`);
}

// ── 2.1 Send evaluations to all raters ───────────────────────────────────────
function newEval(p, group, raterId) {
  const e = { id: `EV-${String(seq.e++).padStart(4, '0')}`, participantId: p.id, cycleId: p.cycleId, employeeId: p.employeeId, group, raterId, status: 'Open', answers: {}, savedAt: null, submittedAt: null, previous: null };
  evaluations.push(e); return e;
}
/** Makes the open evaluations match the current raters. Submitted ones are kept. */
function syncEvaluations(c, p, notify = true) {
  const want = [['self', p.employeeId], ['manager', p.managerId], ...p.peerIds.map((x) => ['peer', x])];
  const cur = evalsFor(p.id);
  const managerDone = cur.some((e) => e.group === 'manager' && e.status === 'Submitted');
  for (const e of cur) if (e.status === 'Open' && !want.some(([g, r]) => g === e.group && r === e.raterId)) e.status = 'Dropped';
  for (const [g, r] of want) {
    if (cur.some((e) => e.group === g && e.raterId === r)) continue;
    if (g === 'manager' && managerDone) continue;
    if (c.periodEnded && g !== 'manager') continue;
    newEval(p, g, r);
    if (notify) D.email(r, g === 'self' ? `Your self-evaluation is ready (${c.name})` : `Please evaluate ${nameOf(p.employeeId)} (${c.name})`);
  }
}
function sendEvaluations(c, p) {
  p.status = 'Evaluating'; syncEvaluations(c, p); note(p, 'Evaluations sent', 'System');
  D.logChange('System', 'Evaluations Sent', 'Evaluations', nameOf(p.employeeId));
}

// ── 2.2 Complete assigned evaluations ────────────────────────────────────────
export function cleanAnswers(form, a = {}) {
  const out = {};
  for (const c of form.competencies) for (const q of c.questions) { const n = Number(a[q.id]); if (Number.isInteger(n) && n >= 1 && n <= 5) out[q.id] = n; }
  for (const c of D.COMMENTS) { const t = String(a[c.id] ?? '').slice(0, 2000); if (t.trim()) out[c.id] = t; }
  return out;
}
export const questionIds = (form) => form.competencies.flatMap((c) => c.questions.map((q) => q.id));
export function saveDraft(ev, answers) {
  const c = cycleById(ev.cycleId); assertOpen(c);
  if (ev.status !== 'Open') stop('This evaluation is no longer open.');
  ev.answers = cleanAnswers(formOf(participantOf(ev)), answers); ev.savedAt = D.nowIso();
}
export function submitEvaluation(ev, answers) {
  const c = cycleById(ev.cycleId); const form = formOf(participantOf(ev)); assertOpen(c);
  if (ev.status === 'Submitted') stop('This evaluation was already submitted.');
  if (ev.status !== 'Open') stop('This evaluation is no longer open.');
  const clean = cleanAnswers(form, answers);
  if (questionIds(form).some((id) => clean[id] == null)) stop('Please rate every question.', 422, 'INCOMPLETE');
  ev.answers = clean; ev.status = 'Submitted'; ev.submittedAt = D.nowIso(); ev.previous = null;
  // The employee's name is left out for anonymous groups, so the log does not reveal who rated whom.
  D.logChange(ev.raterId, 'Evaluation Submitted', 'Evaluations', ANONYMOUS.includes(ev.group) ? '' : nameOf(ev.employeeId), `${GROUPS.find((g) => g.key === ev.group).label} evaluation`);
  calculateIfDone(participants.find((p) => p.id === ev.participantId));
}

// ── 2.3 Reminders and closing ────────────────────────────────────────────────
function endPeriod(c, by = 'System') {
  c.periodEnded = true;
  for (const p of inCycle(c.id).filter((x) => x.status === 'Evaluating')) {
    for (const e of evalsFor(p.id)) if (e.status === 'Open' && e.group !== 'manager' && !e.previous) e.status = 'Dropped';
    const missing = evalsFor(p.id).find((e) => e.group === 'manager' && e.status === 'Open');
    if (missing && !p.escalated) {
      p.escalated = true; note(p, 'Manager evaluation overdue', 'System');
      D.email(p.approverId, `${nameOf(p.managerId)} has not evaluated ${nameOf(p.employeeId)} (${c.name})`);
      D.logChange('System', 'Overdue Evaluation Escalated', 'Evaluations', nameOf(p.employeeId));
    }
    calculateIfDone(p);
  }
  D.logChange(by, 'Evaluation Period Ended', 'Cycle', c.name);
}
export function startNow(by, c) { assertOpen(c); if (c.status !== 'Preparing') stop('This cycle has already started.'); c.startDate = D.today(); D.logChange(by, 'Cycle Started Early', 'Cycle', c.name); tick(); }
export function endPeriodNow(by, c) { assertOpen(c); if (c.status !== 'Active' || c.periodEnded) stop('The evaluation period is not running.'); if (inCycle(c.id).some((p) => p.status === 'Preparing')) stop('Some employees are not confirmed yet. Confirm or remove them first.'); endPeriod(c, by); }
export function changeDueDate(by, c, dueDate) {
  assertOpen(c); if (c.periodEnded) stop('The evaluation period has already ended.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate ?? '') || dueDate < D.today() || dueDate <= c.startDate) stop('Choose a due date after the start date that is not in the past.', 422, 'INVALID');
  c.dueDate = dueDate; c.reminded = []; D.logChange(by, 'Due Date Changed', 'Cycle', c.name, dueDate);
}

/** 1.1 – a failed sync notifies System Admin once; they can run it again. */
export function syncData(by, detail) {
  const before = D.sync.status;
  if (D.salesforce.pull()) { D.logChange(by, 'Salesforce Sync', 'Salesforce', '', detail); return true; }
  if (before !== 'Failed') { D.logChange(by, 'Salesforce Sync Failed', 'Salesforce', '', detail); emailSystemAdmins('The Salesforce sync failed. Please run it again.'); }
  return false;
}
const emailSystemAdmins = (text) => D.employees.filter((e) => e.roles.includes('system_admin')).forEach((e) => D.email(e.id, text));

/** Runs every date-driven step. Called on each request and once an hour. */
export function tick() {
  const t = D.today();
  if (!D.sync.last || D.clock.now() - new Date(D.sync.last) > 864e5) syncData('System', 'Daily sync (simulated)');
  for (const c of cycles) {
    if (c.status === 'Closed') continue;
    if (c.status === 'Preparing' && t >= c.startDate) { c.status = 'Active'; syncData('System', 'Sync at cycle start (simulated)'); D.logChange('System', 'Cycle Started', 'Cycle', c.name); }
    if (c.status !== 'Active') continue;
    for (const p of inCycle(c.id)) if (p.status === 'Preparing' && p.confirmed) sendEvaluations(c, p);
    if (!c.periodEnded) {
      const left = D.daysBetween(t, c.dueDate);
      const step = [...REMINDER_DAYS].sort((a, b) => a - b).find((d) => left >= 0 && left <= d);
      if (step && !c.reminded.includes(step)) {
        c.reminded.push(...REMINDER_DAYS.filter((d) => d >= step));
        for (const r of new Set(evaluations.filter((e) => e.cycleId === c.id && e.status === 'Open').map((e) => e.raterId))) D.email(r, `Reminder: evaluations are due on ${c.dueDate} (${c.name})`);
      }
      if (t > c.dueDate) endPeriod(c);
    }
    // A returned self-evaluation that is not resubmitted in time falls back to the first submission.
    for (const p of inCycle(c.id)) if (p.selfReturnDue && t > p.selfReturnDue) {
      const e = evalsFor(p.id).find((x) => x.group === 'self' && x.status === 'Open' && x.previous);
      if (e) { Object.assign(e, e.previous, { status: 'Submitted', previous: null }); note(p, 'First self-evaluation kept', 'System'); }
      p.selfReturnDue = null; calculateIfDone(p);
    }
  }
  for (const d of deliveries.filter((x) => x.status === 'Failed')) attempt(d);
}

// ── 3.1 Calculate the 360 result ─────────────────────────────────────────────
/** Pure calculation, also used by the tests. byGroup: { self:[answers], manager:[…], peer:[…] } */
export function calculate(form, weights, byGroup) {
  const ids = questionIds(form);
  const groups = GROUPS.map((g) => {
    const list = byGroup[g.key] ?? []; const enough = list.length >= MIN_RESPONSES[g.key];
    return { key: g.key, label: g.label, anonymous: ANONYMOUS.includes(g.key), responses: list.length, enough, weight: weights[g.key], average: enough ? mean(list.map((a) => mean(ids.map((i) => a[i])))) : null };
  });
  if (!groups.find((g) => g.key === 'manager').enough) return null; // a result needs the manager
  const total = groups.filter((g) => g.enough).reduce((a, g) => a + g.weight, 0);
  let overall = 0;
  for (const g of groups) { g.weightUsed = g.enough ? (g.weight / total) * 100 : 0; if (g.enough) overall += g.average * g.weight / total; }
  const enoughKeys = groups.filter((g) => g.enough).map((g) => g.key);
  return {
    overall: round2(overall),
    groups: groups.map((g) => ({ ...g, average: g.average == null ? null : round2(g.average), weightUsed: Math.round(g.weightUsed * 10) / 10 })),
    competencies: form.competencies.map((c) => ({ name: c.name, scores: Object.fromEntries(enoughKeys.map((k) => [k, round2(mean(byGroup[k].map((a) => mean(c.questions.map((q) => a[q.id])))))])) })),
    // Sorted by text, so the order does not reveal who answered first.
    comments: groups.filter((g) => g.enough).map((g) => ({ key: g.key, label: g.label, items: D.COMMENTS.map((c) => ({ prompt: c.text, texts: byGroup[g.key].map((a) => a[c.id]).filter(Boolean).sort() })).filter((x) => x.texts.length) })).filter((g) => g.items.length),
  };
}
function calculateIfDone(p) {
  if (!p || p.status !== 'Evaluating') return;
  const evs = evalsFor(p.id);
  if (!evs.length || evs.some((e) => e.status === 'Open')) return;
  const c = cycleById(p.cycleId); const by = {};
  for (const e of evs) (by[e.group] ??= []).push(e.answers);
  const r = calculate(formOf(p), c.weights, by);
  if (!r) return;
  p.result = r; p.status = 'Manager Review'; note(p, 'Result calculated', 'System');
  D.email(p.managerId, `${nameOf(p.employeeId)}'s 360 result is ready to review (${c.name})`);
  D.logChange('System', 'Result Calculated', 'Results', nameOf(p.employeeId));
}

// ── 3.2 Manager review ───────────────────────────────────────────────────────
export function submitForApproval(by, p, summary) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'Manager Review');
  const s = String(summary ?? '').trim(); if (s.length < 3) stop('Add a short summary.', 422, 'SUMMARY');
  p.summary = s.slice(0, 2000); p.status = 'For Approval'; p.returnNote = null; note(p, 'Submitted for approval', by);
  D.email(p.approverId, `${nameOf(p.employeeId)}'s result is waiting for your approval`);
  D.logChange(by, 'Submitted For Approval', 'Results', nameOf(p.employeeId));
}
export function returnSelf(by, p, remarks) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'Manager Review');
  if (p.selfReturned) stop('The self-evaluation can be returned only once.');
  const e = evalsFor(p.id).find((x) => x.group === 'self' && x.status === 'Submitted'); if (!e) stop('There is no submitted self-evaluation to return.');
  const r = needRemarks(remarks);
  e.previous = { answers: e.answers, submittedAt: e.submittedAt }; e.status = 'Open'; e.submittedAt = null; e.returnRemarks = r;
  p.selfReturned = true; p.selfReturnDue = D.addWorkingDays(D.today(), 5); p.status = 'Evaluating'; p.result = null; p.changedRating = null;
  note(p, 'Self-evaluation returned', by, r); D.email(p.employeeId, 'Your self-evaluation was returned for correction');
  D.logChange(by, 'Self-Evaluation Returned', 'Results', nameOf(p.employeeId), r);
}

// ── 3.3 Approval ─────────────────────────────────────────────────────────────
export function changeRating(by, p, rating, remarks) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'For Approval');
  const n = Number(rating); if (rating === '' || rating == null || !(n >= 1 && n <= 5)) stop('Enter a rating from 1 to 5.', 422, 'RATING');
  const r = needRemarks(remarks); const from = finalRating(p); p.changedRating = round2(n);
  note(p, `Rating changed from ${from.toFixed(2)} to ${p.changedRating.toFixed(2)}`, by, r);
  D.logChange(by, 'Rating Changed', 'Results', nameOf(p.employeeId), `${from.toFixed(2)} → ${p.changedRating.toFixed(2)}: ${r}`);
}
export function restoreRating(by, p, remarks) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'For Approval');
  if (p.changedRating == null) stop('The rating has not been changed.');
  const r = needRemarks(remarks); p.changedRating = null; note(p, 'Original rating restored', by, r);
  D.logChange(by, 'Original Rating Restored', 'Results', nameOf(p.employeeId), r);
}
export function returnToManager(by, p, remarks) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'For Approval');
  const r = needRemarks(remarks); p.status = 'Manager Review'; p.returnNote = r; note(p, 'Returned to manager', by, r);
  D.email(p.managerId, `${nameOf(p.employeeId)}'s result was returned to you`);
  D.logChange(by, 'Returned To Manager', 'Results', nameOf(p.employeeId), r);
}
export function approve(by, list) {
  for (const p of list) { assertOpen(cycleById(p.cycleId)); assertStatus(p, 'For Approval'); }
  for (const p of list) {
    p.status = 'Approved'; note(p, `Approved at ${finalRating(p).toFixed(2)}`, by);
    D.logChange(by, 'Rating Approved', 'Results', nameOf(p.employeeId), finalRating(p).toFixed(2));
    D.email(p.managerId, `${nameOf(p.employeeId)}'s rating is approved. Please discuss and share it.`);
    send(p);
  }
}
/** Approver can reopen until the cycle is closed; the next approval sends a correction. */
export function reopen(by, p, remarks) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'Approved', 'Shared', 'Acknowledged');
  const r = needRemarks(remarks); p.status = 'For Approval'; p.acknowledgedAt = null; note(p, 'Reopened', by, r);
  for (const d of deliveries) if (d.participantId === p.id && d.status === 'Failed') d.status = 'Cancelled'; // never send a rating that is being corrected
  D.email(p.managerId, `${nameOf(p.employeeId)}'s rating was reopened`);
  D.logChange(by, 'Rating Reopened', 'Results', nameOf(p.employeeId), r);
}

// ── 4.1 Send to Salesforce and Salary Adjustment ─────────────────────────────
function attempt(d) {
  d.attempts++; d.at = D.nowIso(); const first = d.status === 'New';
  if (D.salesforce.send(d)) { d.status = 'Sent'; D.logChange('System', d.correction ? 'Correction Sent' : 'Rating Sent', 'Salesforce', nameOf(d.employeeId), `${d.rating.toFixed(2)} (simulated)`); return; }
  d.status = 'Failed';
  if (first) { D.logChange('System', 'Sending Failed', 'Salesforce', nameOf(d.employeeId)); emailSystemAdmins(`A rating could not be sent to Salesforce (${nameOf(d.employeeId)})`); }
}
function send(p) {
  const d = { id: `S-${seq.d++}`, participantId: p.id, employeeId: p.employeeId, cycleId: p.cycleId, rating: finalRating(p), correction: deliveries.some((x) => x.participantId === p.id && x.status === 'Sent'), status: 'New', attempts: 0, at: null };
  deliveries.push(d); attempt(d);
}
export function retryDeliveries(by) { const f = deliveries.filter((d) => d.status === 'Failed'); f.forEach(attempt); D.logChange(by, 'Sending Retried', 'Salesforce', '', `${f.length} record(s)`); return { tried: f.length, failed: f.filter((d) => d.status === 'Failed').length }; }
export const deliveryOf = (pid) => deliveries.filter((d) => d.participantId === pid).at(-1) ?? null;

// ── 4.2 – 4.4 Share, acknowledge, close ──────────────────────────────────────
export function share(by, p, goals) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'Approved');
  const g = (Array.isArray(goals) ? goals : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 10).map((x) => x.slice(0, 300));
  if (!g.length) stop('Add at least one goal for the next cycle.', 422, 'GOALS');
  p.goals = g; p.status = 'Shared'; note(p, 'Result shared with employee', by);
  D.email(p.employeeId, 'Your evaluation result is ready'); D.logChange(by, 'Result Shared', 'Results', nameOf(p.employeeId));
}
export function acknowledge(p, comment) {
  assertOpen(cycleById(p.cycleId)); assertStatus(p, 'Shared');
  p.employeeComment = String(comment ?? '').trim().slice(0, 2000); p.acknowledgedAt = D.nowIso(); p.status = 'Acknowledged'; note(p, 'Acknowledged', p.employeeId, p.employeeComment);
  D.logChange(p.employeeId, 'Result Acknowledged', 'Results', nameOf(p.employeeId));
}
export function closeCycle(by, c) {
  assertOpen(c);
  const open = inCycle(c.id).filter((p) => p.status !== 'Acknowledged');
  if (open.length) stop(`${open.length} ${open.length === 1 ? 'employee has' : 'employees have'} not acknowledged a result yet.`);
  c.status = 'Closed'; c.closedAt = D.nowIso(); D.logChange(by, 'Cycle Closed', 'Cycle', c.name);
}

// ── SF.6 Changes during a cycle ──────────────────────────────────────────────
export function addEmployee(by, c, empId) {
  assertOpen(c); const e = byId(empId);
  if (!e?.managerId) stop('Choose an employee who has a manager.', 422, 'INVALID');
  if (openCycleOf(empId)) stop(`${e.name} is already in an open cycle.`);
  if (c.periodEnded) stop('The evaluation period has already ended.');
  const p = addParticipant(c, empId); D.logChange(by, 'Employee Added', 'Cycle', e.name, c.name); D.email(p.managerId, `Please confirm that ${e.name} is on your team (${c.name})`); return p;
}
export function removeEmployee(by, p, dropTasks) {
  const c = cycleById(p.cycleId); assertOpen(c); assertStatus(p, 'Preparing', 'Evaluating', 'Manager Review', 'For Approval');
  p.status = 'Removed'; for (const e of evaluations) if (e.participantId === p.id && e.status === 'Open') e.status = 'Dropped';
  if (dropTasks) for (const e of evaluations.filter((x) => x.cycleId === c.id && x.raterId === p.employeeId && x.status === 'Open' && ANONYMOUS.includes(x.group))) {
    e.status = 'Dropped'; const o = participantById(e.participantId); if (!o) continue;
    o.peerIds = o.peerIds.filter((x) => x !== p.employeeId); calculateIfDone(o);
  }
  D.logChange(by, 'Employee Removed', 'Cycle', nameOf(p.employeeId), c.name);
}
/** The questionnaire can change only until the evaluations are sent, so all raters answer the same questions. */
export function changeForm(by, p, formId) {
  assertOpen(cycleById(p.cycleId));
  if (p.status !== 'Preparing') stop('The evaluations were already sent, so the questionnaire can no longer change.');
  const f = publishedForm(formId); p.formId = f.id; p.formChosen = true;
  note(p, `Questionnaire changed to ${f.name}`, by); D.logChange(by, 'Questionnaire Changed', 'Cycle', nameOf(p.employeeId), f.name);
}
export function changeManager(by, p, managerId) {
  const c = cycleById(p.cycleId); assertOpen(c); assertStatus(p, 'Preparing', 'Evaluating', 'Manager Review');
  const m = byId(managerId);
  if (!m || m.id === p.employeeId || descendants(p.employeeId).some((x) => x.id === managerId)) stop('Choose a valid manager.', 422, 'INVALID');
  if (!m.roles.includes('manager')) m.roles.splice(1, 0, 'manager');
  p.managerId = managerId; p.approverId = approverFor(p.employeeId, managerId); p.peerIds = p.peerIds.filter((x) => x !== managerId);
  // After a move, drop any pairing where someone would now rate a person above them.
  for (const o of inCycle(c.id)) {
    const keep = o.peerIds.filter((x) => !reportsTo(c.id, x, o.employeeId));
    if (keep.length === o.peerIds.length) continue;
    o.peerIds = keep; if (o !== p && o.status === 'Evaluating') { syncEvaluations(c, o); calculateIfDone(o); }
  }
  if (p.status === 'Preparing') { // the new manager has to confirm too
    p.confirmed = false; p.confirmedBy = null; p.rejected = null;
    D.email(managerId, `Please confirm that ${nameOf(p.employeeId)} is on your team (${c.name})`);
  }
  if (p.status === 'Preparing' && !p.formChosen) p.formId = formIdFor(c, p.employeeId, managerId);
  if (p.status === 'Evaluating') syncEvaluations(c, p);
  note(p, `Manager changed to ${m.name}`, by); D.logChange(by, 'Manager Changed', 'Cycle', nameOf(p.employeeId), m.name); calculateIfDone(p);
}

// ── HR access rule (manual, "HR Access Levels", with the 360 change in SF.4) ─
/** Results: the employee and their manager must both be at or below the viewer's level. Never your own. */
export function hrCanSeeResult(viewer, p) {
  if (p.employeeId === viewer.id || viewer.hrLevel <= 0) return false;
  if (viewer.hrLevel >= 3) return true;
  return byId(p.employeeId).hrLevel <= viewer.hrLevel && (byId(p.managerId)?.hrLevel ?? 0) <= viewer.hrLevel;
}
/** Single forms: peer forms are Level 3 only, because they show who wrote them. */
export function hrCanOpenForm(viewer, ev) {
  if (ev.employeeId === viewer.id) return ev.group === 'self';
  if (viewer.hrLevel >= 3) return true;
  if (viewer.hrLevel <= 0 || ANONYMOUS.includes(ev.group)) return false;
  return byId(ev.employeeId).hrLevel <= viewer.hrLevel && (byId(ev.raterId)?.hrLevel ?? 0) <= viewer.hrLevel;
}

// ── Sample cycles ────────────────────────────────────────────────────────────
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const GOOD = ['Reliable and easy to work with.', 'Explains technical topics clearly.', 'Stays calm when priorities change.', 'Always follows through on commitments.', 'Shares knowledge with the team.'];
const BETTER = ['Could share progress updates earlier.', 'Could delegate more.', 'Could speak up more in meetings.', 'Could document decisions better.', 'Could plan further ahead.'];
function sample(form, key) {
  const h = hash(key); const a = {};
  questionIds(form).forEach((id, i) => { a[id] = 3 + ((h >>> (i % 11)) % 3); });
  a.strengths = GOOD[h % GOOD.length]; a.improve = BETTER[(h >>> 3) % BETTER.length];
  return a;
}
function seed() {
  const t = D.today(); const fy = D.clock.now().getFullYear();
  const mk = (name, year, start, due, status) => { const c = { id: `C-${seq.c++}`, name, fy: year, startDate: start, dueDate: due, confirmBy: start, formId: 'F-1', assignments: [], weights: { ...DEFAULT_WEIGHTS }, status, createdBy: 'SS-1008', createdAt: `${D.addDays(start, -10)}T08:00:00Z`, reminded: [...REMINDER_DAYS], periodEnded: status === 'Closed', closedAt: status === 'Closed' ? `${D.addDays(due, 30)}T08:00:00Z` : null }; cycles.push(c); return c; };
  const go = (c, empId, target, opts = {}) => {
    const p = addParticipant(c, empId); p.peerIds = p.peerIds.filter((x) => !D.NEW_HIRES.includes(x)); if (opts.alsoPeer) p.peerIds.push(opts.alsoPeer); const form = formOf(p); const at = (n) => STATUSES.indexOf(target) >= STATUSES.indexOf(n);
    if (target === 'Preparing') return;
    p.confirmed = true; p.confirmedBy = p.managerId; p.status = 'Evaluating'; syncEvaluations(c, p, false);
    for (const e of evalsFor(p.id)) if (at('Manager Review') || (opts.done ?? []).includes(e.group) || (opts.donePeers ?? []).includes(e.raterId)) { e.status = 'Submitted'; e.answers = sample(form, c.id + e.employeeId + e.raterId); e.submittedAt = `${D.addDays(c.startDate, 3)}T09:30:00Z`; }
    calculateIfDone(p);
    if (at('For Approval')) { p.status = 'For Approval'; p.summary = 'Consistent delivery this year. Ready for more ownership in the next cycle.'; }
    if (at('Approved')) { p.status = 'Approved'; send(p); }
    if (at('Shared')) { p.status = 'Shared'; p.goals = ['Lead one cross-team improvement', 'Complete one role-related certification']; }
    if (at('Acknowledged')) { p.status = 'Acknowledged'; p.acknowledgedAt = `${D.addDays(c.startDate, 6)}T10:00:00Z`; }
    p.history = [{ action: 'Sample record', by: 'System', byName: 'System', remarks: '', at: `${c.startDate}T08:00:00Z` }];
  };
  const past = mk(`FY${fy - 1} Annual Review`, fy - 1, `${fy - 1}-11-03`, `${fy - 1}-11-17`, 'Closed');
  past.status = 'Active'; past.periodEnded = false; // open while seeding
  for (const e of D.employees) if (e.managerId && !D.NEW_HIRES.includes(e.id)) go(past, e.id, 'Acknowledged');
  past.status = 'Closed'; past.periodEnded = true;
  const cur = mk(`FY${fy} Annual Review`, fy, D.addDays(t, -5), D.addDays(t, 9), 'Active'); cur.reminded = [];
  go(cur, 'SS-1001', 'Evaluating', { donePeers: ['SS-1009', 'SS-1012', 'SS-1013'] }); // waiting for Ana, Ben (peer) and Marco (manager)
  go(cur, 'SS-1002', 'Manager Review'); go(cur, 'SS-1009', 'For Approval'); go(cur, 'SS-1010', 'Acknowledged');
  go(cur, 'SS-1011', 'Evaluating', { done: ['self'], alsoPeer: 'SS-1001' }); // Ana gives feedback on Iris
  go(cur, 'SS-1006', 'For Approval'); go(cur, 'SS-1003', 'Evaluating', { done: ['manager'] });
  go(cur, 'SS-1004', 'For Approval'); go(cur, 'SS-1007', 'Approved'); go(cur, 'SS-1012', 'For Approval');
  go(cur, 'SS-1013', 'Preparing'); go(cur, 'SS-1014', 'Shared'); go(cur, 'SS-1005', 'Preparing');
  go(cur, 'SS-1020', 'Evaluating', { done: ['manager'], alsoPeer: 'SS-1001' }); // ... and on Ines
  const luis = addParticipant(cur, 'SS-1021'); luis.history = []; // waiting for Marco to confirm the raters
  D.outbox.length = 0; D.changeLogs.length = 0; D.sync.last = null;
}
seed();
