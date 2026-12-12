import { ctx } from '../../server/cloudflare-ctx.mjs';
import { payhereNotify } from '../../server/handlers.mjs';

export const onRequestPost = ({ request, env }) => payhereNotify(request, ctx(env));
