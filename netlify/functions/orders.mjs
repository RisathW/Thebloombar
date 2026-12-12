import { listOrders } from '../lib/handlers.mjs';

export default req => listOrders(req);
export const config = { path: '/api/orders' };
