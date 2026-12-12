// The logic behind each /api route, written with standard Request/Response so it runs on
// Cloudflare Pages Functions or the local test server. ctx = { env, store: () => store, catalog }.
import { cfg, webConfig, json } from './config.mjs';
import { priceOrder, OrderError } from './pricing.mjs';
import { newOrderId } from './store.mjs';
import { savedMenu, forShop, forPricing } from '../admin/menu.js';
import { CHECKOUT_URL, amountStr, checkoutHash, notifySig, sameSig, STATUS } from './payhere.mjs';

const safely = fn => async (req, ctx) => {
  try { return await fn(req, ctx); }
  catch (e) { console.error(e); return json({ error: 'Something went wrong on our side. Please try again, or send your order on WhatsApp.' }, 500); }
};

// POST /api/order : save the order (every payment method), and for card payments
// return the PayHere form fields.
export const createOrder = safely(async (req, { env, store, catalog }) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Your order could not be read.' }, 400); }
  if (body && body.website) return json({ error: 'Your order could not be read.' }, 400); // honeypot

  const c = cfg(env);
  if (body && body.pay === 'card' && (!c.merchantId || !c.secret)) return json({ error: 'Card payments are not set up yet. Please choose another way to pay.' }, 503);

  // The menu saved in the dashboard decides the prices; before the first save, the one in index.html does.
  const saved = savedMenu(await store().getMenu());
  let o;
  try { o = priceOrder(saved ? { ...catalog, products: forPricing(saved) } : catalog, body); }
  catch (e) { if (e instanceof OrderError) return json({ error: e.message }, 400); throw e; }

  // The total on the customer's screen. A price may have changed since they opened the page.
  const shown = Number.isFinite(body.shown) ? Math.round(body.shown) : o.total;
  if (shown !== o.total) {
    if (o.pay === 'card') return json({ error: 'Our prices have just changed. Please check your order and try again.', changed: true }, 409);
    o.shown = shown; // cash and bank: the dashboard points this out
  }

  const id = newOrderId();
  await store().create({
    id, createdAt: new Date().toISOString(),
    status: o.pay === 'card' ? 'awaiting_payment' : 'unpaid', // payment, set by PayHere
    stage: 'new',                                              // delivery, set in the admin panel
    ...o
  });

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
});

// POST /api/payhere-notify : PayHere calls this server to server after a payment.
export const payhereNotify = safely(async (req, { env, store }) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const c = cfg(env);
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

  const s = store();
  const order = await s.get(orderId);
  if (!order) { console.warn('PayHere notify for unknown order', orderId); return new Response('Unknown order', { status: 404 }); }

  let status = STATUS[get('status_code')] || 'unknown';
  if (status === 'paid' && (get('payhere_amount') !== amountStr(order.total) || get('payhere_currency') !== c.currency)) {
    status = 'amount_mismatch';
    console.warn('PayHere amount mismatch', orderId, get('payhere_amount'), order.total);
  }
  // Never move a paid order back to pending or failed because of a late or repeated call.
  if (order.status === 'paid' && status !== 'chargedback') return new Response('OK');

  await s.update(orderId, {
    status,
    payment: {
      paymentId: get('payment_id'), method: get('method'), statusCode: get('status_code'),
      message: get('status_message'), amount: get('payhere_amount'), currency: get('payhere_currency'),
      card: get('card_no'), at: new Date().toISOString()
    }
  });
  return new Response('OK');
});

// GET /api/order-status?id=... : lets the thank-you page show whether the payment came through.
export const orderStatus = safely(async (req, { store }) => {
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^BB-\d{6}-[A-Z0-9]{8}$/.test(id)) return json({ error: 'Not found' }, 404);
  const order = await store().get(id);
  if (!order) return json({ error: 'Not found' }, 404);
  return json({ id, status: order.status, total: order.total });
});

// GET /api/menu : the bouquets on sale now, or null to use the ones already in the page.
export const menu = safely(async (req, { store }) => {
  const saved = savedMenu(await store().getMenu());
  return json({ products: saved && forShop(saved) });
});

// GET /api/firebase-config : the public Firebase web settings for the admin panel.
export const firebaseConfig = safely(async (req, { env }) => {
  const c = webConfig(env);
  return c ? json(c) : json({ error: 'FIREBASE_WEB_CONFIG is not set' }, 404);
});
