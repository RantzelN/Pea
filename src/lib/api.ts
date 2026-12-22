// Thin API client. All authorization is enforced by the server; this only attaches the session token.
const KEY = 'pea.token';
export const tokenStore = {
  get: () => sessionStorage.getItem(KEY),
  set: (t: string) => sessionStorage.setItem(KEY, t),
  clear: () => sessionStorage.removeItem(KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function raw(method: string, path: string, body?: unknown): Promise<Response> {
  const t = tokenStore.get();
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let j: any = {};
    try { j = await res.json(); } catch { /* not json */ }
    if (res.status === 401) onUnauthorized();
    throw new ApiError(res.status, j.error || `Request failed (${res.status})`, j.code);
  }
  return res;
}
const json = async <T>(method: string, path: string, body?: unknown): Promise<T> => (await raw(method, path, body)).json();

export const api = {
  get: <T = any>(p: string) => json<T>('GET', p),
  post: <T = any>(p: string, b: unknown = {}) => json<T>('POST', p, b),
  put: <T = any>(p: string, b: unknown) => json<T>('PUT', p, b),
  del: <T = any>(p: string) => json<T>('DELETE', p),
  async download(path: string, filename: string) {
    const blob = await (await raw('GET', path)).blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  },
};

export const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};
