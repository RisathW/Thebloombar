import catalog from '../server/catalog.generated.mjs';
import { createOrder } from '../server/handlers.mjs';
import { redisStore } from '../server/store.mjs';

const ctx = () => ({ env: process.env, store: () => redisStore(process.env), catalog });
export const POST = req => createOrder(req, ctx());
