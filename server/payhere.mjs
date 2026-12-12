// PayHere Checkout API helpers.
// Docs: https://support.payhere.lk/api-&-mobile-sdk/checkout-api
import { createHash, timingSafeEqual } from 'node:crypto';

const md5 = s => createHash('md5').update(String(s), 'utf8').digest('hex').toUpperCase();

export const CHECKOUT_URL = {
  sandbox: 'https://sandbox.payhere.lk/pay/checkout',
  live: 'https://www.payhere.lk/pay/checkout'
};

// PayHere wants the amount with exactly two decimals and no thousands separator.
export const amountStr = n => (Math.round(Number(n) * 100) / 100).toFixed(2);

// hash = UPPER(MD5(merchant_id + order_id + amount + currency + UPPER(MD5(merchant_secret))))
export const checkoutHash = ({ merchantId, orderId, amount, currency, secret }) =>
  md5(merchantId + orderId + amountStr(amount) + currency + md5(secret));

// md5sig = UPPER(MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + UPPER(MD5(merchant_secret))))
// payhere_amount is used exactly as PayHere sent it.
export const notifySig = ({ merchantId, orderId, payhereAmount, payhereCurrency, statusCode, secret }) =>
  md5(merchantId + orderId + payhereAmount + payhereCurrency + statusCode + md5(secret));

export const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};
export const sameSig = (a, b) => safeEqual(String(a || '').toUpperCase(), String(b || '').toUpperCase());

// status_code: 2 success, 0 pending, -1 cancelled, -2 failed, -3 charged back
export const STATUS = { '2': 'paid', '0': 'pending', '-1': 'cancelled', '-2': 'failed', '-3': 'chargedback' };
