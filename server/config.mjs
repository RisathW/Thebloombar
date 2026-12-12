// Settings come from environment variables
// (Cloudflare: Workers & Pages > thebloombar > Settings > Variables and Secrets).
// Never put the merchant secret or the Firebase service account in index.html or in git.
export function cfg(env) {
  return {
    mode: env.PAYHERE_MODE === 'live' ? 'live' : 'sandbox',
    merchantId: String(env.PAYHERE_MERCHANT_ID || '').trim(),
    secret: String(env.PAYHERE_MERCHANT_SECRET || '').trim(),
    siteUrl: String(env.SITE_URL || '').trim().replace(/\/+$/, ''),
    currency: 'LKR'
  };
}

// FIREBASE_WEB_CONFIG: paste the firebaseConfig block from the Firebase console as it is,
// e.g. { apiKey: "…", authDomain: "…", projectId: "…", … }. These values are public by design;
// the Firestore security rules decide who may read orders.
export function webConfig(env) {
  const raw = String(env.FIREBASE_WEB_CONFIG || '');
  const out = {};
  for (const m of raw.matchAll(/["']?(apiKey|authDomain|projectId|appId|messagingSenderId|storageBucket)["']?\s*:\s*["']([^"']+)["']/g)) out[m[1]] = m[2];
  return out.apiKey && out.authDomain && out.projectId ? out : null;
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
