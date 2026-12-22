// Who can open what: pages, records, anonymity and HR levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, ID, rec, P, D } from './helpers.js';
let s; const t = {};
test.before(async () => { s = await start(); for (const [k, id] of Object.entries(ID)) t[k] = await s.login(id); });
test.after(() => s.server.close());
const get = (who, path) => s.call(t[who], 'GET', path);

test('requests without a session are rejected', async () => {
  for (const p of ['/api/tasks', '/api/results', '/api/team', '/api/admin/cycles']) assert.equal((await s.call(null, 'GET', p)).status, 401, p);
  assert.equal((await s.call('made-up', 'GET', '/api/tasks')).status, 401);
});
test('pages follow the assigned roles, all in one session', async () => {
  const all = { '/api/team': 'team', '/api/approvals': 'approvals', '/api/admin/cycles': 'hr', '/api/admin/forms': 'hr', '/api/admin/system': 'system', '/api/admin/change-logs': 'system' };
  const expected = { ana: [], marco: ['team'], tomas: ['team', 'approvals'], dana: ['hr'], carla: ['team'], sam: ['team', 'approvals'], elena: ['hr'], ines: ['system'] };
  for (const [who, caps] of Object.entries(expected)) for (const [p, cap] of Object.entries(all)) assert.equal((await get(who, p)).status, caps.includes(cap) ? 200 : 403, `${who} ${p}`);
});
test('only the rater can open, save or submit an evaluation', async () => {
  const e = P.evaluations.find((x) => x.raterId === ID.ana && x.status === 'Open');
  assert.equal((await get('ana', `/api/tasks/${e.id}`)).status, 200);
  for (const who of ['marco', 'sam', 'ben']) {
    assert.equal((await get(who, `/api/tasks/${e.id}`)).status, 403);
    assert.equal((await s.call(t[who], 'PUT', `/api/tasks/${e.id}/draft`, { answers: {} })).status, 403);
    assert.equal((await s.call(t[who], 'POST', `/api/tasks/${e.id}/submit`, { answers: {} })).status, 403);
  }
});
test('managers can only open and act on their own direct reports', async () => {
  const ben = rec(ID.ben).id;
  assert.equal((await get('marco', `/api/team/${ben}`)).status, 200);
  for (const who of ['carla', 'tomas', 'sam']) {
    assert.equal((await get(who, `/api/team/${ben}`)).status, 403, who);
    assert.equal((await s.call(t[who], 'POST', `/api/team/${ben}/submit`, { summary: 'not mine' })).status, 403);
  }
  assert.equal((await s.call(t.marco, 'POST', '/api/team/confirm', { ids: [rec(ID.kim).id] })).status, 403);
});
test('the organization list shows status but no ratings', async () => {
  const { json } = await get('tomas', '/api/team');
  assert.ok(json.organization.length > 0); assert.ok(json.organization.every((r) => r.rating === null));
});
test('approvers only act on employees assigned to them', async () => {
  const carla = rec(ID.carla).id; // approver is Sam, not Tomas (who is her manager)
  assert.equal((await get('tomas', `/api/approvals/${carla}`)).status, 403);
  assert.equal((await s.call(t.tomas, 'POST', '/api/approvals/approve', { ids: [carla] })).status, 403);
  // One bad ID refuses the whole request.
  assert.equal((await s.call(t.tomas, 'POST', '/api/approvals/approve', { ids: [rec(ID.gina).id, carla] })).status, 403);
  assert.equal(rec(ID.gina).status, 'For Approval');
  assert.equal((await get('sam', `/api/approvals/${carla}`)).status, 200);
});
test('employees see their result only after it is shared', async () => {
  assert.equal((await get('gina', `/api/results/${rec(ID.gina).id}`)).status, 403);
  assert.equal((await get('elena', `/api/results/${rec(ID.elena).id}`)).status, 403); // approved, not shared
  const r = await get('leo', `/api/results/${rec(ID.leo).id}`);
  assert.equal(r.status, 200); assert.equal(r.json.history, undefined);
  assert.equal((await get('ana', `/api/results/${rec(ID.leo).id}`)).status, 403);
  const list = await get('gina', '/api/results'); assert.ok(!list.text.includes(rec(ID.gina).result.overall.toFixed(2)) || list.json.results.every((x) => x.id !== rec(ID.gina).id));
});
test('peer raters are never identified in a result', async () => {
  // Hugo is reviewed by peers Iris and Dana and by his direct report Leo; Dana by peers Hugo, Iris and Elena.
  const dana = rec(ID.dana);
  for (const [who, path] of [['carla', `/api/team/${dana.id}`], ['tomas', `/api/approvals/${dana.id}`]]) {
    const { text, json } = await get(who, path);
    for (const n of ['Hugo Navarro', 'Iris Bautista', 'Elena Park', ID.hugo, ID.iris, ID.elena]) assert.ok(!text.includes(n), `${path} shows ${n}`);
    assert.equal(json.result.groups.find((g) => g.key === 'peer').enough, true);
  }
  const shared = await get('leo', `/api/results/${rec(ID.leo).id}`); assert.ok(!shared.text.includes('Iris Bautista'));
});
test('a group with fewer than 3 responses is hidden completely', async () => {
  const p = rec(ID.gina); const { json } = await get('marco', `/api/team/${p.id}`); // 2 peers
  for (const k of ['peer']) {
    const g = json.result.groups.find((x) => x.key === k);
    assert.equal(g.responses, 2); assert.equal(g.average, null); assert.equal(g.weightUsed, 0);
    assert.ok(json.result.comments.every((c) => c.key !== k)); assert.ok(json.result.competencies.every((c) => c.scores[k] === undefined));
  }
});
test('HR levels limit results and forms', async () => {
  const emp = (who, id) => get(who, `/api/admin/employees/${rec(id).id}`);
  assert.equal((await emp('dana', ID.ben)).status, 200); // Level 1: non-HR employee and manager
  assert.equal((await emp('dana', ID.elena)).json.code, 'HR_LEVEL'); // Elena is Level 3
  D.byId(ID.dana).hrLevel = 2; assert.equal((await emp('dana', ID.elena)).json.code, 'HR_LEVEL'); D.byId(ID.dana).hrLevel = 1;
  for (const id of [ID.dana, ID.tomas]) assert.equal((await emp('elena', id)).status, 200); // Level 3
  assert.equal((await emp('elena', ID.elena)).json.code, 'HR_LEVEL'); // never your own
  const rows = (await get('dana', '/api/admin/cycles/C-2')).json.rows;
  assert.ok(rows.filter((r) => r.restricted).every((r) => r.rating === null)); assert.equal(rows.find((r) => r.employee.id === ID.dana).restricted, true);
});
test('only HR Level 3 can open an anonymous form, and each view is logged', async () => {
  const ev = P.evaluations.find((e) => e.participantId === rec(ID.gina).id && e.group === 'peer' && e.status === 'Submitted');
  for (const level of [1, 2]) {
    D.byId(ID.dana).hrLevel = level;
    assert.equal((await get('dana', `/api/admin/evaluations/${ev.id}`)).status, 403);
    assert.ok(!(await get('dana', `/api/admin/employees/${rec(ID.gina).id}`)).json.forms.some((f) => f.anonymous));
  }
  D.byId(ID.dana).hrLevel = 1;
  const before = D.changeLogs.filter((l) => l.action === 'Anonymous Form Opened').length;
  assert.equal((await get('elena', `/api/admin/evaluations/${ev.id}`)).status, 200);
  assert.equal(D.changeLogs.filter((l) => l.action === 'Anonymous Form Opened').length, before + 1);
});
test('exports follow the HR level and contain real files', async () => {
  const p = rec(ID.ben).id;
  assert.equal((await get('dana', `/api/admin/employees/${p}/export?format=pdf`)).buf.subarray(0, 4).toString(), '%PDF');
  assert.equal((await get('dana', `/api/admin/employees/${p}/export?format=xlsx`)).buf.subarray(0, 2).toString(), 'PK');
  assert.equal((await get('dana', '/api/admin/cycles/C-2/export?format=pdf')).buf.subarray(0, 4).toString(), '%PDF');
  assert.equal((await get('dana', '/api/admin/cycles/C-2/export')).buf.subarray(0, 2).toString(), 'PK');
  assert.equal((await get('dana', `/api/admin/employees/${rec(ID.elena).id}/export`)).status, 403);
});
test('the six sign-in users have exactly the role on their card', async () => {
  const { main } = (await s.call(null, 'GET', '/api/auth/demo-users')).json;
  const cap = { 'HR Admin': 'hr', Manager: 'team', Employee: null, 'Tower Head': 'approvals', Peer: null, 'System Admin': 'system' };
  assert.deepEqual(main.map((u) => u.role), Object.keys(cap));
  for (const u of main) {
    const pages = (await s.call(null, 'POST', '/api/auth/demo-login', { userId: u.id })).json.pages.filter((p) => !(u.role === 'Tower Head' && p === 'team')); // the Tower Head is also the managers' manager
    assert.deepEqual(pages, cap[u.role] ? [cap[u.role]] : [], u.role);
  }
  const ben = await s.login(main.find((u) => u.role === 'Peer').id);
  assert.ok((await s.call(ben, 'GET', '/api/tasks')).json.evaluations.some((e) => e.group === 'peer'));
});
test('employees never evaluate their manager', async () => {
  assert.ok(P.evaluations.every((e) => ['self', 'manager', 'peer'].includes(e.group)));
  // Ben reports to Marco: he has no evaluation of him, and cannot be picked as Marco's peer.
  assert.ok(!P.evaluations.some((e) => e.raterId === ID.ben && e.employeeId === ID.marco));
  const marco = rec(ID.marco).id;
  const { json } = await get('elena', `/api/admin/employees/${marco}/raters`);
  for (const id of [ID.ben, ID.ana, ID.jon]) assert.ok(!json.choices.some((c) => c.id === id), id);
  assert.equal((await s.call(t.elena, 'PUT', `/api/admin/employees/${marco}/raters`, { peerIds: [ID.ben] })).status, 422);
});
test('HR downloads self and manager evaluations as PDF, never peer forms', async () => {
  const find = (group) => P.evaluations.find((e) => e.group === group && e.status === 'Submitted' && e.employeeId === ID.gina);
  const pdf = async (who, id) => s.call(await s.login(who), 'GET', `/api/admin/evaluations/${id}/pdf`);
  for (const g of ['self', 'manager']) { const r = await pdf(ID.elena, find(g).id); assert.equal(r.status, 200); assert.ok(r.text.startsWith('%PDF')); }
  assert.equal((await pdf(ID.elena, find('peer').id)).status, 403);
  assert.equal((await pdf(ID.marco, find('self').id)).status, 403); // not HR
});
