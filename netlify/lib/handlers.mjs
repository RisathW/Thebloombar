// The logic behind each /api route. The files in netlify/functions only wire these up,
// so the tests can call them directly.
import { cfg, json } from './config.mjs';
import { priceOrder, OrderError } from './pricing.mjs';
import { orders, newOrderId } from './store.mjs';
import { CHECKOUT_URL, amountStr, checkoutHash, notifySig, sameSig, safeEqual, STATUS } from './payhere.mjs';

// POST /api/order : save the order, and for card payments return the PayHere form fields.
export async function createOrder(req, catalog) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Your order could not be read.' }, 400); }
  if (body && body.website) return json({ error: 'Your order could not be read.' }, 400); // honeypot

  const c = cfg();
  if (body && body.pay === 'card' && (!c.merchantId || !c.secret)) return json({ error: 'Card payments are not set up yet. Please choose another way to pay.' }, 503);

  let o;
  try { o = priceOrder(catalog, body); }
  catch (e) { if (e instanceof OrderError) return json({ error: e.message }, 400); throw e; }

  const id = newOrderId();
  const order = { id, createdAt: new Date().toISOString(), status: o.pay === 'card' ? 'awaiting_payment' : 'new', ...o };
  await orders().setJSON(id, order);

  if (o.pay !== 'card') return json({ id, total: o.total });

  const site = c.siteUrl || new URL(req.url).origin;
  const [first, ...rest] = o.from.split(/\s+/);
  const fields = {
    merchant_id: c.merchantId,
    return_url: `${site}/thank-you.html?order=${encodeURIComponent(id)}`,
    cancel_url: `${site}/?payment=cancelled`,
    notify_url: `${site}/api/payhere-notify`,
    order_id: id,
    items: o.lines.map(l => `${l.q} x ${l.name}`).join('; ').slice(0, 250),
    currency: c.currency,
    amount: amountStr(o.total),
    first_name: first,
    last_name: rest.join(' ') || first,
    email: o.email,
    phone: o.phone,
    address: (o.addr || 'Collect from The Bloom Bar').replace(/\s+/g, ' ').slice(0, 100),
    city: o.area.slice(0, 50),
    country: 'Sri Lanka',
    hash: checkoutHash({ merchantId: c.merchantId, orderId: id, amount: o.total, currency: c.currency, secret: c.secret })
  };
  return json({ id, total: o.total, checkout: { url: CHECKOUT_URL[c.mode], fields } });
}

// POST /api/payhere-notify : PayHere calls this server to server after a payment.
export async function payhereNotify(req) {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const c = cfg();
  const p = new URLSearchParams(await req.text());
  const get = k => p.get(k) || '';
  const orderId = get('order_id');

  const expected = notifySig({
    merchantId: c.merchantId, orderId, payhereAmount: get('payhere_amount'),
    payhereCurrency: get('payhere_currency'), statusCode: get('status_code'), secret: c.secret
  });
  if (!c.secret || get('merchant_id') !== c.merchantId || !sameSig(get('md5sig'), expected)) {
    console.warn('PayHere notify rejected: bad signature', orderId);
    return new Response('Bad signature', { status: 400 });
  }

  const store = orders();
  const order = await store.get(orderId, { type: 'json' });
  if (!order) { console.warn('PayHere notify for unknown order', orderId); return new Response('Unknown order', { status: 404 }); }

  let status = STATUS[get('status_code')] || 'unknown';
  if (status === 'paid' && (get('payhere_amount') !== amountStr(order.total) || get('payhere_currency') !== c.currency)) {
    status = 'amount_mismatch';
    console.warn('PayHere amount mismatch', orderId, get('payhere_amount'), order.total);
  }
  // Never move a paid order back to pending or failed because of a late or repeated call.
  if (order.status === 'paid' && status !== 'chargedback') return new Response('OK');

  order.status = status;
  order.payment = {
    paymentId: get('payment_id'), method: get('method'), statusCode: get('status_code'),
    message: get('status_message'), amount: get('payhere_amount'), currency: get('payhere_currency'),
    card: get('card_no'), at: new Date().toISOString()
  };
  await store.setJSON(orderId, order);
  return new Response('OK');
}

// GET /api/order-status?id=... : lets the thank-you page show whether the payment came through.
export async function orderStatus(req) {
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^BB-\d{6}-[A-Z0-9]{8}$/.test(id)) return json({ error: 'Not found' }, 404);
  const order = await orders().get(id, { type: 'json' });
  if (!order) return json({ error: 'Not found' }, 404);
  return json({ id, status: order.status, total: order.total });
}

// GET /api/orders with header "Authorization: Bearer <ADMIN_KEY>" (or ?key=) : all orders, newest first.
export async function listOrders(req) {
  const c = cfg();
  const given = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || new URL(req.url).searchParams.get('key') || '';
  if (!c.adminKey || !safeEqual(given, c.adminKey)) return json({ error: 'Not found' }, 404);
  const store = orders();
  const { blobs } = await store.list();
  const all = (await Promise.all(blobs.map(b => store.get(b.key, { type: 'json' })))).filter(Boolean);
  all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return json(all);
}
