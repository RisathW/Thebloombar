// Stand-in Firebase modules for trying the admin panel locally (npm run dev with ADMIN_MOCK=1).
// Signs in a fake admin and shows the orders kept in the local server's memory. Never deployed.
export const MOCK_CONFIG = { apiKey: 'mock', authDomain: 'localhost', projectId: 'mock' };
export const MOCK_MODULES = {
  'firebase-app.js': `export const initializeApp = c => ({ c });`,
  'firebase-auth.js': `
    let cb = null, user = null;
    export const getAuth = () => ({ get currentUser() { return user; } });
    export class GoogleAuthProvider { setCustomParameters() {} }
    export const signInWithPopup = async () => { user = { email: 'ramudi.test@gmail.com' }; cb && cb(user); };
    export const signOut = async () => { user = null; cb && cb(null); };
    export const onAuthStateChanged = (a, f) => { cb = f; setTimeout(() => f(user), 0); };`,
  'firebase-firestore.js': `
    export const getFirestore = () => ({});
    export const collection = () => ({}); export const orderBy = () => ({}); export const limit = () => ({});
    export const query = () => ({}); export const doc = (db, c, id) => ({ c, id });
    let listener = null;
    const load = async () => { const list = await (await fetch('/__mock/orders')).json(); listener && listener({ docs: list.map(o => ({ data: () => o })) }); };
    export const setDoc = async (ref, d) => { const r = await fetch('/__mock/menu', { method: 'POST', body: JSON.stringify(d) }); if (!r.ok) throw Object.assign(new Error('rejected'), { code: 'permission-denied' }); await menu(); };
    let menuOk = null; const menu = async () => { const d = await (await fetch('/__mock/menu')).json(); menuOk && menuOk({ exists: () => !!d, data: () => d }); };
    export const onSnapshot = (q, ok) => { if (q.c === 'menu') { menuOk = ok; menu(); const t = setInterval(menu, 3000); return () => { clearInterval(t); menuOk = null; }; }
      listener = ok; load(); const t = setInterval(load, 3000); return () => { clearInterval(t); listener = null; }; };
    export const updateDoc = async (ref, fields) => { await fetch('/__mock/orders/' + ref.id, { method: 'POST', body: JSON.stringify(fields) }); load(); };`
};
