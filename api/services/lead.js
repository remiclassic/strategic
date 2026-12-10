// POST /api/services/lead  (JSON from /ux-checklist/: email, name, tips, source, website)
// Free checklist sign-up. Saves the address, emails the checklist link and tells Rémi.
// `tips` is the separate, unticked-by-default consent to occasional game UX emails; it is stored
// with the time and the exact wording shown, so the list only ever mails people who said yes.
// `website` is a honeypot. Five sign-ups an hour per address.
import { sendEmail } from '../../server/autoreply/email.js';
import { env, siteUrl, store } from '../../server/services/config.js';
import { fail, httpError, json, preflight, readBody } from '../../server/autoreply/http.js';

export const OPTIONS = preflight;
export const CHECKLIST_PATH = '/ux-checklist/full/';
export const TIPS_CONSENT = 'Also send me occasional game UX tips and new packages from Strategic Sloth. Unsubscribe any time.';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function cleanLead(body) {
  const email = String(body.email ?? '').trim().slice(0, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(422, 'invalid_email');
  return {
    email,
    name: String(body.name ?? '').trim().slice(0, 80),
    tips: body.tips === true || body.tips === 'on' || body.tips === 'true',
    source: String(body.source ?? 'ux-checklist').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'ux-checklist',
  };
}

export function checklistEmail(lead, url) {
  const hi = lead.name ? `Hi ${lead.name},` : 'Hi,';
  const lines = [
    hi,
    'Here is your Game UX Launch Checklist: 50 checks in 10 areas, from the first session to the store.',
    `Open it here: ${url}`,
    'It prints well, so you can save it as a PDF and share it with your team.',
    'If a check turns up something you are unsure about, reply to this email. I read every reply.',
    'Rémi, Strategic Sloth',
  ];
  return {
    subject: 'Your Game UX Launch Checklist',
    text: lines.join('\n\n'),
    html: `<p>${esc(hi)}</p><p>Here is your Game UX Launch Checklist: 50 checks in 10 areas, from the first session to the store.</p><p><a href="${esc(url)}">Open the checklist</a></p><p>It prints well, so you can save it as a PDF and share it with your team.</p><p>If a check turns up something you are unsure about, reply to this email. I read every reply.</p><p>Rémi, Strategic Sloth</p>`,
  };
}

export async function POST(request) {
  try {
    const body = await readBody(request, 2_000);
    if (body.website) return json(request, { ok: true, url: CHECKLIST_PATH }); // bot: pretend it worked
    const lead = cleanLead(body);
    const ip = (request.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
    if ((await store.hit(`lead:${ip}`, 3600)) > 5) throw httpError(429, 'too_many');

    const key = `lead:${lead.email.toLowerCase()}`;
    const before = await store.getJSON(key);
    const now = new Date().toISOString();
    const entry = {
      ...before, ...lead, at: before?.at ?? now, lastAt: now,
      // Consent is only ever added by a new yes; a later sign-up without the box does not remove it here.
      tips: lead.tips || !!before?.tips,
      tipsConsent: lead.tips ? { at: now, text: TIPS_CONSENT, source: lead.source } : before?.tipsConsent ?? null,
    };
    await store.setJSON(key, entry);
    await store.index('leads', lead.email.toLowerCase(), Date.now());

    const url = `${siteUrl()}${CHECKLIST_PATH}`;
    await sendEmail({ ...checklistEmail(lead, url), to: lead.email, from: env('RESEND_FROM_SERVICES') || undefined });
    if (!before) await sendEmail({ to: env('NOTIFY_EMAIL'), replyTo: lead.email, subject: `[Store] Checklist sign-up${lead.tips ? ' (tips: yes)' : ''}`, text: `${lead.name || 'Someone'} <${lead.email}> downloaded the Game UX Launch Checklist from ${lead.source}.` });
    return json(request, { ok: true, url: CHECKLIST_PATH });
  } catch (error) {
    return fail(request, error);
  }
}
