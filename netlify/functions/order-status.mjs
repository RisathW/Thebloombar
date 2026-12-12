import { orderStatus } from '../lib/handlers.mjs';

export default req => orderStatus(req);
export const config = { path: '/api/order-status' };
