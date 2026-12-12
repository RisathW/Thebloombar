import { ctx } from '../../server/cloudflare-ctx.mjs';
import { menu } from '../../server/handlers.mjs';

// Kept for 15 seconds, so many visitors at once do not use up Firebase's free daily reads.
// Orders are always priced from a fresh copy.
let kept = null, at = 0;
export const onRequestGet = async ({ request, env }) => {
  if (!kept || Date.now() - at > 15000) {
    const r = await menu(request, ctx(env));
    if (r.status !== 200) return r;
    kept = await r.text(); at = Date.now();
  }
  return new Response(kept, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
};
