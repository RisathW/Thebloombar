import catalog from '../lib/catalog.generated.mjs';
import { createOrder } from '../lib/handlers.mjs';

export default req => createOrder(req, catalog);
export const config = { path: '/api/order' };
