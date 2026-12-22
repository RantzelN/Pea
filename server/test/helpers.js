import { createApp } from '../app.js';
import * as D from '../data.js';
import * as P from '../process.js';
export { D, P };
export async function start() {
  const server = createApp().listen(0); await new Promise((r) => server.once('listening', r));
  const base = `http://localhost:${server.address().port}`;
  const call = async (token, method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf.toString()); } catch { /* binary */ }
    return { status: r.status, json, buf, text: buf.toString() };
  };
  const login = async (id) => (await call(null, 'POST', '/api/auth/demo-login', { userId: id })).json.token;
  return { server, call, login };
}
export const ID = { sam: 'SS-1008', tomas: 'SS-1005', marco: 'SS-1003', carla: 'SS-1004', ana: 'SS-1001', ben: 'SS-1002', gina: 'SS-1009', hugo: 'SS-1010', iris: 'SS-1011', dana: 'SS-1006', elena: 'SS-1007', jon: 'SS-1012', kim: 'SS-1013', leo: 'SS-1014', ines: 'SS-1020' };
/** The employee's record in the current sample cycle. */
export const rec = (id, cycle = 'C-2') => P.participants.filter((p) => p.employeeId === id && p.cycleId === cycle && p.status !== 'Removed').at(-1);
export const answers = (form, n = 4, extra = {}) => ({ ...Object.fromEntries(P.questionIds(form).map((q) => [q, n])), ...extra });
export const setToday = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); D.clock.now = () => new Date(y, m - 1, d, 12); };
