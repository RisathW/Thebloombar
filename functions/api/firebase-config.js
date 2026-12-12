import { ctx } from '../../server/cloudflare-ctx.mjs';
import { firebaseConfig } from '../../server/handlers.mjs';

export const onRequestGet = ({ request, env }) => firebaseConfig(request, ctx(env));
