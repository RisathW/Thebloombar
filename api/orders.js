import { listOrders } from '../server/handlers.mjs';
import { redisStore } from '../server/store.mjs';

const ctx = () => ({ env: process.env, store: () => redisStore(process.env) });
export const GET = req => listOrders(req, ctx());
