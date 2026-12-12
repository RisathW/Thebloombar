import { payhereNotify } from '../server/handlers.mjs';
import { redisStore } from '../server/store.mjs';

const ctx = () => ({ env: process.env, store: () => redisStore(process.env) });
export const POST = req => payhereNotify(req, ctx());
