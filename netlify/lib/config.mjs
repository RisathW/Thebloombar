// Settings come from environment variables (Netlify: Site configuration > Environment variables).
// Never put the merchant secret in index.html or in git.
export function cfg() {
  const e = process.env;
  const mode = e.PAYHERE_MODE === 'live' ? 'live' : 'sandbox';
  return {
    mode,
    merchantId: (e.PAYHERE_MERCHANT_ID || '').trim(),
    secret: (e.PAYHERE_MERCHANT_SECRET || '').trim(),
    siteUrl: (e.SITE_URL || '').trim().replace(/\/+$/, ''),
    adminKey: (e.ADMIN_KEY || '').trim(),
    currency: 'LKR'
  };
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
