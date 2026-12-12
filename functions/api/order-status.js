import { ctx } from '../../server/cloudflare-ctx.mjs';
import { orderStatus } from '../../server/handlers.mjs';

export const onRequestGet = ({ request, env }) => orderStatus(request, ctx(env));
