// PEA reference backend – Express app. All authorization is enforced HERE, never in the UI.
// A user can use the pages of every role assigned to them (one menu, no role switching). Each request
// is checked twice: the role allows the page, and the record belongs to that user.
import express from 'express';
import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import * as D from './data.js';
import * as P from './process.js';

const { employees, byId, nameOf } = D;

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  const sessions = new Map(); // token → userId
  const fail = (res, status, message, code) => res.status(status).json({ error: message, code });
  const deny = (message, code = 'FORBIDDEN', status = 403) => { throw new P.ProcessError(message, status, code); };
  const h = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
  const person = (id) => { const e = byId(id); return e ? { id: e.id, name: e.name, title: e.title, tower: e.tower, project: e.project } : null; };
  const publicUser = (e) => ({ id: e.id, name: e.name, title: e.title, email: e.email, tower: e.tower, hrLevel: e.hrLevel });

  app.use('/api', (_req, _res, next) => { P.tick(); next(); }); // date-driven steps

  // ── Authentication ─────────────────────────────────────────────────────────
  // DEMO ONLY: production signs in through the company gateway. No passwords are handled here.
  app.get('/api/auth/demo-users', (_req, res) => {
    const card = (e) => ({ id: e.id, name: e.name, title: e.title, roles: e.roles });
    res.json({ main: D.DEMO_USERS.map((u) => ({ ...card(byId(u.id)), role: u.role, does: u.does })), others: employees.filter((e) => !D.DEMO_USERS.some((u) => u.id === e.id)).map(card) });
  });
  const session = (user) => ({ user: publicUser(user), roles: user.roles, pages: D.capsOf(user) });
  app.post('/api/auth/demo-login', (req, res) => {
    const user = byId(req.body?.userId);
    if (!user) return fail(res, 401, 'Unknown user', 'AUTH');
    const token = crypto.randomUUID(); sessions.set(token, user.id);
    D.logChange(user.id, 'Signed In', 'Sessions');
    res.json({ token, ...session(user) });
  });
  const auth = (req, res, next) => {
    req.token = (req.headers.authorization || '').replace(/^Bearer /, '');
    req.user = byId(sessions.get(req.token));
    if (!req.user) return fail(res, 401, 'Not authenticated', 'AUTH');
    next();
  };
  const need = (cap) => [auth, (req, res, next) => (D.capsOf(req.user).includes(cap) ? next() : fail(res, 403, 'Your roles do not include this page.', 'ROLE_FORBIDDEN'))];
  app.get('/api/auth/session', auth, (req, res) => res.json(session(req.user)));
  app.post('/api/auth/logout', auth, (req, res) => { D.logChange(req.user.id, 'Signed Out', 'Sessions'); sessions.delete(req.token); res.json({ ok: true }); });

  // ── Shared shapes ──────────────────────────────────────────────────────────
  const cycleCard = (c) => ({ id: c.id, name: c.name, fy: c.fy, status: c.status, startDate: c.startDate, dueDate: c.dueDate, confirmBy: c.confirmBy, periodEnded: c.periodEnded, weights: c.weights });
  const newestFirst = () => [...P.cycles].sort((a, b) => (a.status === 'Closed') - (b.status === 'Closed') || b.startDate.localeCompare(a.startDate));
  /** The cycle asked for; otherwise the first with work waiting for this user, then the first with any of their people, then the newest. */
  const pickCycle = (req, mine, waiting) => {
    const list = newestFirst(); const has = (test) => list.find((c) => P.inCycle(c.id).some((p) => mine(p) && test(p, c)));
    return P.cycleById(req.query.cycle) ?? has((p, c) => c.status !== 'Closed' && waiting(p)) ?? has(() => true) ?? list[0];
  };
  const participant = (req) => P.participantById(req.params.pid) ?? deny('Employee record not found.', 'NOT_FOUND', 404);
  const progress = (p) => { const e = P.evalsFor(p.id); return { done: e.filter((x) => x.status === 'Submitted').length, total: e.length }; };
  const formName = (p) => { const f = P.formOf(p); return `${f.name} (version ${f.version})`; };
  const toConfirm = (p) => p.status === 'Preparing' && !p.confirmed && !p.rejected;
  const rejection = (p) => (p.rejected ? { reason: p.rejected.reason, at: p.rejected.at, byName: nameOf(p.rejected.by) } : null);
  const hasResult = (p) => !!p.result && !['Preparing', 'Evaluating'].includes(p.status);
  const row = (p, showRating) => ({
    id: p.id, employee: person(p.employeeId), manager: person(p.managerId), status: p.status, confirmed: p.confirmed, rejected: rejection(p), canAssignPeers: ['Preparing', 'Evaluating'].includes(p.status) && !p.rejected && P.cycleById(p.cycleId).status !== 'Closed' && !(p.status === 'Evaluating' && P.cycleById(p.cycleId).periodEnded), progress: progress(p),
    rating: showRating && hasResult(p) ? P.finalRating(p) : null, changed: showRating && p.changedRating != null, overdueManager: p.escalated && p.status === 'Evaluating',
  });
  /** The result as managers, approvers and HR see it. Peer raters are never identified. */
  const resultView = (p) => {
    const c = P.cycleById(p.cycleId);
    return {
      id: p.id, employee: person(p.employeeId), manager: person(p.managerId), approver: person(p.approverId), form: formName(p), cycle: cycleCard(c), status: p.status, progress: progress(p),
      result: hasResult(p) ? p.result : null, rating: hasResult(p) ? P.finalRating(p) : null, changedRating: p.changedRating, summary: p.summary, goals: p.goals, returnNote: p.returnNote,
      selfReturned: p.selfReturned, employeeComment: p.employeeComment, acknowledgedAt: p.acknowledgedAt, history: p.history,
    };
  };
  const formView = (ev, readOnly) => {
    const c = P.cycleById(ev.cycleId);
    return { id: ev.id, group: ev.group, status: ev.status, employee: person(ev.employeeId), cycle: cycleCard(c), form: P.formOf(P.participants.find((x) => x.id === ev.participantId)), comments: D.COMMENTS.map((x) => ({ id: x.id, text: ev.group === 'self' ? x.selfText : x.text })), scale: D.RATING_SCALE, answers: ev.answers, savedAt: ev.savedAt, submittedAt: ev.submittedAt, returnRemarks: ev.status === 'Open' ? ev.returnRemarks ?? null : null, readOnly };
  };

  // ═══ MY TASKS (everyone) ═══════════════════════════════════════════════════
  const isOpen = (x) => P.cycleById(x.cycleId).status !== 'Closed';
  app.get('/api/tasks', auth, h((req, res) => {
    const me = req.user.id; const caps = D.capsOf(req.user); const today = D.today();
    const mine = P.evaluations.filter((e) => e.raterId === me);
    const card = (e) => { const c = P.cycleById(e.cycleId); const p = P.participants.find((x) => x.id === e.participantId); const due = e.previous ? p.selfReturnDue : c.dueDate; const total = P.questionIds(P.formOf(p)); return { id: e.id, group: e.group, employee: person(e.employeeId), cycle: c.name, due, overdue: today > due, daysLeft: D.daysBetween(today, due), answered: total.filter((q) => e.answers[q]).length, questions: total.length, returned: !!e.previous, submittedAt: e.submittedAt }; };
    const actions = []; const live = P.participants.filter((p) => p.status !== 'Removed' && isOpen(p));
    // One action per cycle, so the link always opens the cycle it is about.
    const add = (key, all, to, text) => { for (const id of new Set(all.map((p) => p.cycleId))) { const list = all.filter((p) => p.cycleId === id); actions.push({ key, count: list.length, to: to.startsWith('/admin') ? to : `${to}?cycle=${id}`, text: text(list.length), cycle: P.cycleById(id).name, names: list.slice(0, 3).map((p) => nameOf(p.employeeId)) }); } };
    const s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    for (const p of live.filter((x) => x.employeeId === me && x.status === 'Shared')) actions.push({ key: `ack-${p.id}`, count: 1, to: `/results/${p.id}`, text: `View and acknowledge your ${P.cycleById(p.cycleId).name} result`, names: [] });
    if (caps.includes('team')) {
      const t = live.filter((p) => p.managerId === me);
      const a = t.filter((p) => toConfirm(p)); add('confirm', a, '/team', (n) => `Confirm or reject ${s(n, 'team member')}`);
      const b = t.filter((p) => p.status === 'Manager Review'); add('review', b, '/team', (n) => `Review ${s(n, 'result')} and submit for approval`);
      const c = t.filter((p) => p.status === 'Approved'); add('share', c, '/team', (n) => `Discuss and share ${s(n, 'result')}`);
    }
    if (caps.includes('approvals')) {
      const t = live.filter((p) => p.approverId === me);
      const a = t.filter((p) => p.status === 'For Approval'); add('approve', a, '/approvals', (n) => `Approve ${s(n, 'rating')}`);
      const o = t.filter((p) => p.status === 'Evaluating' && p.escalated); add('overdue', o, '/approvals', (n) => `Follow up ${s(n, 'overdue manager evaluation')}`);
    }
    if (caps.includes('hr')) for (const c of P.cycles.filter((x) => x.status !== 'Closed' && today > x.confirmBy)) { const a = P.inCycle(c.id).filter((p) => toConfirm(p)); add(`hr-${c.id}`, a, `/admin/cycles/${c.id}`, (n) => `${s(n, 'employee')} not confirmed by their manager yet`); }
    if (caps.includes('hr')) for (const c of P.cycles.filter((x) => x.status !== 'Closed')) add('rejected', P.inCycle(c.id).filter((p) => p.rejected), `/admin/cycles/${c.id}`, (n) => `Fix ${s(n, 'employee')} rejected by their manager`);
    if (caps.includes('system') && D.sync.status === 'Failed') actions.push({ key: 'sync', count: 1, to: '/admin/system', text: 'The Salesforce sync failed. Run it again.', names: [] });
    if (caps.includes('system')) { const f = P.deliveries.filter((d) => d.status === 'Failed'); if (f.length) actions.push({ key: 'send', count: f.length, to: '/admin/system', text: `${s(f.length, 'rating')} could not be sent to Salesforce`, names: [] }); }
    res.json({
      evaluations: mine.filter((e) => e.status === 'Open' && isOpen(e)).map(card).sort((a, b) => a.due.localeCompare(b.due) || (a.group === 'self' ? -1 : b.group === 'self' ? 1 : 0)),
      actions, submitted: mine.filter((e) => e.status === 'Submitted').map(card).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    });
  }));
  /** Only the rater can open or submit an evaluation. */
  const myEval = (req) => { const e = P.evaluations.find((x) => x.id === req.params.id); if (!e || e.raterId !== req.user.id || e.status === 'Dropped') deny('You cannot open this evaluation.'); return e; };
  app.get('/api/tasks/:id', auth, h((req, res) => { const e = myEval(req); res.json(formView(e, e.status !== 'Open' || !isOpen(e))); }));
  app.put('/api/tasks/:id/draft', auth, h((req, res) => { const e = myEval(req); P.saveDraft(e, req.body?.answers); res.json({ savedAt: e.savedAt }); }));
  app.post('/api/tasks/:id/submit', auth, h((req, res) => { P.submitEvaluation(myEval(req), req.body?.answers); res.json({ ok: true }); }));

  // ═══ MY RESULTS (everyone) – only after the manager shares them ════════════
  const mySharedResult = (req) => { const p = P.participantById(req.params.pid); if (!p || p.employeeId !== req.user.id || !['Shared', 'Acknowledged'].includes(p.status)) deny('This result is not available to you.'); return p; };
  app.get('/api/results', auth, h((req, res) => {
    const mine = P.participants.filter((p) => p.employeeId === req.user.id && p.status !== 'Removed');
    const shared = (p) => ['Shared', 'Acknowledged'].includes(p.status);
    res.json({ results: mine.filter(shared).map((p) => ({ id: p.id, cycle: cycleCard(P.cycleById(p.cycleId)), status: p.status, rating: P.finalRating(p) })).sort((a, b) => b.cycle.startDate.localeCompare(a.cycle.startDate)), inProgress: mine.filter((p) => !shared(p)).map((p) => ({ id: p.id, cycle: P.cycleById(p.cycleId).name })) });
  }));
  app.get('/api/results/:pid', auth, h((req, res) => {
    const { id, employee, manager, cycle, status, result, rating, summary, goals, employeeComment, acknowledgedAt } = resultView(mySharedResult(req));
    // The employee sees the final rating. Internal remarks and history are not sent.
    res.json({ id, employee, manager, cycle, status, result, rating, summary, goals, employeeComment, acknowledgedAt });
  }));
  app.post('/api/results/:pid/acknowledge', auth, h((req, res) => { P.acknowledge(mySharedResult(req), req.body?.comment); res.json({ ok: true }); }));

  // ═══ MY TEAM (Manager) ═════════════════════════════════════════════════════
  const teamOf = (req) => { const p = participant(req); if (p.managerId !== req.user.id) deny('This employee does not report to you.'); return p; };
  const raters = (p) => ({ peers: p.peerIds.map(person) });
  const peerChoices = (p) => employees.filter((e) => e.id !== p.employeeId && e.id !== p.managerId && !P.reportsTo(p.cycleId, e.id, p.employeeId)).map((e) => person(e.id));
  app.get('/api/team', ...need('team'), h((req, res) => {
    const c = pickCycle(req, (p) => p.managerId === req.user.id, (p) => (toConfirm(p)) || ['Manager Review', 'Approved'].includes(p.status)); const all = P.inCycle(c.id); const mine = all.filter((p) => p.managerId === req.user.id);
    const below = new Set(D.descendants(req.user.id).map((e) => e.id));
    res.json({
      cycle: cycleCard(c), cycles: newestFirst().map(cycleCard), minResponses: P.MIN_RESPONSES,
      toConfirm: c.status === 'Closed' ? [] : mine.filter((p) => toConfirm(p)).map((p) => ({ id: p.id, employee: person(p.employeeId), ...raters(p) })),
      rows: mine.map((p) => row(p, true)),
      // Everyone further down the line: status only, no ratings.
      organization: all.filter((p) => p.managerId !== req.user.id && below.has(p.employeeId)).map((p) => row(p, false)),
    });
  }));
  app.post('/api/team/confirm', ...need('team'), h((req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const list = ids.map((id) => P.participantById(id)); if (!list.length) deny('Nothing to confirm.', 'INVALID', 422);
    if (list.some((p) => p?.managerId !== req.user.id)) deny('This employee does not report to you.');
    P.confirmRaters(req.user.id, list); res.json({ confirmed: list.length });
  }));
  app.post('/api/team/:pid/reject', ...need('team'), h((req, res) => { P.rejectMember(req.user.id, teamOf(req), req.body?.remarks); res.json({ ok: true }); }));
  app.post('/api/team/:pid/undo-reject', ...need('team'), h((req, res) => { P.undoReject(req.user.id, teamOf(req)); res.json({ ok: true }); }));
  app.get('/api/team/:pid/raters', ...need('team'), h((req, res) => { const p = teamOf(req); res.json({ employee: person(p.employeeId), ...raters(p), choices: peerChoices(p), max: P.MAX_PEERS, min: P.MIN_RESPONSES.peer, locked: p.status === 'Evaluating' ? p.peerIds : [] }); }));
  app.put('/api/team/:pid/raters', ...need('team'), h((req, res) => { const p = teamOf(req); // Once sent, a manager may only add. Removing would reveal who has already answered (their feedback is kept).
    if (p.rejected) deny('You rejected this employee. Undo the rejection first.', 'STATE', 409);
    if (p.status === 'Evaluating' && P.cycleById(p.cycleId).periodEnded) deny('The evaluation period has ended.', 'STATE', 409);
    if (p.status === 'Evaluating' && p.peerIds.some((id) => !req.body?.peerIds?.includes(id))) deny('Evaluations are already sent. You can add peers, but only HR Admin can remove them.', 'STATE', 409);
    P.setPeers(req.user.id, p, req.body?.peerIds); res.json(raters(p)); }));
  app.get('/api/team/:pid', ...need('team'), h((req, res) => res.json(resultView(teamOf(req)))));
  app.post('/api/team/:pid/submit', ...need('team'), h((req, res) => { P.submitForApproval(req.user.id, teamOf(req), req.body?.summary); res.json({ ok: true }); }));
  app.post('/api/team/:pid/return-self', ...need('team'), h((req, res) => { P.returnSelf(req.user.id, teamOf(req), req.body?.remarks); res.json({ ok: true }); }));
  app.post('/api/team/:pid/share', ...need('team'), h((req, res) => { P.share(req.user.id, teamOf(req), req.body?.goals); res.json({ ok: true }); }));

  // ═══ APPROVALS (Tower Head) ════════════════════════════════════════════════
  const toApprove = (req) => { const p = participant(req); if (p.approverId !== req.user.id) deny('This employee is not assigned to you for approval.'); return p; };
  app.get('/api/approvals', ...need('approvals'), h((req, res) => {
    const c = pickCycle(req, (p) => p.approverId === req.user.id, (p) => p.status === 'For Approval' || (p.status === 'Evaluating' && p.escalated));
    res.json({ cycle: cycleCard(c), cycles: newestFirst().map(cycleCard), rows: P.inCycle(c.id).filter((p) => p.approverId === req.user.id).map((p) => row(p, ['For Approval', 'Approved', 'Shared', 'Acknowledged'].includes(p.status))) });
  }));
  app.post('/api/approvals/approve', ...need('approvals'), h((req, res) => {
    const ids = [...new Set(Array.isArray(req.body?.ids) ? req.body.ids : [])]; const list = ids.map((id) => P.participantById(id));
    if (!list.length) deny('Select at least one employee.', 'INVALID', 422);
    if (list.some((p) => p?.approverId !== req.user.id)) deny('One or more employees are not assigned to you for approval.');
    P.approve(req.user.id, list); res.json({ approved: list.length });
  }));
  app.get('/api/approvals/:pid', ...need('approvals'), h((req, res) => {
    const p = toApprove(req); if (['Preparing', 'Evaluating', 'Manager Review'].includes(p.status)) deny('This result is not ready for approval yet.', 'STATE', 409);
    res.json({ ...resultView(p), delivery: P.deliveryOf(p.id) });
  }));
  const approverAction = (path, fn) => app.post(`/api/approvals/:pid/${path}`, ...need('approvals'), h((req, res) => { fn(req, toApprove(req)); res.json({ ok: true }); }));
  approverAction('change-rating', (req, p) => P.changeRating(req.user.id, p, req.body?.rating, req.body?.remarks));
  approverAction('restore-rating', (req, p) => P.restoreRating(req.user.id, p, req.body?.remarks));
  approverAction('return', (req, p) => P.returnToManager(req.user.id, p, req.body?.remarks));
  approverAction('reopen', (req, p) => P.reopen(req.user.id, p, req.body?.remarks));

  // ═══ ADMIN – evaluation cycles (HR Admin) ══════════════════════════════════
  const hr = need('hr');
  const cyc = (req) => P.cycleById(req.params.id) ?? deny('Cycle not found.', 'NOT_FOUND', 404);
  const counts = (list) => Object.fromEntries(P.STATUSES.map((s) => [s, list.filter((p) => p.status === s).length]));
  app.get('/api/admin/cycles', ...hr, h((_req, res) => res.json({ cycles: newestFirst().map((c) => { const l = P.inCycle(c.id); return { ...cycleCard(c), employees: l.length, finished: l.filter((p) => p.status === 'Acknowledged').length }; }) })));
  app.get('/api/admin/cycle-options', ...hr, h((_req, res) => {
    const t = D.today();
    const towers = {}; for (const e of employees.filter((x) => x.managerId)) towers[e.tower] = (towers[e.tower] ?? 0) + 1;
    res.json({ today: t, defaults: { fy: D.clock.now().getFullYear() + 1, startDate: D.addDays(t, 7), dueDate: D.addDays(t, 21) }, weights: P.DEFAULT_WEIGHTS, groups: P.GROUPS.map(({ key, label }) => ({ key, label, min: P.MIN_RESPONSES[key] })), towers: Object.entries(towers).map(([name, count]) => ({ name, count })), assignTo: P.ASSIGN_BY.map((a) => ({ type: a.type, label: a.label, options: [...new Set(employees.filter((e) => e.managerId).map((e) => a.of(e.managerId, e)))].map((v) => ({ value: v, name: a.type === 'manager' ? nameOf(v) : v })).sort((x, y) => x.name.localeCompare(y.name)) })), forms: D.forms.filter((f) => f.status === 'Published').map((f) => ({ id: f.id, name: f.name, questions: P.questionIds(f).length })) });
  }));
  app.post('/api/admin/cycle-preview', ...hr, h((req, res) => res.json(P.previewCycle(req.body ?? {}))));
  app.post('/api/admin/cycles', ...hr, h((req, res) => { const r = P.createCycle(req.user.id, req.body ?? {}); res.status(201).json({ id: r.cycle.id, included: r.included, skipped: r.skipped }); }));
  /** 4.4 – progress by team (a manager and their direct reports). No ratings. */
  const teamProgress = (c, list) => [...new Set(list.map((p) => p.managerId))].map((m) => {
    const t = list.filter((p) => p.managerId === m); const pr = t.map(progress); const late = c.status !== 'Closed' && D.today() > c.confirmBy;
    return { manager: person(m), employees: t.length, done: pr.reduce((a, x) => a + x.done, 0), total: pr.reduce((a, x) => a + x.total, 0), acknowledged: t.filter((p) => p.status === 'Acknowledged').length,
      overdue: [[t.filter((p) => p.rejected).length, 'rejected'], [t.filter((p) => late && toConfirm(p)).length, 'to confirm'], [t.filter((p) => p.escalated && p.status === 'Evaluating').length, 'manager evaluation']].filter(([n]) => n).map(([n, x]) => `${n} ${x}${n > 1 && x === 'manager evaluation' ? 's' : ''}`) };
  }).sort((a, b) => b.overdue.length - a.overdue.length || a.manager.name.localeCompare(b.manager.name));
  app.get('/api/admin/cycles/:id', ...hr, h((req, res) => {
    const c = cyc(req); const list = P.inCycle(c.id);
    const inIds = new Set(list.map((p) => p.employeeId));
    res.json({
      cycle: cycleCard(c), forms: [...new Set(list.map(formName))], counts: counts(list), teams: teamProgress(c, list), unconfirmed: list.filter((p) => toConfirm(p)).length,
      viewerLevel: req.user.hrLevel, rows: list.map((p) => ({ ...row(p, P.hrCanSeeResult(req.user, p)), form: formName(p), restricted: !P.hrCanSeeResult(req.user, p) })),
      canAdd: c.status === 'Closed' || c.periodEnded ? [] : employees.filter((e) => e.managerId && !inIds.has(e.id)).map((e) => person(e.id)),
    });
  }));
  app.post('/api/admin/cycles/:id/start', ...hr, h((req, res) => { P.startNow(req.user.id, cyc(req)); res.json({ ok: true }); }));
  app.post('/api/admin/cycles/:id/end-period', ...hr, h((req, res) => { P.endPeriodNow(req.user.id, cyc(req)); res.json({ ok: true }); }));
  app.post('/api/admin/cycles/:id/due-date', ...hr, h((req, res) => { P.changeDueDate(req.user.id, cyc(req), req.body?.dueDate); res.json({ ok: true }); }));
  app.post('/api/admin/cycles/:id/close', ...hr, h((req, res) => { P.closeCycle(req.user.id, cyc(req)); res.json({ ok: true }); }));
  app.post('/api/admin/cycles/:id/confirm', ...hr, h((req, res) => { const c = cyc(req); const list = P.inCycle(c.id).filter((p) => toConfirm(p) && (!req.body?.ids || req.body.ids.includes(p.id))); P.confirmRaters(req.user.id, list); res.json({ confirmed: list.length }); }));
  app.post('/api/admin/cycles/:id/employees', ...hr, h((req, res) => { const p = P.addEmployee(req.user.id, cyc(req), req.body?.employeeId); res.status(201).json({ id: p.id }); }));

  const hrView = (req) => { const p = participant(req); if (!P.hrCanSeeResult(req.user, p)) deny(p.employeeId === req.user.id ? 'Your own result is under My Results once your manager shares it.' : `HR Level ${req.user.hrLevel} cannot open this record.`, 'HR_LEVEL'); return p; };
  app.get('/api/admin/employees/:pid', ...hr, h((req, res) => {
    const p = hrView(req); const c = P.cycleById(p.cycleId);
    let n = {}; const named = req.user.hrLevel >= 3;
    const forms = P.evalsFor(p.id).filter((e) => named || !P.ANONYMOUS.includes(e.group)).map((e) => ({ id: e.id, group: P.GROUPS.find((g) => g.key === e.group).label, rater: P.ANONYMOUS.includes(e.group) ? `Rater ${(n[e.group] = (n[e.group] ?? 0) + 1)}` : nameOf(e.raterId), status: e.status, anonymous: P.ANONYMOUS.includes(e.group), canOpen: e.status === 'Submitted' && P.hrCanOpenForm(req.user, e) }));
    const open = c.status !== 'Closed';
    res.json({ ...resultView(p), delivery: P.deliveryOf(p.id), forms, viewerLevel: req.user.hrLevel, formId: p.formId, rejected: rejection(p), manage: { form: open && p.status === 'Preparing', raters: open && ['Preparing', 'Evaluating'].includes(p.status), manager: open && ['Preparing', 'Evaluating', 'Manager Review'].includes(p.status), remove: open && ['Preparing', 'Evaluating', 'Manager Review', 'For Approval'].includes(p.status) } });
  }));
  app.get('/api/admin/employees/:pid/raters', ...hr, h((req, res) => { const p = hrView(req); res.json({ employee: person(p.employeeId), ...raters(p), choices: peerChoices(p), max: P.MAX_PEERS, min: P.MIN_RESPONSES.peer, managers: employees.filter((e) => e.id !== p.employeeId && !D.descendants(p.employeeId).some((x) => x.id === e.id)).map((e) => person(e.id)) }); }));
  app.put('/api/admin/employees/:pid/raters', ...hr, h((req, res) => { P.setPeers(req.user.id, hrView(req), req.body?.peerIds); res.json({ ok: true }); }));
  app.post('/api/admin/employees/:pid/undo-reject', ...hr, h((req, res) => { P.undoReject(req.user.id, hrView(req)); res.json({ ok: true }); }));
  app.put('/api/admin/employees/:pid/form', ...hr, h((req, res) => { P.changeForm(req.user.id, hrView(req), req.body?.formId); res.json({ ok: true }); }));
  app.put('/api/admin/employees/:pid/manager', ...hr, h((req, res) => { P.changeManager(req.user.id, hrView(req), req.body?.managerId); res.json({ ok: true }); }));
  app.delete('/api/admin/employees/:pid', ...hr, h((req, res) => { P.removeEmployee(req.user.id, hrView(req), req.query.dropTasks === '1'); res.json({ ok: true }); }));
  app.get('/api/admin/evaluations/:id', ...hr, h((req, res) => {
    const e = P.evaluations.find((x) => x.id === req.params.id && x.status === 'Submitted'); if (!e) deny('Evaluation not found.', 'NOT_FOUND', 404);
    if (!P.hrCanOpenForm(req.user, e)) deny(P.ANONYMOUS.includes(e.group) ? 'Peer forms are anonymous. Only HR Level 3 can open them.' : `HR Level ${req.user.hrLevel} cannot open this evaluation.`, 'HR_LEVEL');
    const anonymous = P.ANONYMOUS.includes(e.group);
    if (anonymous) D.logChange(req.user.id, 'Anonymous Form Opened', 'Evaluations', nameOf(e.employeeId), e.id);
    res.json({ ...formView(e, true), rater: nameOf(e.raterId), anonymous, participantId: e.participantId });
  }));

  /** One submitted self or manager evaluation as a PDF, to attach to an email. Same HR-level rule as opening it; peer forms stay anonymous and are never exported. */
  app.get('/api/admin/evaluations/:id/pdf', ...hr, h((req, res) => {
    const e = P.evaluations.find((x) => x.id === req.params.id && x.status === 'Submitted'); if (!e) deny('Evaluation not found.', 'NOT_FOUND', 404);
    if (P.ANONYMOUS.includes(e.group)) deny('Peer forms are anonymous and cannot be downloaded.', 'FORBIDDEN');
    if (!P.hrCanOpenForm(req.user, e)) deny(`HR Level ${req.user.hrLevel} cannot open this evaluation.`, 'HR_LEVEL');
    const v = formView(e, true); const who = byId(e.employeeId); const title = e.group === 'self' ? 'Self-evaluation' : 'Manager evaluation';
    const base = `PEA-${who.id}-FY${v.cycle.fy}-${title.replace(' ', '-')}`;
    D.logChange(req.user.id, 'Evaluation Exported', 'Exports', who.name, title);
    const doc = new PDFDocument({ margin: 50 }); res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="${base}.pdf"`); doc.pipe(res);
    doc.fontSize(18).text(title).moveDown(0.3).fontSize(10).fillColor('#666').text(`Seven Seven Global Services Inc. | ${v.cycle.name} | Confidential | SAMPLE DATA`).fillColor('#000').moveDown();
    doc.fontSize(13).text(`${who.name} (${who.id})`).fontSize(10).text(who.title).text(`Evaluated by: ${nameOf(e.raterId)}`).text(`Submitted: ${String(v.submittedAt).slice(0, 10)}`);
    const max = Math.max(...v.scale.map((x) => x.value));
    doc.moveDown().fontSize(9).fillColor('#666').text(`Rating scale: ${v.scale.map((x) => `${x.value} ${x.label}`).join(', ')}`).fillColor('#000');
    for (const c of v.form.competencies) {
      doc.moveDown().font('Helvetica-Bold').fontSize(12).text(c.name).font('Helvetica').fontSize(10);
      for (const q of c.questions) doc.moveDown(0.3).text(q.text).font('Helvetica-Bold').text(`Rating: ${v.answers[q.id] ?? '-'} of ${max}`).font('Helvetica');
    }
    for (const q of v.comments) doc.moveDown().font('Helvetica-Bold').fontSize(11).text(q.text).font('Helvetica').fontSize(10).text(v.answers[q.id] || 'No comment.');
    doc.end();
  }));

  // Exports: same HR-level rule, and never any peer names.
  const xlsx = async (res, name, wb) => { res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`); await wb.xlsx.write(res); res.end(); };
  app.get('/api/admin/cycles/:id/export', ...hr, h(async (req, res) => {
    const c = cyc(req);
    if (req.query.format === 'pdf') {
      const list = P.inCycle(c.id); const n = counts(list); D.logChange(req.user.id, 'Results Exported', 'Exports', c.name, 'PDF');
      const doc = new PDFDocument({ margin: 50 }); res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="PEA-FY${c.fy}.pdf"`); doc.pipe(res);
      const line = (cells, bold) => { if (doc.y > 720) doc.addPage(); const y = doc.y; let x = 50; for (const [t, w] of cells) { doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).text(String(t), x, y, { width: w - 8, height: 11, ellipsis: true }); x += w; } doc.x = 50; doc.y = y + 16; };
      const title = (t) => { doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).text(t, 50).moveDown(0.4); };
      doc.fontSize(18).text(c.name).fontSize(10).fillColor('#666').text(`Seven Seven Global Services Inc. | ${c.startDate} to ${c.dueDate} | ${c.status} | SAMPLE DATA`).fillColor('#000');
      title('Progress by status'); P.STATUSES.forEach((s) => line([[s, 160], [n[s], 60]]));
      title('Progress by team'); line([['Manager', 150], ['Employees', 70], ['Evaluations in', 90], ['Acknowledged', 90], ['Overdue', 110]], true);
      teamProgress(c, list).forEach((t) => line([[t.manager.name, 150], [t.employees, 70], [`${t.done} of ${t.total}`, 90], [`${t.acknowledged} of ${t.employees}`, 90], [t.overdue.join(', ') || '-', 110]]));
      title('Employees'); line([['Employee', 150], ['Manager', 130], ['Status', 110], ['Rating', 110]], true);
      list.forEach((p) => { const see = P.hrCanSeeResult(req.user, p); line([[nameOf(p.employeeId), 150], [nameOf(p.managerId), 130], [p.status, 110], [!see ? 'Restricted' : hasResult(p) ? P.finalRating(p).toFixed(2) : '-', 110]]); });
      doc.end(); return;
    }
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Results');
    ws.addRow(['Employee ID', 'Employee', 'Tower', 'Manager', 'Questionnaire', 'Status', 'Rating', ...P.GROUPS.map((g) => `${g.label} average`)]).font = { bold: true };
    for (const p of P.inCycle(c.id)) { const ok = P.hrCanSeeResult(req.user, p) && hasResult(p); ws.addRow([p.employeeId, nameOf(p.employeeId), byId(p.employeeId).tower, nameOf(p.managerId), formName(p), p.status, ok ? P.finalRating(p) : null, ...P.GROUPS.map((g) => (ok ? p.result.groups.find((x) => x.key === g.key).average : null))]); }
    ws.columns.forEach((x) => { x.width = 20; });
    D.logChange(req.user.id, 'Results Exported', 'Exports', c.name, 'Excel'); await xlsx(res, `PEA-FY${c.fy}`, wb);
  }));
  app.get('/api/admin/employees/:pid/export', ...hr, h(async (req, res) => {
    const p = hrView(req); if (!hasResult(p)) deny('There is no result to export yet.', 'STATE', 409);
    const c = P.cycleById(p.cycleId); const e = byId(p.employeeId); const base = `PEA-${e.id}-FY${c.fy}`; const excel = req.query.format === 'xlsx';
    D.logChange(req.user.id, 'Result Exported', 'Exports', e.name, excel ? 'Excel' : 'PDF');
    if (excel) {
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Result');
      ws.addRow([`${e.name} (${e.id})`, c.name]).font = { bold: true }; ws.addRow(['Final rating', P.finalRating(p)]); ws.addRow([]);
      ws.addRow(['Group', 'Average', 'Responses', 'Weight used (%)']).font = { bold: true };
      p.result.groups.forEach((g) => ws.addRow([g.label, g.average ?? 'Too few responses', g.responses, g.weightUsed]));
      ws.columns.forEach((x) => { x.width = 26; }); return xlsx(res, base, wb);
    }
    const doc = new PDFDocument({ margin: 50 }); res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="${base}.pdf"`); doc.pipe(res);
    doc.fontSize(18).text('Performance Evaluation Result').moveDown(0.3).fontSize(10).fillColor('#666').text(`Seven Seven Global Services Inc. | ${c.name} | SAMPLE DATA`).fillColor('#000').moveDown();
    doc.fontSize(13).text(`${e.name} (${e.id})`).fontSize(10).text(`${e.title} | Manager: ${nameOf(p.managerId)} | Status: ${p.status}`).moveDown();
    doc.fontSize(14).text(`Final rating: ${P.finalRating(p).toFixed(2)} out of 5`).moveDown();
    p.result.groups.forEach((g) => doc.fontSize(11).text(`${g.label}: ${g.average == null ? 'too few responses' : `${g.average.toFixed(2)} (${g.weightUsed}% of the rating)`}`));
    if (p.summary) doc.moveDown().fontSize(12).text("Manager's summary").fontSize(10).text(p.summary);
    for (const g of p.result.comments) { doc.moveDown().fontSize(12).text(`${g.label} comments`); g.items.forEach((i) => { doc.fontSize(10).text(i.prompt); i.texts.forEach((t) => doc.text(`  - ${t}`)); }); }
    if (p.goals.length) { doc.moveDown().fontSize(12).text('Goals').fontSize(10); p.goals.forEach((g) => doc.text(`  - ${g}`)); }
    doc.end();
  }));

  // ═══ ADMIN – evaluation forms (HR Admin) ═══════════════════════════════════
  let formSeq = D.forms.length + 1; let qSeq = 1;
  const formById = (id) => D.forms.find((f) => f.id === id) ?? deny('Form not found.', 'NOT_FOUND', 404);
  /** Rebuilds the form from known fields only. `strict` is used when publishing. */
  const cleanForm = (b, strict) => {
    const bad = (m) => deny(m, 'INVALID', 422); const name = String(b?.name ?? '').trim(); if (name.length < 3) bad('Enter a form name.');
    const competencies = (Array.isArray(b?.competencies) ? b.competencies : []).slice(0, 20).map((c) => ({ id: `n${qSeq++}`, name: String(c?.name ?? '').trim(), questions: (Array.isArray(c?.questions) ? c.questions : []).slice(0, 20).map((q) => ({ id: `n${qSeq++}`, text: String(q?.text ?? '').trim() })) }));
    if (strict) { if (!competencies.length) bad('Add at least one section.'); for (const c of competencies) { if (!c.name) bad('Every section needs a name.'); if (!c.questions.length) bad(`"${c.name}" needs at least one question.`); if (c.questions.some((q) => !q.text)) bad(`Every question in "${c.name}" needs text.`); } }
    return { name, competencies };
  };
  const newForm = (x) => { const f = { id: `F-${formSeq++}`, status: 'Draft', version: 1, updatedAt: D.nowIso(), ...x }; f.family ??= f.id; D.forms.push(f); return f; };
  app.get('/api/admin/forms', ...hr, h((_req, res) => res.json({ forms: D.forms.map((f) => ({ id: f.id, name: f.name, version: f.version, status: f.status, questions: P.questionIds(f).length, updatedAt: f.updatedAt, usedBy: new Set(P.participants.filter((p) => p.formId === f.id && p.status !== 'Removed').map((p) => p.cycleId)).size })).reverse() })));
  app.get('/api/admin/forms/:id', ...hr, h((req, res) => res.json({ ...formById(req.params.id), comments: D.COMMENTS })));
  app.post('/api/admin/forms', ...hr, h((req, res) => { const publish = req.body?.publish === true; const f = newForm({ ...cleanForm(req.body, publish), status: publish ? 'Published' : 'Draft' }); D.logChange(req.user.id, publish ? 'Form Published' : 'Form Created', 'Forms', f.name, 'Version 1'); res.status(201).json(f); }));
  app.post('/api/admin/forms/:id/copy', ...hr, h((req, res) => { const s = formById(req.params.id); const f = newForm(cleanForm({ ...s, name: `${s.name} (Copy)` })); D.logChange(req.user.id, 'Form Copied', 'Forms', f.name); res.status(201).json(f); }));
  const saveForm = (req, strict) => {
    const f = formById(req.params.id); const body = cleanForm(req.body, strict);
    if (f.status === 'Draft') return Object.assign(f, body, { updatedAt: D.nowIso() });
    if (f.status === 'Replaced') deny('This is an old version. Edit the latest version instead.', 'STATE', 409);
    if (D.forms.some((x) => x.family === f.family && x.status === 'Draft')) deny('A draft of the next version already exists.', 'STATE', 409);
    return newForm({ ...body, family: f.family, version: Math.max(...D.forms.filter((x) => x.family === f.family).map((x) => x.version)) + 1 });
  };
  app.put('/api/admin/forms/:id', ...hr, h((req, res) => { const f = saveForm(req, false); D.logChange(req.user.id, 'Form Draft Saved', 'Forms', f.name, `Version ${f.version}`); res.json(f); }));
  app.post('/api/admin/forms/:id/publish', ...hr, h((req, res) => {
    const f = saveForm(req, true); D.forms.forEach((x) => { if (x.family === f.family && x.status === 'Published') x.status = 'Replaced'; }); f.status = 'Published';
    D.logChange(req.user.id, 'Form Published', 'Forms', f.name, `Version ${f.version}`); res.json(f);
  }));

  // ═══ ADMIN – data and logs (System Admin) ══════════════════════════════════
  const sys = need('system');
  app.get('/api/admin/system', ...sys, h((_req, res) => res.json({ sync: D.sync, sent: P.deliveries.filter((d) => d.status === 'Sent').length, failed: P.deliveries.filter((d) => d.status === 'Failed').map((d) => ({ id: d.id, employee: nameOf(d.employeeId), at: d.at, attempts: d.attempts })), emails: D.outbox.length, latestEmails: D.outbox.slice(0, 5) })));
  app.post('/api/admin/system/sync', ...sys, h((req, res) => { if (!P.syncData(req.user.id, 'Manual sync (simulated)')) deny('The sync failed. Please try again.', 'SYNC', 502); res.json({ sync: D.sync }); }));
  app.post('/api/admin/system/retry', ...sys, h((req, res) => res.json(P.retryDeliveries(req.user.id))));
  app.get('/api/admin/change-logs', ...sys, h((req, res) => {
    const q = String(req.query.q ?? '').toLowerCase().trim(); const area = String(req.query.area ?? '');
    const page = Math.max(1, Number(req.query.page) || 1); const size = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const rows = D.changeLogs.filter((l) => (!area || l.area === area) && (!q || [l.actorName, l.actor, l.action, l.subject, l.detail].some((v) => String(v).toLowerCase().includes(q))));
    if (req.query.dir === 'asc') rows.reverse();
    res.json({ total: rows.length, rows: rows.slice((page - 1) * size, page * size), areas: [...new Set(D.changeLogs.map((l) => l.area))].sort() });
  }));

  app.use('/api', (_req, res) => fail(res, 404, 'Not found'));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof P.ProcessError) return fail(res, err.status, err.message, err.code);
    if (err.type === 'entity.parse.failed') return fail(res, 400, 'Invalid request.');
    console.error(err); fail(res, 500, 'Unexpected server error');
  });
  return app;
}
