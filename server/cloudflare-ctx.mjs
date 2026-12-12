// Shared wiring for the Cloudflare Pages Functions in functions/api/.
import catalog from './catalog.generated.mjs';
import { firestoreStore } from './store.mjs';

export const ctx = env => {
  let store;
  return { env, catalog, store: () => (store ||= firestoreStore(env)) };
};
