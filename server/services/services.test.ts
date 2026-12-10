// @vitest-environment node
import { rmSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addBusinessDays, availability, businessDaysBetween, commit, dailyHours, hold, loadJobs, nextSlot, release } from './schedule.js';
import { catalog, findPackage, store } from './config.js';
import { cleanIntake } from './intake.js';
import { confirmationEmail } from './email.js';
import { handlePaid, listOrders } from './orders.js';
import { buildSessionParams } from '../../api/services/checkout.js';
import { cleanEnquiry } from '../../api/services/contact.js';
import { EDITIONS, assertCanDownload, buildCourseSessionParams, deliveryEmail, fileName, findEdition, getCourseOrder, handleCoursePaid, handleCourseRefund, publicCourseOrder } from './course.js';

const file = `.data/test-services-${process.pid}.json`;
// Friday January 8, 2027, 10:00 in Montreal.
const NOW = Date.parse('2027-01-08T15:00:00Z');
const audit = findPackage('ui-ux-audit');
const review = findPackage('screen-review');
const kit = { ...findPackage('ui-kit-sprint'), live: true };
const s = { paused: false, retainer: 'none', hoursPerWeek: 20 };

beforeAll(() => {
  process.env.AUTOREPLY_DEV_STORE = file;
  for (const p of catalog.packages) process.env[`STRIPE_PRICE_USD_${p.sku.toUpperCase().replace(/-/g, '_')}`] = `price_usd_${p.sku}`;
});
beforeEach(async () => { await store.del('schedule'); });
afterAll(() => rmSync(file, { force: true }));

describe('business days', () => {
  it('skips weekends', () => {
    expect(addBusinessDays('2027-01-08', 1)).toBe('2027-01-11');
    expect(addBusinessDays('2027-01-09', 0)).toBe('2027-01-11');
    expect(businessDaysBetween('2027-01-08', '2027-01-15')).toBe(5);
  });
  it('retainers and queue subscribers take package hours', () => {
    expect(dailyHours(s)).toBe(4);
    expect(dailyHours({ ...s, retainer: 'half' })).toBe(2);
    expect(dailyHours({ ...s, retainer: 'full' })).toBe(0);
    expect(dailyHours(s, 1)).toBeCloseTo(2.4);
  });
});

describe('schedule', () => {
  it('an empty schedule starts the next business day; the audit delivers in 7 business days', () => {
    expect(nextSlot([], audit, { now: NOW, daily: 4 })).toEqual({ start: '2027-01-11', end: '2027-01-15', delivery: '2027-01-19' });
  });
  it('the 50 hour UI Kit Sprint fits (v1 capped open load at 40 hours)', () => {
    const slot = availability([], kit, { now: NOW, s });
    expect(slot.available).toBe(true);
    expect(slot.end <= slot.delivery).toBe(true);
  });
  it('jobs run one after another', () => {
    const jobs = [{ id: 'a', status: 'committed', start: '2027-01-11', end: '2027-01-15' }];
    expect(nextSlot(jobs, review, { now: NOW, daily: 4 }).start).toBe('2027-01-18');
  });
  it('expired holds are ignored', () => {
    const jobs = [{ id: 'a', status: 'held', start: '2027-01-11', end: '2027-01-29', expiresAt: NOW - 1 }];
    expect(nextSlot(jobs, review, { now: NOW, daily: 4 }).start).toBe('2027-01-11');
  });
  it('shows the waitlist past 15 business days, when paused, or under 1 hour a day', () => {
    const jobs = [{ id: 'a', status: 'committed', start: '2027-01-11', end: '2027-02-05' }];
    expect(availability(jobs, review, { now: NOW, s })).toMatchObject({ available: false, reason: 'full' });
    expect(availability([], review, { now: NOW, s: { ...s, paused: true } })).toMatchObject({ available: false, reason: 'paused' });
    expect(availability([], review, { now: NOW, s: { ...s, retainer: 'full' } })).toMatchObject({ available: false, reason: 'full' });
    expect(availability([], findPackage('flow-redesign'), { now: NOW, s })).toMatchObject({ available: false, reason: 'not_live' });
  });
  it('two buyers at once get different slots', async () => {
    const [a, b] = await Promise.all([hold(review, { now: NOW }), hold(review, { now: NOW })]);
    expect(a.start).not.toBe(b.start);
    expect((await loadJobs(NOW)).length).toBe(2);
  });
  it('commit keeps the held dates; release frees the slot', async () => {
    const h = await hold(audit, { now: NOW });
    const job = await commit(h.id, audit, 'cs_test_order1', { now: NOW + 60e3 });
    expect(job).toMatchObject({ start: h.start, delivery: h.delivery, status: 'committed' });
    expect(await commit(h.id, audit, 'cs_test_order1', { now: NOW + 120e3 })).toMatchObject({ id: job.id });
    expect(await release({ orderId: 'cs_test_order1' }, { now: NOW })).toBe(1);
    expect(await loadJobs(NOW)).toEqual([]);
  });
  it('a paid order whose hold expired still gets the next slot', async () => {
    const job = await commit('gone', review, 'cs_test_order2', { now: NOW });
    expect(job).toMatchObject({ status: 'committed', start: '2027-01-11' });
  });
});

describe('checkout session', () => {
  const job = { id: 'hold-1', start: '2027-01-11', delivery: '2027-01-19' };
  const build = () => buildSessionParams({ pkg: audit, currency: 'usd', job, now: NOW });
  it('is a one-off payment with payment-only settings and a 31 minute expiry', () => {
    const params = build();
    expect(params.mode).toBe('payment');
    expect(params.customer_creation).toBe('always');
    expect(params.invoice_creation.enabled).toBe(true);
    expect(params).not.toHaveProperty('subscription_data');
    expect(params.expires_at).toBe(Math.floor(NOW / 1000) + 31 * 60);
  });
  it('takes the price from the server and carries the hold', () => {
    const params = build();
    expect(params.line_items).toEqual([{ price: 'price_usd_ui-ux-audit', quantity: 1 }]);
    expect(params.metadata).toMatchObject({ offer: 'services', sku: 'ui-ux-audit', hold_id: 'hold-1' });
    expect(params.success_url).toContain('/packages/intake/?session_id={CHECKOUT_SESSION_ID}');
    expect(params.automatic_tax.enabled).toBe(true);
  });
});

describe('paid order', () => {
  const session = (holdId) => ({
    id: 'cs_test_paidorder000000001', status: 'complete', payment_status: 'paid', currency: 'usd', amount_total: 290000,
    metadata: { offer: 'services', sku: 'ui-ux-audit', hold_id: holdId },
    customer_details: { email: 'sam@example.com', name: 'Sam Lee', address: { country: 'US' } },
    custom_fields: [{ key: 'company', text: { value: 'Test Studio' } }], payment_intent: 'pi_test_1',
  });
  it('is created once with the held dates, however many times the webhook fires', async () => {
    const h = await hold(audit, { now: NOW });
    const first = await handlePaid(session(h.id), { now: NOW });
    const again = await handlePaid(session(h.id), { now: NOW });
    expect(first).toMatchObject({ status: 'paid', start: h.start, delivery: h.delivery, company: 'Test Studio', packageName: 'UI & UX Audit' });
    expect(again.start).toBe(first.start);
    expect((await listOrders()).filter((o) => o.id === first.id)).toHaveLength(1);
    expect((await loadJobs(NOW)).filter((j) => j.orderId === first.id)).toHaveLength(1);
  });
  it('confirmation email names the dates', () => {
    const email = confirmationEmail({ id: 'cs_test_x', packageName: 'UI & UX Audit', contactName: 'Sam Lee', start: '2027-01-11', delivery: '2027-01-19' });
    expect(email.subject).toBe('Your UI & UX Audit is booked');
    expect(email.text).toContain('Monday, January 11');
    expect(email.text).toContain('Tuesday, January 19');
    expect(email.text).toContain('Hi Sam,');
  });
});

describe('intake and contact', () => {
  it('keeps only known fields and requires the required ones on submit', () => {
    const clean = cleanIntake('ui-ux-audit', { name: ' Sam ', aiUse: 'nope', nda: 'on', evil: 'x' });
    expect(clean).toMatchObject({ name: 'Sam', aiUse: '', nda: true });
    expect(clean).not.toHaveProperty('evil');
    expect(clean).toHaveProperty('build');
    expect(() => cleanIntake('ui-ux-audit', { name: 'Sam' }, { complete: true })).toThrow('missing_fields');
  });
  it('checks an enquiry', () => {
    expect(cleanEnquiry({ name: 'A', email: 'a@b.co', message: 'Hi' })).toMatchObject({ budget: 'To discuss' });
    expect(() => cleanEnquiry({ name: 'A', email: 'nope', message: 'Hi' })).toThrow('invalid_enquiry');
  });
});

describe('closed days', () => {
  it('skips holidays such as Christmas Day', async () => {
    const { addBusinessDays, businessDaysBetween } = await import('./schedule.js');
    expect(addBusinessDays('2026-12-24', 1)).toBe('2026-12-28');
    expect(addBusinessDays('2026-12-25', 0)).toBe('2026-12-28');
    expect(businessDaysBetween('2026-12-23', '2026-12-28')).toBe(2);
  });
});

describe('checklist lead', () => {
  it('validates the email and keeps tips consent off unless ticked', async () => {
    const { cleanLead, checklistEmail } = await import('../../api/services/lead.js');
    expect(() => cleanLead({ email: 'nope' })).toThrow();
    expect(cleanLead({ email: 'a@b.co' }).tips).toBe(false);
    expect(cleanLead({ email: 'a@b.co', tips: true }).tips).toBe(true);
    expect(checklistEmail({ name: 'Sam' }, 'https://x/ux-checklist/full/').text).toContain('https://x/ux-checklist/full/');
  });
  it('sends the course chapter for the game-ux-course source', async () => {
    const { sampleEmail, SAMPLE_PATH } = await import('../../api/services/lead.js');
    const mail = sampleEmail({ name: 'Sam' }, `https://x${SAMPLE_PATH}`);
    expect(mail.subject).toContain('GAME UX');
    expect(mail.html).toContain(`https://x${SAMPLE_PATH}`);
  });
});

describe('delivery and the daily job', () => {
  const paid = async (id, sku = 'ui-ux-audit') => {
    const pkg = findPackage(sku);
    const h = await hold(pkg, { now: NOW });
    return handlePaid({
      id, status: 'complete', payment_status: 'paid', currency: 'usd', amount_total: pkg.usd * 100,
      metadata: { offer: 'services', sku, hold_id: h.id },
      customer_details: { email: 'sam@example.com', name: 'Sam Lee', address: { country: 'US' } }, custom_fields: [],
    }, { now: NOW });
  };

  it('delivers once, with a credit code toward the next package', async () => {
    const { deliver, deliveryEmail } = await import('./delivery.js');
    await paid('cs_test_deliver00000000001');
    const order = await deliver('cs_test_deliver00000000001', { link: 'https://example.com/report', now: NOW });
    expect(order.status).toBe('delivered');
    expect(order.credit).toMatchObject({ usd: 2900, next: 'flow-redesign', stripe: false });
    expect(order.credit.code).toMatch(/^SLOTH-[0-9A-F]{8}$/);
    const again = await deliver('cs_test_deliver00000000001', { now: NOW });
    expect(again.credit.code).toBe(order.credit.code);
    const email = deliveryEmail(order, { link: 'https://example.com/report' });
    expect(email.text).toContain(order.credit.code);
    expect(email.text).toContain('Flow Redesign');
    await expect(deliver('cs_test_deliver00000000001', { link: 'http://insecure' })).resolves.toBeTruthy();
  });

  it('reminds before the start, moves a late intake, refunds after 21 days', async () => {
    const { runDaily } = await import('./delivery.js');
    const { getOrder, saveOrder } = await import('./orders.js');
    const o = await paid('cs_test_daily0000000000001', 'screen-review');
    // Two business days before the start: one reminder, not two.
    const before = Date.parse(`${o.start}T15:00:00Z`) - 2 * 864e5;
    expect((await runDaily({ now: before })).reminded).toContain(o.id);
    expect((await runDaily({ now: before })).reminded).not.toContain(o.id);
    // On the start date with no intake: moved to a later slot.
    const onStart = Date.parse(`${o.start}T15:00:00Z`);
    expect((await runDaily({ now: onStart })).moved).toContain(o.id);
    const moved = await getOrder(o.id);
    expect(moved.start > o.start).toBe(true);
    // 21 days after payment: refunded and the slot released.
    moved.paymentIntentId = null;
    await saveOrder(moved);
    const late = NOW + 21 * 864e5;
    expect((await runDaily({ now: late })).refunded).toContain(o.id);
    expect((await getOrder(o.id)).status).toBe('refunded');
    expect((await loadJobs(late)).some((j) => j.orderId === o.id)).toBe(false);
  });

  it('moving a late intake keeps other buyers\' checkout holds', async () => {
    const { runDaily } = await import('./delivery.js');
    const o = await paid('cs_test_dailyhold00000000001', 'screen-review');
    const onStart = Date.parse(`${o.start}T15:00:00Z`);
    const other = await hold(review, { now: onStart }); // another buyer is in Checkout right now
    expect((await runDaily({ now: onStart })).moved).toContain(o.id);
    const jobs = await loadJobs(onStart);
    expect(jobs.some((j) => j.id === other.id && j.status === 'held')).toBe(true);
    const movedJob = jobs.find((j) => j.orderId === o.id);
    expect(movedJob.start > o.start).toBe(true);
    expect(movedJob.start > other.end).toBe(true);
  });

  it('a delivered order\'s intake can no longer be changed', async () => {
    const { deliver } = await import('./delivery.js');
    const { PUT } = await import('../../api/services/intake.js');
    await paid('cs_test_delivlock0000000001', 'screen-review');
    await deliver('cs_test_delivlock0000000001', { link: 'https://example.com/report', now: NOW });
    const res = await PUT(new Request('http://localhost/api/services/intake', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: 'cs_test_delivlock0000000001', data: {}, submit: true }),
    }));
    expect(res.status).toBe(409);
    expect((await listOrders()).find((x) => x.id === 'cs_test_delivlock0000000001').status).toBe('delivered');
  });
});

describe('GAME UX course', () => {
  const session = (edition: string, id = 'cs_test_course000000000001') => ({
    id, payment_status: 'paid', currency: 'usd', amount_total: 9900, payment_intent: `pi_${id}`,
    metadata: { offer: 'course', edition }, customer_details: { email: 'buyer@example.com', name: 'Ada Buyer', address: { country: 'US' } },
  });

  it('builds a checkout for the edition price, never a client amount', () => {
    const params = buildCourseSessionParams(findEdition('professional'));
    expect(params.line_items[0].price_data).toMatchObject({ currency: 'usd', unit_amount: 9900, tax_behavior: 'exclusive' });
    expect(params.line_items[0].price_data.product_data.name).toContain('Professional');
    process.env.STRIPE_PRICE_USD_GAME_UX_STUDIO = 'price_course_studio';
    expect(buildCourseSessionParams(findEdition('studio')).line_items).toEqual([{ price: 'price_course_studio', quantity: 1 }]);
    delete process.env.STRIPE_PRICE_USD_GAME_UX_STUDIO;
    expect(params.metadata).toEqual({ offer: 'course', edition: 'professional' });
    expect(params.success_url).toContain('/game-ux-course/download/?session_id={CHECKOUT_SESSION_ID}');
    expect(findEdition('free')).toBeNull();
    expect(findEdition('constructor')).toBeNull();
  });

  it('creates one order per paid session and lists only that edition\'s files', async () => {
    const order = await handleCoursePaid(session('essential'));
    await handleCoursePaid(session('essential')); // webhook retry
    expect((await getCourseOrder(order.id)).flags.paidEmails).toBe(true);
    const pub = publicCourseOrder(order);
    expect(pub.files.map((f) => f.key)).toEqual(['readme', 'masterclass', 'workbook', 'challenges', 'solutions']);
    expect(pub.files[0].name).toBe('READ-ME-FIRST-Essential.txt');
    expect(() => assertCanDownload(order, 'masterclass')).not.toThrow();
    expect(() => assertCanDownload(order, 'tools')).toThrow('file_not_found');
    expect(() => assertCanDownload(order, '__proto__')).toThrow('file_not_found');
    expect(fileName('readme', 'studio')).toBe('READ-ME-FIRST-Studio.txt');
  });

  it('refuses unpaid sessions and other offers', async () => {
    await expect(handleCoursePaid({ ...session('studio'), payment_status: 'unpaid' })).rejects.toThrow('not_paid');
    await expect(handleCoursePaid({ ...session('studio'), metadata: { offer: 'services', edition: 'studio' } })).rejects.toThrow('wrong_offer');
  });

  it('emails a link to the download page', async () => {
    const email = deliveryEmail(await handleCoursePaid(session('studio', 'cs_test_course000000000002')));
    expect(email.subject).toContain('Studio');
    expect(email.text).toContain('/game-ux-course/download/?session_id=cs_test_course000000000002');
    expect(email.text).toContain('7 files');
  });

  it('a full refund closes the downloads', async () => {
    const order = await handleCoursePaid(session('professional', 'cs_test_course000000000003'));
    expect(await handleCourseRefund({ payment_intent: 'pi_unknown', refunded: true })).toBeNull();
    const refunded = await handleCourseRefund({ payment_intent: order.paymentIntentId, refunded: true });
    expect(refunded.status).toBe('refunded');
    expect(publicCourseOrder(refunded).files).toEqual([]);
    expect(() => assertCanDownload(refunded, 'masterclass')).toThrow('order_refunded');
  });
});
