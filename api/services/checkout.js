// POST /api/services/checkout  (form or JSON: sku, currency?, business, terms)
// Holds the next slot, then opens a Stripe Checkout Session that expires with the hold.
// Prices come from the server-side catalog and env price ids, so a visitor cannot change them.
import { OFFER, canadaOpen, catalog, env, livePackage, packagePath, priceId, siteUrl, stripe, termsPath, intakePath } from '../../server/services/config.js';
import { hold, release } from '../../server/services/schedule.js';
import { fail, httpError, json, preflight, readBody } from '../../server/autoreply/http.js';

const yes = (v) => v === true || v === 'on' || v === '1' || v === 'true';

/** Pure: the Stripe params for a package and a held slot. Exported for tests. */
export function buildSessionParams({ pkg, currency, job, now = Date.now() }) {
  const site = siteUrl();
  const isSubscription = false; // The Design Queue (phase 3) is the only subscription.
  const metadata = { offer: OFFER, sku: pkg.sku, load_hours: String(pkg.loadHours), hold_id: job.id, start: job.start, delivery: job.delivery };
  return {
    mode: isSubscription ? 'subscription' : 'payment',
    line_items: [{ price: priceId(currency, pkg.sku), quantity: 1 }],
    allow_promotion_codes: true, // upgrade credit codes from delivery emails
    automatic_tax: { enabled: env('STRIPE_AUTOMATIC_TAX', '1') === '1' },
    tax_id_collection: { enabled: true },
    billing_address_collection: 'required',
    // Stripe refuses an expiry under 30 minutes; the hold lasts the same time.
    expires_at: Math.floor(now / 1000) + catalog.holdMinutes * 60,
    custom_fields: [{ key: 'company', label: { type: 'custom', custom: 'Studio or company' }, type: 'text' }],
    custom_text: { submit: { message: `Business purchase. By paying you accept the services terms: ${site}${termsPath}` } },
    metadata,
    success_url: `${site}${intakePath}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}${packagePath(pkg.sku)}`,
    ...(isSubscription
      ? { subscription_data: { metadata } }
      : {
          customer_creation: 'always', // payment mode only
          invoice_creation: { enabled: true, invoice_data: { metadata } }, // payment mode only
          payment_intent_data: { metadata },
        }),
  };
}

export const OPTIONS = preflight;

export async function POST(request) {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  let job;
  try {
    const body = await readBody(request, 5_000);
    const pkg = livePackage(String(body.sku ?? ''));
    if (!pkg) throw httpError(400, 'invalid_package');
    const currency = body.currency === 'cad' ? 'cad' : 'usd';
    if (currency === 'cad' && !canadaOpen()) throw httpError(400, 'cad_unavailable');
    if (!yes(body.business) || !yes(body.terms)) throw httpError(422, 'terms_required');

    job = await hold(pkg);
    const session = await stripe().checkout.sessions.create(buildSessionParams({ pkg, currency, job }));
    return wantsJson ? json(request, { url: session.url, start: job.start, delivery: job.delivery }) : Response.redirect(session.url, 303);
  } catch (error) {
    if (job) await release({ holdId: job.id }).catch(() => {});
    return fail(request, error);
  }
}
