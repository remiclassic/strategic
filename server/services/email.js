// Emails for the services store, sent through the same Resend helper as the auto-reply offer.
import { sendEmail } from '../autoreply/email.js';
import { env, intakePath, siteUrl, termsPath } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** 'Monday, January 11' from '2027-01-11'. */
export const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export const intakeUrl = (order) => `${siteUrl()}${intakePath}?session_id=${encodeURIComponent(order.id)}`;
/** Optional own sender; otherwise the shared RESEND_FROM. */
const from = () => env('RESEND_FROM_SERVICES');

export function render(lines) {
  const html = lines
    .map((l) => (typeof l === 'string'
      ? `<p style="margin:0 0 14px;font:15px/1.6 Arial,sans-serif;color:#1c241a">${esc(l)}</p>`
      : `<p style="margin:18px 0"><a href="${esc(l.link)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#121814;color:#fff;font:600 15px Arial,sans-serif;text-decoration:none">${esc(l.label)}</a></p>`))
    .join('');
  const text = lines.map((l) => (typeof l === 'string' ? l : `${l.label}: ${l.link}`)).join('\n\n');
  return { html: `<div style="max-width:560px;padding:24px">${html}</div>`, text };
}

/** The confirmation email with the start and delivery dates. Exported for tests. */
export function confirmationEmail(order) {
  const name = order.contactName ? order.contactName.split(' ')[0] : '';
  return {
    subject: `Your ${order.packageName} is booked`,
    ...render([
      `Hi${name ? ` ${name}` : ''},`,
      `Thanks for your order. I have you down for a ${order.packageName}.`,
      '1. Send your intake. It takes about 10 minutes and tells me what to look at first.',
      { link: intakeUrl(order), label: 'Open my intake form' },
      `2. I start on ${longDate(order.start)} once your intake is in.`,
      `3. You get the delivery by ${longDate(order.delivery)}.`,
      'Your receipt and tax invoice come separately from Stripe. If anything changes, reply to this email and it comes straight to me.',
      `Terms and refund policy: ${siteUrl()}${termsPath}`,
      'Guillaume Rémi Couture',
      'Strategic Sloth',
    ]),
  };
}

export function intakeReceivedEmail(order) {
  return {
    subject: `Got your intake: ${order.packageName}`,
    ...render([
      'Thanks. Your intake is in, and your dates hold.',
      `I start on ${longDate(order.start)} and deliver by ${longDate(order.delivery)}.`,
      { link: intakeUrl(order), label: 'See what you sent' },
      'Reply to this email if anything changes.',
    ]),
  };
}

export const emailBuyer = (order, email) => sendEmail({ to: order.email, replyTo: env('NOTIFY_EMAIL'), ...email, from: from() });

/** Plain dump for Rémi. Every field, nothing hidden. */
export function emailOwner(subject, order, note = '') {
  const dump = JSON.stringify({ ...order, history: undefined }, null, 2);
  return sendEmail({
    to: env('NOTIFY_EMAIL'),
    replyTo: order.email || undefined,
    subject: `[Store] ${subject}: ${order.packageName} for ${order.company || order.email}`,
    text: `${subject}${note ? `\n\n${note}` : ''}\n\nIntake: ${intakeUrl(order)}\n\n${dump}`,
    html: `<p style="font:15px Arial,sans-serif">${esc(subject)}</p>${note ? `<p style="font:15px Arial,sans-serif;color:#9b2c00"><strong>${esc(note)}</strong></p>` : ''}<p style="font:15px Arial,sans-serif"><a href="${esc(intakeUrl(order))}">Intake page</a></p><pre style="font:12px/1.5 monospace;white-space:pre-wrap">${esc(dump)}</pre>`,
  });
}
