import { payhereNotify } from '../lib/handlers.mjs';

export default req => payhereNotify(req);
export const config = { path: '/api/payhere-notify' };
