// Services orders, keyed by Stripe Checkout Session id (unguessable, and only sent to the buyer, so it doubles as
// the intake key). Stripe stays the source of truth for money; this record holds dates, status and intake answers.
import { OFFER, canadaOpen, findPackage, store, stripe } from './config.js';
import { commit, release } from './schedule.js';
import { confirmationEmail, emailBuyer, emailOwner } from './email.js';
import { createCard, trelloConfigured } from './trello.js';
import { httpError } from '../autoreply/http.js';

export const STATUSES = ['paid', 'intake_complete', 'delivered', 'refunded'];

export const getOrder = (id) => store.getJSON(`order:${id}`);

export async function saveOrder(order) {
  order.updatedAt = new Date().toISOString();
  await store.setJSON(`order:${order.id}`, order);
  return order;
}

export async function listOrders() {
  const ids = await store.list('orders');
  return (await Promise.all(ids.map(getOrder))).filter(Boolean);
}

export function setStatus(order, status, by = 'system') {
  if (order.status === status) return order;
  order.history.push({ at: new Date().toISOString(), from: order.status, to: status, by });
  order.status = status;
  return order;
}

const fieldValue = (session, key) => session.custom_fields?.find((f) => f.key === key)?.text?.value ?? '';
const isPaid = (session) => session.payment_status === 'paid' || session.payment_status === 'no_payment_required';

/**
 * Creates the order for a paid session, commits its slot, emails the buyer and Rémi, and creates the Trello card.
 * Safe to call more than once (webhook retries, the intake page landing first): each step runs once.
 */
export async function handlePaid(session, { now = Date.now() } = {}) {
  if (session.metadata?.offer !== OFFER) throw httpError(400, 'wrong_offer');
  if (!isPaid(session)) throw httpError(409, 'not_paid');
  const meta = session.metadata;
  const pkg = findPackage(meta.sku);
  if (!pkg) throw httpError(400, 'unknown_sku');

  const existing = await getOrder(session.id);
  const order = existing ?? {
    id: session.id,
    createdAt: new Date(now).toISOString(),
    status: 'paid',
    sku: pkg.sku,
    packageName: pkg.name,
    intake: {},
    history: [],
    flags: {},
  };
  order.email = session.customer_details?.email ?? order.email ?? '';
  order.contactName = session.customer_details?.name ?? order.contactName ?? '';
  order.company = fieldValue(session, 'company') || order.company || '';
  order.country = session.customer_details?.address?.country ?? order.country ?? '';
  order.currency = (session.currency ?? '').toUpperCase();
  order.amountTotal = session.amount_total ?? order.amountTotal ?? null;
  order.stripeCustomerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? order.stripeCustomerId ?? null;
  order.paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? order.paymentIntentId ?? null;
  if (!existing) await store.index('orders', order.id, now);

  if (!order.start) {
    const job = await commit(meta.hold_id, pkg, order.id, { now });
    order.start = job.start;
    order.delivery = job.delivery;
  }
  await saveOrder(order);

  if (!order.flags.trello && trelloConfigured()) {
    try {
      order.trelloCardId = await createCard(order);
      order.flags.trello = true;
      delete order.flags.trelloError;
    } catch (error) {
      order.flags.trelloError = error.message;
      console.error('[services] trello', error);
    }
    await saveOrder(order);
  }

  if (!order.flags.paidEmails) {
    order.flags.paidEmails = true;
    await saveOrder(order);
    const notes = [];
    if (order.country === 'CA' && !canadaOpen()) notes.push('Canadian billing address before GST and QST are set up in Stripe Tax: refund or hold this order.');
    if (!trelloConfigured()) notes.push('Trello is not configured, so no card was created.');
    else if (order.flags.trelloError) notes.push(`Trello card failed: ${order.flags.trelloError}`);
    await Promise.all([emailBuyer(order, confirmationEmail(order)), emailOwner('New paid order', order, notes.join(' '))]);
  }
  return order;
}

/** Looks up an order, falling back to Stripe when the webhook has not landed yet. */
export async function orderForSession(sessionId) {
  const existing = await getOrder(sessionId);
  if (existing) return existing;
  const session = await stripe().checkout.sessions.retrieve(sessionId).catch(() => null);
  if (!session || session.status !== 'complete' || session.metadata?.offer !== OFFER || !isPaid(session)) throw httpError(404, 'order_not_found');
  return handlePaid(session);
}

/** Refund: frees the slot and marks the order. */
export async function handleRefund(charge) {
  const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!pi || !charge.refunded) return null;
  const order = (await listOrders()).find((o) => o.paymentIntentId === pi);
  if (!order || order.status === 'refunded') return order ?? null;
  await release({ orderId: order.id });
  setStatus(order, 'refunded', 'stripe');
  await saveOrder(order);
  await emailOwner('Order refunded, slot released', order);
  return order;
}

/** What the buyer sees on the intake page. No Stripe ids, no history. */
export const publicOrder = (order) => ({
  status: order.status,
  sku: order.sku,
  packageName: order.packageName,
  email: order.email,
  contactName: order.contactName,
  company: order.company,
  start: order.start,
  delivery: order.delivery,
  intake: order.intake ?? {},
  submittedAt: order.submittedAt ?? null,
  deliveredAt: order.deliveredAt ?? null,
});
