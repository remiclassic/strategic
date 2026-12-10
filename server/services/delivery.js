// After the sale: delivery with an upgrade credit, and the daily job for intakes that are late or missing.
//
// Credit (services terms, "Fee credit"): each package earns one credit, toward the next package only, usable
// within creditDays of delivery. When the next package sells in the store, the credit is a one-time Stripe
// promotion code limited to that product. When it is booked by message, the code is ours and Rémi takes it off
// the invoice by hand.
//
// Daily job, per paid order still waiting for its intake:
//   - reminder email two business days before the start date (once);
//   - on the start date, the work moves to the next open slot and the buyer gets the new dates (terms, "Dates and intake");
//   - 21 days after payment, a full refund and the slot is released.
import { randomBytes } from 'node:crypto';
import { catalog, findPackage, packagePath, priceId, siteUrl, store, stripe } from './config.js';
import { businessDaysBetween, commit, release, today } from './schedule.js';
import { emailBuyer, emailOwner, intakeUrl, longDate, render } from './email.js';
import { getOrder, listOrders, saveOrder, setStatus } from './orders.js';
import { moveCard } from './trello.js';
import { httpError } from '../autoreply/http.js';

const DAY = 864e5;
export const REFUND_AFTER_DAYS = 21;
export const REMIND_BUSINESS_DAYS = 2;

const code = () => `SLOTH-${randomBytes(4).toString('hex').toUpperCase()}`;
const firstName = (order) => (order.contactName ? ` ${order.contactName.split(' ')[0]}` : '');

/** The next package and the credit it gets, or null when there is no next package. */
export function creditFor(order) {
  const pkg = findPackage(order.sku);
  const next = pkg?.next ? findPackage(pkg.next) : null;
  if (!pkg || !next) return null;
  return { from: pkg, next, usd: pkg.usd };
}

/** Creates the one-time credit code. Live next package: a Stripe promotion code limited to its product. */
export async function createCredit(order, { now = Date.now(), priceIdFor = (sku) => priceId('usd', sku) } = {}) {
  const credit = creditFor(order);
  if (!credit) return null;
  const expiresAt = now + catalog.creditDays * DAY;
  const result = { code: code(), usd: credit.usd, next: credit.next.sku, expiresAt: new Date(expiresAt).toISOString(), stripe: false };
  if (credit.next.live) {
    const s = stripe();
    const price = await s.prices.retrieve(priceIdFor(credit.next.sku));
    const coupon = await s.coupons.create({
      name: `Credit from your ${credit.from.name}`,
      amount_off: credit.usd * 100,
      currency: 'usd',
      duration: 'once',
      max_redemptions: 1,
      redeem_by: Math.floor(expiresAt / 1000),
      applies_to: { products: [typeof price.product === 'string' ? price.product : price.product.id] },
      metadata: { offer: 'services', order: order.id, from: credit.from.sku, to: credit.next.sku },
    });
    await s.promotionCodes.create({ coupon: coupon.id, code: result.code, max_redemptions: 1, expires_at: Math.floor(expiresAt / 1000), metadata: { order: order.id } });
    Object.assign(result, { stripe: true, couponId: coupon.id });
  }
  return result;
}

export function deliveryEmail(order, { link, note } = {}) {
  const c = order.credit;
  const next = c ? findPackage(c.next) : null;
  const lines = [
    `Hi${firstName(order)},`,
    `Your ${order.packageName} is ready.`,
    ...(link ? [{ link, label: 'Open your delivery' }] : []),
    ...(note ? [note] : []),
  ];
  if (c && next) {
    lines.push(
      `Want to go further? Your US$${c.usd.toLocaleString('en-US')} fee is credited toward the ${next.name} until ${longDate(c.expiresAt.slice(0, 10))}.`,
      next.live
        ? `Enter code ${c.code} at checkout. It works once, for the ${next.name} only.`
        : `Quote code ${c.code} when you book the ${next.name} and I take it off your invoice.`,
      { link: next.live ? `${siteUrl()}${packagePath(next.sku)}` : `${siteUrl()}/contact/?engagement=${next.sku}#enquiry`, label: `See the ${next.name}` },
    );
  }
  lines.push('Questions about anything in it? Reply to this email and it comes straight to me.', 'Guillaume Rémi Couture', 'Strategic Sloth');
  return { subject: `Delivered: your ${order.packageName}`, ...render(lines) };
}

/** Marks an order delivered, creates its credit, emails the buyer and moves the Trello card. Safe to call twice. */
export async function deliver(id, { link = '', note = '', now = Date.now(), priceIdFor = undefined } = {}) {
  const order = await getOrder(id);
  if (!order) throw httpError(404, 'order_not_found');
  if (order.status === 'refunded') throw httpError(409, 'order_refunded');
  if (order.status === 'delivered') return order;
  if (link && !/^https:\/\//.test(link)) throw httpError(422, 'link_must_be_https');
  order.deliveryLink = link;
  order.deliveredAt = new Date(now).toISOString();
  if (!order.credit) {
    try {
      order.credit = await createCredit(order, { now, priceIdFor });
    } catch (error) {
      order.flags.creditError = error.message;
      console.error('[services] credit', error);
    }
  }
  setStatus(order, 'delivered', 'admin');
  await saveOrder(order);
  await emailBuyer(order, deliveryEmail(order, { link, note }));
  await moveCard(order, 'TRELLO_LIST_DELIVERED').catch((e) => console.error('[services] trello', e));
  await emailOwner('Delivered', order, order.flags.creditError ? `Credit code failed: ${order.flags.creditError}. Send one by hand.` : `Credit code ${order.credit?.code ?? 'none'}.`);
  return order;
}

export function reminderEmail(order) {
  return {
    subject: `Your ${order.packageName} starts ${longDate(order.start)}: intake needed`,
    ...render([
      `Hi${firstName(order)},`,
      `I start your ${order.packageName} on ${longDate(order.start)}. I still need your intake form to begin. It takes about 10 minutes.`,
      { link: intakeUrl(order), label: 'Open my intake form' },
      'If it is not in by the start date, the work moves to my next open slot and your delivery date moves with it.',
    ]),
  };
}

export function movedEmail(order) {
  return {
    subject: `New dates for your ${order.packageName}`,
    ...render([
      `Hi${firstName(order)},`,
      `Your intake was not in by the start date, so I moved your ${order.packageName} to my next open slot.`,
      `New start: ${longDate(order.start)}. Delivery by ${longDate(order.delivery)}.`,
      { link: intakeUrl(order), label: 'Send my intake' },
      `If the intake is still missing ${REFUND_AFTER_DAYS} days after your payment, I refund you in full. Reply to this email if you need more time.`,
    ]),
  };
}

export function refundedEmail(order) {
  return {
    subject: `Refunded: your ${order.packageName}`,
    ...render([
      `Hi${firstName(order)},`,
      `I did not receive your intake within ${REFUND_AFTER_DAYS} days of payment, so I refunded your ${order.packageName} in full. The refund shows on your card in 5 to 10 business days.`,
      'If you still want the work, you are welcome to book again any time.',
    ]),
  };
}

/** One pass of the daily job. Returns what it did, for the log and the tests. */
export async function runDaily({ now = Date.now() } = {}) {
  const day = today(now);
  const done = { reminded: [], moved: [], refunded: [], errors: [] };
  for (const order of await listOrders()) {
    if (order.status !== 'paid') continue;
    try {
      const ageDays = (now - Date.parse(order.createdAt)) / DAY;
      if (ageDays >= REFUND_AFTER_DAYS) {
        if (order.paymentIntentId) await stripe().refunds.create({ payment_intent: order.paymentIntentId, metadata: { reason: 'intake_missing', order: order.id } });
        await release({ orderId: order.id }, { now });
        setStatus(order, 'refunded', 'daily');
        await saveOrder(order);
        await emailBuyer(order, refundedEmail(order));
        await emailOwner('Refunded: intake missing after 21 days', order);
        done.refunded.push(order.id);
        continue;
      }
      if (day >= order.start) {
        const pkg = findPackage(order.sku);
        await release({ orderId: order.id }, { now });
        // Start no earlier than the next business day. Pass the real time as `now`: a shifted clock would treat
        // other buyers' checkout holds as expired and drop them from the schedule.
        const job = await commit(null, pkg, order.id, { now, notBefore: now + DAY });
        order.history.push({ at: new Date(now).toISOString(), moved: { from: order.start, to: job.start }, by: 'daily' });
        order.start = job.start;
        order.delivery = job.delivery;
        order.flags.reminded = null;
        await saveOrder(order);
        await emailBuyer(order, movedEmail(order));
        await emailOwner('Moved: intake not in by the start date', order);
        done.moved.push(order.id);
        continue;
      }
      if (order.flags.reminded !== order.start && businessDaysBetween(day, order.start) <= REMIND_BUSINESS_DAYS) {
        order.flags.reminded = order.start;
        await saveOrder(order);
        await emailBuyer(order, reminderEmail(order));
        done.reminded.push(order.id);
      }
    } catch (error) {
      console.error('[services] daily', order.id, error);
      done.errors.push({ id: order.id, error: error.message });
    }
  }
  await store.setJSON('daily:last', { at: new Date(now).toISOString(), ...done });
  return done;
}

