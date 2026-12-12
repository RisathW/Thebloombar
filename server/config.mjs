// Settings come from environment variables (Vercel: Project Settings > Environment Variables).
// Never put the merchant secret in index.html or in git.
export function cfg(env) {
  return {
    mode: env.PAYHERE_MODE === 'live' ? 'live' : 'sandbox',
    merchantId: (env.PAYHERE_MERCHANT_ID || '').trim(),
    secret: (env.PAYHERE_MERCHANT_SECRET || '').trim(),
    siteUrl: (env.SITE_URL || '').trim().replace(/\/+$/, ''),
    adminKey: (env.ADMIN_KEY || '').trim(),
    currency: 'LKR'
  };
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
