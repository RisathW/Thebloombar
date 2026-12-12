// Orders are kept in Netlify Blobs (no separate database needed).
import { getStore } from '@netlify/blobs';
import { randomBytes } from 'node:crypto';

let testStore = null;
export const useTestStore = s => { testStore = s; };
export const orders = () => testStore || getStore({ name: 'orders', consistency: 'strong' });

// e.g. BB-261212-7KQ2M9XA (date in Colombo time + 8 random characters)
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function newOrderId(now = new Date()) {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: '2-digit', month: '2-digit', day: '2-digit' }).format(now).replace(/-/g, '');
  const r = [...randomBytes(8)].map(b => ABC[b % ABC.length]).join('');
  return `BB-${d}-${r}`;
}

// In-memory store with the same calls we use, for tests.
export function memoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? JSON.parse(m.get(k)) : null; },
    async setJSON(k, v) { m.set(k, JSON.stringify(v)); },
    async list() { return { blobs: [...m.keys()].map(key => ({ key })) }; }
  };
}
