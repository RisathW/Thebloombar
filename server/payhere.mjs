// PayHere Checkout API helpers. Plain JavaScript only, so it runs on Cloudflare and Node alike.
// Docs: https://support.payhere.lk/api-&-mobile-sdk/checkout-api

// MD5 (RFC 1321) of a UTF-8 string, as uppercase hex. PayHere's hash needs MD5, which Web Crypto lacks.
const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
export function md5(str) {
  const msg = new TextEncoder().encode(String(str));
  const len = ((msg.length + 8) >>> 6) + 1 << 6;
  const buf = new Uint8Array(len); buf.set(msg); buf[msg.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(len - 8, (msg.length * 8) >>> 0, true);
  view.setUint32(len - 4, Math.floor(msg.length / 0x20000000), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let off = 0; off < len; off += 64) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const t = d; d = c; c = b;
      const x = (a + f + K[i] + view.getUint32(off + g * 4, true)) >>> 0;
      b = (b + ((x << S[i]) | (x >>> (32 - S[i])))) >>> 0; a = t;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map(w => [0, 8, 16, 24].map(s => ((w >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('').toUpperCase();
}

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

// Constant-time string comparison.
export const safeEqual = (a, b) => {
  const x = String(a || ''), y = String(b || '');
  if (!x.length || x.length !== y.length) return false;
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
};
export const sameSig = (a, b) => safeEqual(String(a || '').toUpperCase(), String(b || '').toUpperCase());

// status_code: 2 success, 0 pending, -1 cancelled, -2 failed, -3 charged back
export const STATUS = { '2': 'paid', '0': 'pending', '-1': 'cancelled', '-2': 'failed', '-3': 'chargedback' };
