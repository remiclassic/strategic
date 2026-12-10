// POST /api/services/contact  (JSON from /contact/: name, email, projectType, budget, timeline, message, website)
// Emails the enquiry to NOTIFY_EMAIL through Resend, so leads stop depending on the visitor's email app.
// `website` is a honeypot. Five enquiries an hour per address.
import { sendEmail } from '../../server/autoreply/email.js';
import { env, store } from '../../server/services/config.js';
import { fail, httpError, json, preflight, readBody } from '../../server/autoreply/http.js';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Cleans and checks an enquiry. Exported for tests. */
export function cleanEnquiry(body) {
  const e = {
    name: str(body.name, 120),
    email: str(body.email, 254),
    projectType: str(body.projectType, 160),
    budget: str(body.budget, 60) || 'To discuss',
    timeline: str(body.timeline, 160),
    message: str(body.message, 6000),
  };
  if (!e.name || !e.message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) throw httpError(422, 'invalid_enquiry');
  return e;
}

export const OPTIONS = preflight;

export async function POST(request) {
  try {
    const body = await readBody(request, 20_000);
    if (body.website) return json(request, { ok: true }); // bot: pretend it worked
    const e = cleanEnquiry(body);
    const ip = (request.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
    if ((await store.hit(`contact:${ip}`, 3600)) > 5) throw httpError(429, 'too_many');
    if (!env('NOTIFY_EMAIL')) throw httpError(503, 'contact_not_configured');
    const lines = [['Name', e.name], ['Email', e.email], ['Project', e.projectType], ['Budget', e.budget], ['Timeline', e.timeline]];
    const sent = await sendEmail({
      to: env('NOTIFY_EMAIL'),
      replyTo: e.email,
      subject: `[StrategicSloth] ${e.projectType || 'Enquiry'} from ${e.name}`,
      text: `${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${e.message}`,
      html: `<p style="font:15px/1.6 Arial,sans-serif">${lines.map(([k, v]) => `<strong>${k}:</strong> ${esc(v)}`).join('<br>')}</p><p style="font:15px/1.6 Arial,sans-serif;white-space:pre-wrap">${esc(e.message)}</p>`,
    });
    if (sent.skipped || sent.ok === false) throw httpError(502, 'delivery_failed');
    return json(request, { ok: true });
  } catch (error) {
    return fail(request, error);
  }
}
