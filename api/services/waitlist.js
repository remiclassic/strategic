// POST /api/services/waitlist  (JSON or form: sku, email)   saves the address and tells Rémi
import { sendEmail } from '../../server/autoreply/email.js';
import { env, findPackage, store } from '../../server/services/config.js';
import { fail, httpError, json, preflight, readBody } from '../../server/autoreply/http.js';

export const OPTIONS = preflight;

export async function POST(request) {
  try {
    const body = await readBody(request, 2_000);
    const pkg = findPackage(String(body.sku ?? ''));
    const email = String(body.email ?? '').trim().slice(0, 254);
    if (!pkg || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(422, 'invalid_waitlist');
    const ip = (request.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
    if ((await store.hit(`waitlist:${ip}`, 3600)) > 10) throw httpError(429, 'too_many');
    const entry = { sku: pkg.sku, email, at: new Date().toISOString() };
    await store.setJSON(`waitlist:${pkg.sku}:${email.toLowerCase()}`, entry);
    await store.index(`waitlist:${pkg.sku}`, email.toLowerCase(), Date.now());
    await sendEmail({ to: env('NOTIFY_EMAIL'), replyTo: email, subject: `[Store] Waitlist: ${pkg.name}`, text: `${email} joined the waitlist for ${pkg.name}.` });
    return json(request, { ok: true });
  } catch (error) {
    return fail(request, error);
  }
}
