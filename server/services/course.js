// The GAME UX course: a digital product sold through the same Stripe account, webhook and order store as the
// services packages. Orders are keyed by Stripe Checkout Session id, which doubles as the buyer's download key.
// The files live in a private Vercel Blob store and are only streamed to paid, unrefunded orders.
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { sendEmail } from '../autoreply/email.js';
import { httpError } from '../autoreply/http.js';
import { scoped } from '../autoreply/store.js';
import { env, siteUrl, stripe } from './config.js';
import { render } from './email.js';

export const COURSE_OFFER = 'course';
export const COURSE_NAME = 'GAME UX: Beyond the Screen';
export const coursePath = '/game-ux-course/';
export const downloadPath = '/game-ux-course/download/';
export const courseStore = scoped('course:');

/** Blob pathname prefix. Bump the version folder when the files are rebuilt and re-uploaded. */
const PREFIX = 'game-ux/v1/';

/** Every deliverable. `name` is the filename the buyer gets and the blob pathname under PREFIX. */
export const FILES = {
  readme: { label: 'Read me first', type: 'text/plain; charset=utf-8' }, // name depends on the edition
  masterclass: { name: 'GAME-UX-Beyond-the-Screen.pdf', label: 'The masterclass (247 pages)', type: 'application/pdf' },
  workbook: { name: 'GAME-UX-Student-Workbook.pdf', label: 'Student workbook', type: 'application/pdf' },
  challenges: { name: 'GAME-UX-Challenge-Files.pdf', label: '12 challenge files', type: 'application/pdf' },
  solutions: { name: 'GAME-UX-Challenge-Solutions.pdf', label: 'Challenge solutions', type: 'application/pdf' },
  tools: { name: 'GAME-UX-Professional-Tools.zip', label: 'Professional tools: audit toolkit, spreadsheet, worksheets, flow library', type: 'application/zip' },
  flows: { name: 'GAME-UX-Flow-Images.zip', label: 'Flow library images', type: 'application/zip' },
};

const BASE = ['readme', 'masterclass', 'workbook', 'challenges', 'solutions'];
const PRO = [...BASE, 'tools', 'flows'];

/**
 * Amounts live here, on the server, so a visitor cannot change them. Checkout builds the line item from this
 * list, so no Stripe product has to exist first. To sell from a catalog price instead (for Stripe reporting),
 * set STRIPE_PRICE_USD_GAME_UX_<EDITION> to its id.
 */
export const EDITIONS = {
  essential: { name: 'Essential', usd: 49, files: BASE, blurb: 'The illustrated masterclass, student workbook, 12 challenge files and worked solutions. PDF downloads, single-reader licence.' },
  professional: { name: 'Professional', usd: 99, files: PRO, blurb: 'Everything in Essential plus the UX Audit Toolkit, audit spreadsheet, SLOTH worksheets and Player Flow Library. Single-reader licence.' },
  studio: { name: 'Studio', usd: 399, files: PRO, blurb: 'Everything in Professional, with a team licence for up to 10 people in one organization.' },
};

export const findEdition = (id) => (Object.hasOwn(EDITIONS, id) ? { id, ...EDITIONS[id] } : null);

/** Stripe tax code for a downloaded digital book with permanent rights. */
const TAX_CODE = 'txcd_10302000';

/** Pure: a catalog price when one is configured, otherwise the price built from the edition list. */
export function courseLineItem(edition) {
  const price = env(`STRIPE_PRICE_USD_GAME_UX_${edition.id.toUpperCase()}`);
  if (price) return { price, quantity: 1 };
  return {
    quantity: 1,
    price_data: {
      currency: 'usd',
      unit_amount: edition.usd * 100,
      tax_behavior: 'exclusive',
      product_data: { name: `${COURSE_NAME} (${edition.name} edition)`, description: edition.blurb, tax_code: TAX_CODE, metadata: { offer: COURSE_OFFER, edition: edition.id } },
    },
  };
}

export const fileName = (key, editionId) => (key === 'readme' ? `READ-ME-FIRST-${EDITIONS[editionId].name}.txt` : FILES[key].name);

/** Pure: the Stripe Checkout params for an edition. Exported for tests. */
export function buildCourseSessionParams(edition) {
  const site = siteUrl();
  const metadata = { offer: COURSE_OFFER, edition: edition.id };
  return {
    mode: 'payment',
    line_items: [courseLineItem(edition)],
    allow_promotion_codes: true,
    automatic_tax: { enabled: env('STRIPE_AUTOMATIC_TAX', '1') === '1' },
    tax_id_collection: { enabled: true },
    billing_address_collection: 'required',
    customer_creation: 'always',
    custom_text: { submit: { message: 'Digital download. Your files are available right after payment and the link is emailed to you.' } },
    metadata,
    payment_intent_data: { metadata },
    success_url: `${site}${downloadPath}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}${coursePath}#editions`,
  };
}

// ---- Orders ----

export const getCourseOrder = (id) => courseStore.getJSON(`order:${id}`);
const saveCourseOrder = async (order) => {
  order.updatedAt = new Date().toISOString();
  await courseStore.setJSON(`order:${order.id}`, order);
  return order;
};
export async function listCourseOrders() {
  const ids = await courseStore.list('orders');
  return (await Promise.all(ids.map(getCourseOrder))).filter(Boolean);
}

const isPaid = (session) => session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
export const downloadUrl = (order) => `${siteUrl()}${downloadPath}?session_id=${encodeURIComponent(order.id)}`;

/** The delivery email. Exported for tests. */
export function deliveryEmail(order) {
  const first = order.contactName ? order.contactName.split(' ')[0] : '';
  const edition = EDITIONS[order.edition];
  return {
    subject: `Your download: ${COURSE_NAME} (${edition.name})`,
    ...render([
      `Hi${first ? ` ${first}` : ''},`,
      `Thank you for buying ${COURSE_NAME}, ${edition.name} edition. Your files are ready.`,
      { link: downloadUrl(order), label: 'Download my files' },
      `There are ${edition.files.length} files. Start with the read-me, then the masterclass.`,
      'Keep this email: the link is your access to the files, and it works again whenever you need them. Please do not share it.',
      'Your receipt comes separately from Stripe. If a download fails or anything is missing, reply to this email and it comes straight to me.',
      'Guillaume Rémi Couture',
      'Strategic Sloth',
    ]),
  };
}

/**
 * Creates the order for a paid session and emails the buyer and Rémi.
 * Safe to call more than once (webhook retries, the download page landing first): each step runs once.
 */
export async function handleCoursePaid(session, { now = Date.now() } = {}) {
  if (session.metadata?.offer !== COURSE_OFFER) throw httpError(400, 'wrong_offer');
  if (!isPaid(session)) throw httpError(409, 'not_paid');
  const edition = findEdition(session.metadata.edition);
  if (!edition) throw httpError(400, 'unknown_edition');

  const existing = await getCourseOrder(session.id);
  const order = existing ?? { id: session.id, createdAt: new Date(now).toISOString(), status: 'paid', edition: edition.id, flags: {}, downloads: 0 };
  order.email = session.customer_details?.email ?? order.email ?? '';
  order.contactName = session.customer_details?.name ?? order.contactName ?? '';
  order.country = session.customer_details?.address?.country ?? order.country ?? '';
  order.currency = (session.currency ?? '').toUpperCase();
  order.amountTotal = session.amount_total ?? order.amountTotal ?? null;
  order.paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? order.paymentIntentId ?? null;
  if (!existing) await courseStore.index('orders', order.id, now);
  await saveCourseOrder(order);

  if (!order.flags.paidEmails) {
    order.flags.paidEmails = true;
    await saveCourseOrder(order);
    const amount = order.amountTotal == null ? '' : ` for ${order.currency} ${(order.amountTotal / 100).toFixed(2)}`;
    await Promise.all([
      sendEmail({ to: order.email, replyTo: env('NOTIFY_EMAIL'), from: env('RESEND_FROM_SERVICES'), ...deliveryEmail(order) }),
      sendEmail({
        to: env('NOTIFY_EMAIL'),
        replyTo: order.email || undefined,
        subject: `[Course] New sale: ${edition.name} edition${amount}`,
        text: `${COURSE_NAME}, ${edition.name} edition${amount}.\nBuyer: ${order.contactName} <${order.email}>, ${order.country}\nTheir download page: ${downloadUrl(order)}\nStripe session: ${order.id}`,
      }),
    ]);
  }
  return order;
}

/** Looks up an order, falling back to Stripe when the webhook has not landed yet. */
export async function courseOrderForSession(sessionId) {
  const existing = await getCourseOrder(sessionId);
  if (existing) return existing;
  const session = await stripe().checkout.sessions.retrieve(sessionId).catch(() => null);
  if (!session || session.status !== 'complete' || session.metadata?.offer !== COURSE_OFFER || !isPaid(session)) throw httpError(404, 'order_not_found');
  return handleCoursePaid(session);
}

/** A full refund closes the downloads. Returns the order when the charge belonged to a course order. */
export async function handleCourseRefund(charge) {
  const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!pi || !charge.refunded) return null;
  const order = (await listCourseOrders()).find((o) => o.paymentIntentId === pi);
  if (!order || order.status === 'refunded') return order ?? null;
  order.status = 'refunded';
  await saveCourseOrder(order);
  await sendEmail({ to: env('NOTIFY_EMAIL'), subject: `[Course] Order refunded, downloads closed: ${order.email}`, text: `Stripe session: ${order.id}` });
  return order;
}

/** What the download page shows. No Stripe ids beyond the key the buyer already holds. */
export function publicCourseOrder(order) {
  const edition = EDITIONS[order.edition];
  return {
    status: order.status,
    edition: order.edition,
    editionName: edition.name,
    email: order.email,
    files: order.status === 'refunded' ? [] : edition.files.map((key) => ({ key, label: FILES[key].label, name: fileName(key, order.edition) })),
  };
}

// ---- Files ----

/** Throws unless this order may download this file. */
export function assertCanDownload(order, key) {
  if (order.status === 'refunded') throw httpError(403, 'order_refunded');
  if (!Object.hasOwn(FILES, key) || !EDITIONS[order.edition].files.includes(key)) throw httpError(404, 'file_not_found');
}

/**
 * Opens a deliverable as a web stream. Production reads the private Blob store; local development can read a
 * folder instead (COURSE_FILES_DIR), so the flow can be tested without Blob.
 */
export async function openFile(key, editionId) {
  const name = fileName(key, editionId);
  const dir = env('COURSE_FILES_DIR');
  if (dir && !process.env.VERCEL) {
    const file = path.join(dir, name);
    if (!existsSync(file)) throw httpError(404, 'file_missing');
    return { name, type: FILES[key].type, size: statSync(file).size, stream: Readable.toWeb(createReadStream(file)) };
  }
  const { get } = await import('@vercel/blob');
  const result = await get(PREFIX + name, { access: 'private' });
  if (!result || result.statusCode !== 200) throw httpError(404, 'file_missing');
  return { name, type: FILES[key].type, size: result.blob.size, stream: result.stream };
}

export const blobPath = (key, editionId) => PREFIX + fileName(key, editionId);
