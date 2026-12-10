// Config for the services store (fixed-scope design packages). Plain ESM so it runs on Vercel and in `npm run dev:api`.
import { createRequire } from 'node:module';
import Stripe from 'stripe';
import { env, siteUrl } from '../autoreply/config.js';
import { httpError } from '../autoreply/http.js';
import { scoped } from '../autoreply/store.js';

export { env, siteUrl };

const require = createRequire(import.meta.url);
/** @type {{ hoursPerWeek: number, waitlistAfterBusinessDays: number, holdMinutes: number, creditDays: number, packages: any[] }} */
export const catalog = require('../../src/data/store.json');

export const OFFER = 'services';
export const store = scoped('svc:');

export const findPackage = (sku) => catalog.packages.find((p) => p.sku === sku);
/** Packages that can be bought online right now. */
export const livePackage = (sku) => {
  const p = findPackage(sku);
  return p && p.live ? p : null;
};

export const packagePath = (sku) => `/packages/${sku}/`;
export const intakePath = '/packages/intake/';
export const termsPath = '/legal/services-terms/';

/** Stripe price id from env, e.g. STRIPE_PRICE_USD_SCREEN_REVIEW. */
export function priceId(currency, sku) {
  const name = `STRIPE_PRICE_${currency.toUpperCase()}_${sku.toUpperCase().replace(/-/g, '_')}`;
  const id = env(name);
  if (!id) throw Object.assign(new Error(`Missing env var ${name}`), { status: 500, code: 'price_not_configured' });
  return id;
}

/** Canadian buyers (CAD prices, GST and QST) wait until the registrations are entered in Stripe Tax. */
export const canadaOpen = () => env('STORE_CANADA') === '1';

/**
 * Store settings, from env so a redeploy changes them:
 * STORE_PAUSED=1 closes the store, STORE_RETAINER=none|half|full, STORE_HOURS_PER_WEEK overrides the catalog.
 */
export function settings() {
  const retainer = ['half', 'full'].includes(env('STORE_RETAINER')) ? env('STORE_RETAINER') : 'none';
  const hoursPerWeek = Number(env('STORE_HOURS_PER_WEEK', catalog.hoursPerWeek)) || 0;
  return { paused: env('STORE_PAUSED') === '1', retainer, hoursPerWeek };
}

let stripeClient;
/** The store's own key when set (so it can go live while the auto-reply stays in test), else the shared one. */
export function stripe() {
  const key = env('STRIPE_SECRET_KEY_SERVICES') || env('STRIPE_SECRET_KEY');
  if (!key) throw httpError(500, 'stripe_not_configured');
  return (stripeClient ??= new Stripe(key));
}
