// The whole process, step by step, with a controllable clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, ID, rec, answers, setToday, P, D } from './helpers.js';
let s; const t = {};
const form = D.forms[0];
test.before(async () => { s = await start(); for (const [k, id] of Object.entries(ID)) t[k] = await s.login(id); });
test.after(() => s.server.close());
const post = (who, path, body) => s.call(t[who], 'POST', path, body);
const get = (who, path) => s.call(t[who], 'GET', path);
const evs = (p) => P.evalsFor(p.id);

test('a manager can add peers after evaluations are sent, but not remove them', async () => {
  const p = rec(ID.marco); const before = [...p.peerIds]; const put = (who, peerIds) => s.login(who).then((tk) => s.call(tk, 'PUT', `/api/team/${p.id}/raters`, { peerIds }));
  assert.equal((await get('tomas', `/api/team/${p.id}/raters`)).json.locked.length, before.length);
  assert.equal((await put(ID.tomas, before.slice(1))).status, 409);
  assert.equal((await put(ID.tomas, [...before, 'SS-1006'])).status, 200);
  assert.ok(evs(p).some((e) => e.group === 'peer' && e.raterId === 'SS-1006' && e.status === 'Open'));
  assert.equal((await put(ID.carla, before)).status, 403);
});
test('calculation matches the PEA 360 Rules sheet', () => {
  const w = P.DEFAULT_WEIGHTS; const g = (n, k) => Array.from({ length: k }, () => answers(form, n));
  const mix = (arr) => arr.map((n) => answers(form, n));
  // Self, manager and peers, weighted 12.5/62.5/25.
  const r = P.calculate(form, w, { self: mix([5]), manager: mix([4]), peer: mix([4, 4, 3, 4]) });
  assert.deepEqual(r.groups.map((x) => x.weightUsed), [12.5, 62.5, 25]);
  assert.equal(r.overall, 4.06); // 5×.125 + 4×.625 + 3.75×.25
  assert.equal(P.calculate(form, w, { self: g(5, 1), peer: g(4, 3) }), null); // no manager, no result
  const dev = P.calculate(form, { self: 20, manager: 80, peer: 0 }, { self: g(5, 1), manager: g(3, 1), peer: g(1, 3) });
  assert.equal(dev.overall, 3.4); assert.equal(dev.groups[2].average, 1); // shown, but does not change the rating
});
test('2.2 drafts are saved, every rating is required, and bad values are refused', async () => {
  const e = evs(rec(ID.ana)).find((x) => x.group === 'self');
  await s.call(t.ana, 'PUT', `/api/tasks/${e.id}/draft`, { answers: { c1q1: 5, c1q2: 9, hacked: 1, strengths: 'Testing' } });
  assert.deepEqual((await get('ana', `/api/tasks/${e.id}`)).json.answers, { c1q1: 5, strengths: 'Testing' });
  assert.equal((await post('ana', `/api/tasks/${e.id}/submit`, { answers: { c1q1: 5 } })).json.code, 'INCOMPLETE');
  assert.equal((await post('ana', `/api/tasks/${e.id}/submit`, { answers: answers(form) })).status, 200);
  assert.equal((await post('ana', `/api/tasks/${e.id}/submit`, { answers: answers(form) })).status, 409);
});
test('3.1 the result is calculated as soon as every rater has submitted', async () => {
  const p = rec(ID.ana); assert.equal(p.status, 'Evaluating');
  for (const e of evs(p).filter((x) => x.status === 'Open')) assert.equal((await s.call(await s.login(e.raterId), 'POST', `/api/tasks/${e.id}/submit`, { answers: answers(form) })).status, 200);
  assert.equal(p.status, 'Manager Review'); assert.ok(p.result.overall > 0);
});
test('1.3 manager can change peers, then confirm; evaluations go out at once in a running cycle', async () => {
  const p = rec(ID.kim); const put = (ids) => s.call(t.gina, 'PUT', `/api/team/${p.id}/raters`, { peerIds: ids });
  assert.equal((await put([ID.kim])).status, 422); assert.equal((await put([ID.gina])).status, 422);
  assert.equal((await put([ID.ana, ID.ben, ID.jon, ID.leo, ID.iris, ID.hugo])).status, 422);
  assert.equal((await put([ID.ana, ID.ben, ID.jon])).status, 200);
  assert.equal((await post('gina', '/api/team/confirm', { ids: [p.id] })).status, 200);
  assert.equal(p.status, 'Evaluating'); assert.equal(evs(p).length, 5);
  assert.equal((await put([ID.ana])).status, 409); // locked after confirming
});
test('1.3 a manager must confirm a person before evaluating them, and can reject who is not on the team', async () => {
  const luis = 'SS-1021'; const p = rec(luis); const forLuis = async (who) => (await s.call(await s.login(who), 'GET', '/api/tasks')).json.evaluations.filter((e) => e.employee.id === luis);
  assert.equal((await forLuis(ID.marco)).length, 0); // not confirmed yet, so nothing to evaluate
  assert.equal((await post('carla', `/api/team/${p.id}/reject`, { remarks: 'not mine' })).status, 403);
  assert.equal((await post('marco', `/api/team/${p.id}/reject`, {})).json.code, 'REMARKS');
  assert.equal((await post('marco', `/api/team/${p.id}/reject`, { remarks: 'Works for Gina' })).status, 200);
  // Rejected: nobody can confirm or evaluate them, not even by HR's bulk confirm. HR Admin gets a task.
  assert.equal((await post('marco', '/api/team/confirm', { ids: [p.id] })).status, 409);
  await post('elena', '/api/admin/cycles/C-2/confirm', { ids: [p.id] }); assert.equal(p.confirmed, false); assert.equal(evs(p).length, 0);
  assert.ok((await get('elena', '/api/tasks')).json.actions.some((x) => x.key === 'rejected'));
  assert.equal((await get('elena', `/api/admin/employees/${p.id}`)).json.rejected.reason, 'Works for Gina');
  // HR can ask again, and the manager can reject again.
  await post('elena', `/api/admin/employees/${p.id}/undo-reject`); assert.equal((await get('marco', '/api/team?cycle=C-2')).json.toConfirm.length, 1);
  await post('marco', `/api/team/${p.id}/reject`, { remarks: 'Works for Gina' });
  // HR moves the person to Gina, who has to confirm before evaluating.
  assert.equal((await s.call(t.elena, 'PUT', `/api/admin/employees/${p.id}/manager`, { managerId: ID.gina })).status, 200);
  assert.equal(p.rejected, null); assert.equal((await forLuis(ID.gina)).length, 0); assert.equal((await get('marco', `/api/team/${p.id}`)).status, 403);
  assert.equal((await post('gina', '/api/team/confirm', { ids: [p.id] })).status, 200);
  assert.deepEqual((await forLuis(ID.gina)).map((e) => e.group), ['manager']); assert.ok(!evs(p).some((e) => e.raterId === ID.marco && e.group === 'manager'));
  assert.equal((await post('gina', `/api/team/${p.id}/reject`, { remarks: 'too late' })).status, 409);
});
test('3.2 submit for approval needs a summary; the self-evaluation can be returned once', async () => {
  const p = rec(ID.ben);
  assert.equal((await post('marco', `/api/team/${p.id}/submit`, { summary: '' })).status, 422);
  assert.equal((await post('marco', `/api/team/${p.id}/return-self`, {})).json.code, 'REMARKS');
  assert.equal((await post('marco', `/api/team/${p.id}/return-self`, { remarks: 'Add examples' })).status, 200);
  assert.equal(p.status, 'Evaluating');
  const e = evs(p).find((x) => x.group === 'self'); assert.equal((await get('ben', '/api/tasks')).json.evaluations.find((x) => x.id === e.id).returned, true);
  await post('ben', `/api/tasks/${e.id}/submit`, { answers: answers(form, 3) });
  assert.equal(p.status, 'Manager Review');
  assert.equal((await post('marco', `/api/team/${p.id}/return-self`, { remarks: 'Again' })).status, 409);
  assert.equal((await post('marco', `/api/team/${p.id}/submit`, { summary: 'Solid year.' })).status, 200);
  assert.equal(p.status, 'For Approval');
});
test('3.3 change, restore, return and approve', async () => {
  const p = rec(ID.ben); const a = (path, body) => post('tomas', `/api/approvals/${p.id}/${path}`, body); const original = p.result.overall;
  assert.equal((await a('change-rating', { rating: 4.5 })).json.code, 'REMARKS'); assert.equal((await a('change-rating', { rating: 6, remarks: 'too high' })).status, 422);
  assert.equal((await a('restore-rating', { remarks: 'nothing yet' })).status, 409);
  assert.equal((await a('change-rating', { rating: 4.5, remarks: 'Calibration' })).status, 200);
  assert.equal(P.finalRating(p), 4.5); assert.equal(p.result.overall, original);
  assert.equal((await a('restore-rating', { remarks: 'Undo' })).status, 200); assert.equal(P.finalRating(p), original);
  assert.equal((await a('return', { remarks: 'Explain the summary' })).status, 200); assert.equal(p.status, 'Manager Review');
  await post('marco', `/api/team/${p.id}/submit`, { summary: 'Explained in detail.' });
  const r = await post('tomas', '/api/approvals/approve', { ids: [p.id, rec(ID.gina).id] }); assert.equal(r.json.approved, 2);
  assert.equal(P.deliveryOf(p.id).status, 'Sent'); assert.equal(P.deliveryOf(p.id).rating, original);
  assert.equal((await post('tomas', '/api/approvals/approve', { ids: [p.id] })).status, 409);
});
test('4.1 a failed send is retried; reopening sends a correction', async () => {
  const p = rec(ID.jon); D.salesforce.fail = true;
  await post('tomas', '/api/approvals/approve', { ids: [p.id] });
  assert.equal(P.deliveryOf(p.id).status, 'Failed'); assert.ok((await get('ines', '/api/tasks')).json.actions.some((x) => x.key === 'send'));
  D.salesforce.fail = false; await get('ines', '/api/tasks'); assert.equal(P.deliveryOf(p.id).status, 'Sent');
  assert.equal((await post('tomas', `/api/approvals/${p.id}/reopen`, { remarks: 'Wrong rating' })).status, 200);
  await post('tomas', `/api/approvals/${p.id}/change-rating`, { rating: 3.5, remarks: 'Corrected' }); await post('tomas', '/api/approvals/approve', { ids: [p.id] });
  const d = P.deliveryOf(p.id); assert.equal(d.rating, 3.5); assert.equal(d.correction, true);
});
test('4.2 and 4.3 share with goals, then acknowledge', async () => {
  const p = rec(ID.ben);
  assert.equal((await post('marco', `/api/team/${p.id}/share`, { goals: [' '] })).status, 422);
  assert.equal((await post('marco', `/api/team/${p.id}/share`, { goals: ['Lead a release'] })).status, 200);
  assert.equal((await post('marco', `/api/results/${p.id}/acknowledge`, {})).status, 403);
  assert.equal((await post('ben', `/api/results/${p.id}/acknowledge`, { comment: 'Thanks' })).status, 200);
  assert.equal(p.status, 'Acknowledged'); assert.equal((await post('ben', `/api/results/${p.id}/acknowledge`, {})).status, 409);
});
test('1.1 a failed sync notifies System Admin once and can be run again', async () => {
  D.salesforce.fail = true; const n = () => D.outbox.filter((m) => m.to === ID.ines && m.subject.includes('sync failed')).length;
  for (let i = 0; i < 2; i++) assert.equal((await post('ines', '/api/admin/system/sync')).status, 502);
  assert.equal(n(), 1); assert.ok((await get('ines', '/api/tasks')).json.actions.some((x) => x.key === 'sync'));
  D.salesforce.fail = false; assert.equal((await post('ines', '/api/admin/system/sync')).status, 200);
  assert.ok(!(await get('ines', '/api/tasks')).json.actions.some((x) => x.key === 'sync'));
});
test('4.4 a cycle cannot close early, and a closed cycle is read-only', async () => {
  assert.equal((await post('elena', '/api/admin/cycles/C-2/close')).status, 409);
  const old = rec(ID.ben, 'C-1');
  assert.equal((await post('tomas', `/api/approvals/${old.id}/reopen`, { remarks: 'Too late' })).status, 409);
});
test('SF.2 editing a published form makes a new version; old cycles keep theirs', async () => {
  const q = { name: 'Short form', competencies: [{ name: 'Teamwork', questions: [{ text: 'Works well with others' }] }] };
  const f = (await post('elena', '/api/admin/forms', q)).json; assert.equal(f.status, 'Draft');
  assert.equal((await post('elena', `/api/admin/forms/${f.id}/publish`, { ...q, competencies: [{ name: '', questions: [] }] })).status, 422);
  assert.equal((await post('elena', `/api/admin/forms/${f.id}/publish`, q)).json.status, 'Published');
  const v2 = (await s.call(t.elena, 'PUT', `/api/admin/forms/${f.id}`, { ...q, name: 'Short form B' })).json; assert.equal(v2.version, 2); assert.equal(v2.status, 'Draft');
  assert.equal((await s.call(t.elena, 'PUT', `/api/admin/forms/${f.id}`, q)).status, 409);
  await post('elena', `/api/admin/forms/${v2.id}/publish`, { ...q, name: 'Short form B' });
  assert.equal(D.forms.find((x) => x.id === f.id).status, 'Replaced'); assert.equal(D.forms.find((x) => x.id === f.id).name, 'Short form');
});
test('SF.6 HR can change manager and peers, and remove or add an employee', async () => {
  const p = rec(ID.iris); const done = evs(p).filter((e) => e.status === 'Submitted').length;
  assert.equal((await s.call(t.elena, 'PUT', `/api/admin/employees/${p.id}/manager`, { managerId: ID.hugo })).status, 200);
  assert.equal(evs(p).filter((e) => e.group === 'manager').length, 1); assert.equal(evs(p).find((e) => e.group === 'manager').raterId, ID.hugo);
  assert.equal(evs(p).filter((e) => e.status === 'Submitted').length, done); // submitted feedback is kept
  assert.equal((await get('carla', `/api/team/${p.id}`)).status, 403); assert.equal((await get('hugo', `/api/team/${p.id}`)).status, 200);
  assert.equal((await s.call(t.elena, 'DELETE', `/api/admin/employees/${p.id}?dropTasks=1`)).status, 200);
  assert.ok(!(await get('iris', '/api/tasks')).json.evaluations.some((e) => ['peer', 'self'].includes(e.group)));
  assert.equal((await post('elena', '/api/admin/cycles/C-2/employees', { employeeId: ID.iris })).status, 201);
  assert.equal(rec(ID.iris).status, 'Preparing'); assert.equal((await post('elena', '/api/admin/cycles/C-2/employees', { employeeId: ID.iris })).status, 409);
});
test('questionnaires: each team gets its own form, for every rater, until evaluations are sent', async () => {
  const today = D.today(); const nina = 'SS-1015', omar = 'SS-1016', quinn = 'SS-1018', rita = 'SS-1019';
  const body = { name: 'Field review', fy: 2031, towers: ['Field Services'], startDate: D.addDays(today, 7), dueDate: D.addDays(today, 21), formId: 'F-1' };
  const make = (assignments) => post('elena', '/api/admin/cycles', { ...body, assignments });
  // Refused: unknown team, unpublished form, the same team twice.
  const draft = (await post('elena', '/api/admin/forms', { name: 'Unfinished', competencies: [] })).json.id;
  for (const bad of [[{ type: 'project', value: 'Nobody', formId: 'F-2' }], [{ type: 'other', value: 'x', formId: 'F-2' }], [{ type: 'tower', value: 'Field Services', formId: draft }], [1, 2].map(() => ({ type: 'tower', value: 'Field Services', formId: 'F-2' }))]) assert.equal((await make(bad)).status, 422);
  assert.equal((await post('marco', '/api/admin/cycle-preview', body)).status, 403);
  // Manager beats project team, project team beats tower.
  const both = [{ type: 'tower', value: 'Field Services', formId: 'F-2' }, { type: 'project', value: 'Equipment Repair', formId: 'F-1' }];
  const first = (a) => post('elena', '/api/admin/cycle-preview', { ...body, assignments: a }).then((r) => r.json);
  assert.deepEqual((await first(both)).assignments, [['Nina Torres', 'Omar Diaz', 'Paula Chen'], ['Quinn Ramos', 'Rita Gomez']]);
  assert.deepEqual((await first([...both, { type: 'manager', value: nina, formId: 'F-2' }])).assignments, [['Nina Torres'], [], ['Omar Diaz', 'Paula Chen', 'Quinn Ramos', 'Rita Gomez']]);
  const r = (await make(both)).json; assert.equal(r.included, 5);
  // My Team and Approvals open on the cycle with work for that person, not simply the newest one.
  const opens = async (who, path) => (await s.call(await s.login(who), 'GET', path)).json.cycle.id;
  assert.equal(await opens(ID.gina, '/api/team'), 'C-2'); // nobody in the new cycle
  assert.equal(await opens(nina, '/api/team'), r.id); // raters to confirm there
  assert.equal(await opens(ID.tomas, '/api/approvals'), 'C-2');
  assert.equal(await opens(nina, '/api/team?cycle=C-1'), 'C-1'); // a chosen cycle always wins
  const todo = (await s.call(await s.login(nina), 'GET', '/api/tasks')).json.actions.find((x) => x.key === 'confirm');
  assert.equal(todo.to, `/team?cycle=${r.id}`); assert.equal(todo.cycle, 'Field review');
  assert.deepEqual([nina, omar, quinn, rita].map((x) => rec(x, r.id).formId), ['F-2', 'F-2', 'F-1', 'F-1']);
  const change = (id, formId) => s.call(t.elena, 'PUT', `/api/admin/employees/${rec(id, r.id).id}/form`, { formId });
  assert.equal((await change(rita, draft)).status, 422); assert.equal((await change(rita, 'F-2')).status, 200); assert.equal(rec(rita, r.id).formId, 'F-2');
  // A new manager brings that manager's questionnaire, but never replaces one HR chose by hand.
  const c = P.cycleById(r.id); c.assignments.push({ type: 'manager', value: ID.sam, formId: 'F-1' });
  for (const x of [omar, rita]) await s.call(t.elena, 'PUT', `/api/admin/employees/${rec(x, r.id).id}/manager`, { managerId: ID.sam });
  assert.equal(rec(omar, r.id).formId, 'F-1'); assert.equal(rec(rita, r.id).formId, 'F-2');
  // Once sent, everyone who rates Quinn has the same form and it is locked.
  await post('elena', `/api/admin/cycles/${r.id}/confirm`, {}); await post('elena', `/api/admin/cycles/${r.id}/start`);
  assert.equal((await change(quinn, 'F-2')).status, 409);
  const view = async (ev) => (await s.call(await s.login(ev.raterId), 'GET', `/api/tasks/${ev.id}`)).json.form.id;
  for (const ev of evs(rec(quinn, r.id))) assert.equal(await view(ev), 'F-1');
  const p = rec(rita, r.id); const f2 = D.forms.find((f) => f.id === 'F-2');
  for (const ev of evs(p)) {
    assert.equal(await view(ev), 'F-2'); const token = await s.login(ev.raterId);
    assert.equal((await s.call(token, 'POST', `/api/tasks/${ev.id}/submit`, { answers: answers(form) })).json.code, 'INCOMPLETE'); // the standard form's answers do not fit
    assert.equal((await s.call(token, 'POST', `/api/tasks/${ev.id}/submit`, { answers: answers(f2) })).status, 200);
  }
  assert.equal(p.status, 'Manager Review'); assert.equal(p.result.overall, 4); assert.deepEqual(p.result.competencies.map((x) => x.name), f2.competencies.map((x) => x.name));
  // Publishing a new version does not touch a running cycle.
  await post('elena', '/api/admin/forms/F-2/publish', { name: 'Field v2', competencies: [{ name: 'A', questions: [{ text: 'B' }] }] });
  assert.equal(p.formId, 'F-2');
});
test('1.2, 2.1 and 2.3: a new cycle starts, reminds and closes by date', async () => {
  // Everyone is still in the FY cycle, so a second one is refused.
  const today = D.today(); const body = { name: 'Next review', towers: ['Digital Engineering', 'Customer Operations', 'Shared Services'], fy: 2030, startDate: D.addDays(today, 7), dueDate: D.addDays(today, 21), formId: 'F-1' };
  assert.equal((await post('dana', '/api/admin/cycles', body)).status, 422);
  for (const p of P.inCycle('C-2')) p.status = 'Acknowledged';
  rec(ID.leo).status = 'Shared'; assert.equal((await post('dana', '/api/admin/cycles/C-2/close')).status, 409); // shared is not enough
  rec(ID.leo).status = 'Acknowledged';
  assert.equal((await post('dana', '/api/admin/cycles/C-2/close')).status, 200);
  assert.equal((await post('dana', '/api/admin/cycles', { ...body, weights: { self: 10, manager: 50, peer: 20 } })).status, 422);
  assert.equal((await post('dana', '/api/admin/cycles', { ...body, dueDate: body.startDate })).status, 422);
  const r = (await post('dana', '/api/admin/cycles', body)).json; assert.equal(r.included, 15);
  const c = P.cycleById(r.id); const ana = rec(ID.ana, r.id); const jon = rec(ID.jon, r.id);
  await post('marco', '/api/team/confirm', { ids: P.inCycle(r.id).filter((p) => p.managerId === ID.marco).map((p) => p.id) });
  assert.equal(ana.status, 'Preparing'); // nothing is sent before the start date
  setToday(c.startDate); await get('ana', '/api/tasks');
  assert.equal(c.status, 'Active'); assert.equal(ana.status, 'Evaluating'); assert.equal(jon.status, 'Preparing');
  // HR confirms for managers who did not.
  await post('dana', `/api/admin/cycles/${r.id}/confirm`, {}); assert.equal(jon.status, 'Evaluating');
  // Reminders at 7, 3 and 1 days, once each.
  const reminders = () => D.outbox.filter((m) => m.subject.startsWith('Reminder') && m.to === ID.ana).length;
  for (const [left, n] of [[8, 0], [7, 1], [6, 1], [3, 2], [1, 3], [0, 3]]) { setToday(D.addDays(c.dueDate, -left)); await get('ana', '/api/tasks'); assert.equal(reminders(), n, `${left} days left`); }
  // Marco evaluates Ana but nobody evaluates Jon. The forms can still be sent on the due date.
  const m = evs(ana).find((e) => e.group === 'manager'); const mt = await s.login(ID.marco); assert.equal((await s.call(mt, 'POST', `/api/tasks/${m.id}/submit`, { answers: answers(form, 5) })).status, 200);
  assert.equal(ana.status, 'Evaluating');
  setToday(D.addDays(c.dueDate, 1)); await get('ana', '/api/tasks');
  assert.equal(ana.status, 'Manager Review'); assert.equal(ana.result.overall, 5); // manager only
  assert.equal(jon.status, 'Evaluating'); assert.equal(jon.escalated, true); assert.ok((await get('tomas', '/api/tasks')).json.actions.some((x) => x.key === 'overdue'));
  assert.equal(P.evaluations.filter((e) => e.cycleId === r.id && e.status === 'Open').every((e) => e.group === 'manager'), true);
  const jm = evs(jon).find((e) => e.group === 'manager'); assert.equal((await s.call(await s.login(ID.gina), 'POST', `/api/tasks/${jm.id}/submit`, { answers: answers(form, 3) })).status, 200);
  assert.equal(jon.status, 'Manager Review');
  // A returned self-evaluation that is not corrected in 5 working days falls back to the first one.
  const kim = rec(ID.kim, r.id); assert.equal(kim.escalated, true);
});
test('a returned self-evaluation falls back to the first submission after 5 working days', async () => {
  const c = P.cycles.at(-1); const p = rec(ID.dana, c.id); const base = D.today();
  const e = evs(p).find((x) => x.group === 'manager'); P.submitEvaluation(e, answers(form, 4)); assert.equal(p.status, 'Manager Review');
  const self = P.evaluations.find((x) => x.participantId === p.id && x.group === 'self'); Object.assign(self, { status: 'Submitted', answers: answers(form, 2), submittedAt: D.nowIso() });
  P.returnSelf(ID.carla, p, 'More detail please'); assert.equal(self.status, 'Open');
  setToday(p.selfReturnDue); P.tick(); assert.equal(p.status, 'Evaluating');
  setToday(D.addDays(p.selfReturnDue, 1)); P.tick(); assert.equal(self.status, 'Submitted'); assert.equal(self.answers.c1q1, 2); assert.equal(p.status, 'Manager Review');
  assert.ok(D.daysBetween(base, D.today()) >= 7);
});
