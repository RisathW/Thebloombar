import { ctx } from '../../server/cloudflare-ctx.mjs';
import { createOrder } from '../../server/handlers.mjs';

export const onRequestPost = ({ request, env }) => createOrder(request, ctx(env));
