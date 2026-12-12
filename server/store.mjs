// Order storage. In production: Firebase Firestore through its REST API, signed in with the
// Firebase service account (FIREBASE_SERVICE_ACCOUNT). Only Web Crypto and fetch are used, so it
// runs on Cloudflare Pages and Node alike. For tests and the local server: an in-memory store.
//
// Store interface: get(id) -> order | null, create(order), update(id, fields), getMenu() -> saved menu | null

// e.g. BB-261212-7KQ2M9XA (date in Colombo time + 8 random characters)
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function newOrderId(now = new Date()) {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: '2-digit', month: '2-digit', day: '2-digit' }).format(now).replace(/-/g, '');
  const r = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % ABC.length]).join('');
  return `BB-${d}-${r}`;
}

/* ---------- Firestore value encoding ---------- */
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  throw new Error('Cannot store value of type ' + typeof v);
}
export const toFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));
export function fromValue(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export const fromFields = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromValue(v)]));

/* ---------- Google sign-in with a service account (OAuth 2 JWT bearer) ---------- */
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = s => b64url(new TextEncoder().encode(s));

export function parseServiceAccount(raw) {
  if (!raw) throw new Error('Order storage is not set up: add FIREBASE_SERVICE_ACCOUNT (the Firebase service account JSON key).');
  let sa;
  try { sa = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON: paste the whole key file.'); }
  if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error('FIREBASE_SERVICE_ACCOUNT is missing project_id, client_email or private_key.');
  return sa;
}

const tokenCache = new Map();
async function accessToken(sa, fetchFn) {
  const hit = tokenCache.get(sa.client_email);
  if (hit && hit.exp - 60 > Date.now() / 1000) return hit.token;
  const pem = sa.private_key.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000), exp = iat + 3600;
  const unsigned = b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64urlText(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat, exp
  }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const r = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64url(sig) })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error('Could not sign in to Firebase: ' + (d.error_description || d.error || r.status));
  tokenCache.set(sa.client_email, { token: d.access_token, exp: iat + (d.expires_in || 3600) });
  return d.access_token;
}

export function firestoreStore(env, fetchFn = (...a) => fetch(...a)) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/orders/`;
  const call = async (url, init = {}) => {
    const token = await accessToken(sa, fetchFn);
    const r = await fetchFn(url, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) } });
    if (r.status === 404) return null;
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Firestore error: ' + ((d.error && d.error.message) || r.status));
    return d;
  };
  const doc = id => base + encodeURIComponent(id);
  return {
    async getMenu() { const d = await call(base.replace(/orders\/$/, 'menu/current')); return d && d.fields ? fromFields(d.fields) : null; },
    async get(id) { const d = await call(doc(id)); return d && d.fields ? fromFields(d.fields) : null; },
    // Fails if the order already exists, so an order is never overwritten.
    async create(order) { await call(doc(order.id) + '?currentDocument.exists=false', { method: 'PATCH', body: JSON.stringify({ fields: toFields(order) }) }); },
    // Changes only the named fields, so the admin panel's delivery stage is never overwritten.
    async update(id, fields) {
      const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
      await call(doc(id) + '?currentDocument.exists=true&' + mask, { method: 'PATCH', body: JSON.stringify({ fields: toFields(fields) }) });
    }
  };
}

export function memoryStore() {
  const m = new Map(); let menu = null;
  return {
    async getMenu() { return menu && JSON.parse(menu); },
    async setMenu(d) { menu = JSON.stringify(d); },
    async get(id) { return m.has(id) ? JSON.parse(m.get(id)) : null; },
    async create(order) { if (m.has(order.id)) throw new Error('Order exists'); m.set(order.id, JSON.stringify(order)); },
    async update(id, fields) { const o = JSON.parse(m.get(id)); m.set(id, JSON.stringify({ ...o, ...fields })); },
    async all() { return [...m.values()].map(v => JSON.parse(v)); }
  };
}
