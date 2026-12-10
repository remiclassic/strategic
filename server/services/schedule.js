// One schedule for every package. Jobs run one after another at the daily package hours; there is no shared hour
// pool and no per-package cap. Dates are 'YYYY-MM-DD' business days in Montreal time.
//
// Hold: creating a Checkout Session appends a held job that expires with the session.
// Commit: payment turns the hold into a committed job; its dates never move later for that buyer.
// Release: an expired session or a refund removes the job, so new buyers get earlier dates.
// Every change runs inside a short Redis lock, so two buyers never get the same slot.
import { randomUUID } from 'node:crypto';
import { catalog, settings as currentSettings, store } from './config.js';

const DAY = 864e5;
const TZ = 'America/Toronto';

/** Today's date in Montreal as YYYY-MM-DD. */
export const today = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA', { timeZone: TZ });

const toTime = (iso) => Date.parse(`${iso}T12:00:00Z`);
const toIso = (t) => new Date(t).toISOString().slice(0, 10);
// Weekends and the catalog's closed days (holidays, days off) are not business days.
const closedDays = new Set(catalog.closed ?? []);
const weekend = (t) => [0, 6].includes(new Date(t).getUTCDay()) || closedDays.has(toIso(t));

/** Moves forward n business days (n = 0 returns the day itself, moved off a weekend). */
export function addBusinessDays(iso, n) {
  let t = toTime(iso);
  while (weekend(t)) t += DAY;
  for (let i = 0; i < n; i++) {
    t += DAY;
    while (weekend(t)) t += DAY;
  }
  return toIso(t);
}

export const nextBusinessDay = (iso) => {
  let t = toTime(iso) + DAY;
  while (weekend(t)) t += DAY;
  return toIso(t);
};

/** Business days after `from`, up to and including `to`. */
export function businessDaysBetween(from, to) {
  let n = 0;
  for (let t = toTime(from) + DAY; t <= toTime(to); t += DAY) if (!weekend(t)) n++;
  return n;
}

/** Package hours per business day after retainers and queue subscribers take theirs. */
export function dailyHours(s = currentSettings(), queueSubscribers = 0) {
  const base = s.hoursPerWeek / 5;
  const afterRetainer = s.retainer === 'full' ? 0 : s.retainer === 'half' ? base / 2 : base;
  return Math.max(0, afterRetainer - queueSubscribers * (8 / 5));
}

const active = (jobs, now) => jobs.filter((j) => j.status === 'committed' || (j.status === 'held' && j.expiresAt > now));

/** The slot the next buyer of `pkg` would get. */
export function nextSlot(jobs, pkg, { now = Date.now(), notBefore = now, daily = dailyHours() } = {}) {
  const day = today(Math.max(now, notBefore));
  const ends = active(jobs, now).map((j) => j.end);
  const cursor = ends.reduce((a, b) => (b > a ? b : a), day);
  const start = nextBusinessDay(cursor);
  const workDays = Math.max(1, Math.ceil(pkg.loadHours / Math.max(daily, 0.01)));
  const end = addBusinessDays(start, workDays - 1);
  const due = addBusinessDays(start, pkg.turnaroundDays - 1);
  return { start, end, delivery: due > end ? due : end };
}

/** What a package page shows: the next start and delivery dates, or the waitlist. */
export function availability(jobs, pkg, { now = Date.now(), s = currentSettings(), queueSubscribers = 0 } = {}) {
  const daily = dailyHours(s, queueSubscribers);
  if (!pkg.live) return { available: false, reason: 'not_live' };
  if (s.paused) return { available: false, reason: 'paused' };
  if (daily < 1) return { available: false, reason: 'full' };
  const slot = nextSlot(jobs, pkg, { now, daily });
  if (businessDaysBetween(today(now), slot.start) > catalog.waitlistAfterBusinessDays) return { available: false, reason: 'full', ...slot };
  return { available: true, ...slot };
}

// ---- persisted schedule -------------------------------------------------------------------------------------

const KEY = 'schedule';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withLock(fn) {
  for (let i = 0; i < 40; i++) {
    if (await store.claimOnce('lock:schedule', 10)) {
      try {
        return await fn();
      } finally {
        await store.del('lock:schedule');
      }
    }
    await sleep(150);
  }
  throw Object.assign(new Error('schedule_busy'), { status: 503, code: 'schedule_busy' });
}

/** Loads the jobs, dropping expired holds and jobs that ended more than 60 days ago. */
export async function loadJobs(now = Date.now()) {
  const cutoff = toIso(toTime(today(now)) - 60 * DAY);
  const jobs = (await store.getJSON(KEY))?.jobs ?? [];
  return jobs.filter((j) => (j.status === 'held' ? j.expiresAt > now : j.end >= cutoff));
}
const saveJobs = (jobs) => store.setJSON(KEY, { jobs });

/** Holds the next slot while the buyer is in Checkout. Throws 409 when the package is on the waitlist. */
export function hold(pkg, { now = Date.now() } = {}) {
  return withLock(async () => {
    const jobs = await loadJobs(now);
    const slot = availability(jobs, pkg, { now });
    if (!slot.available) throw Object.assign(new Error('sold_out'), { status: 409, code: 'sold_out' });
    const job = { id: randomUUID(), sku: pkg.sku, hours: pkg.loadHours, ...slot, status: 'held', expiresAt: now + catalog.holdMinutes * 60e3 };
    await saveJobs([...jobs, job]);
    return job;
  });
}

/**
 * Turns a hold into a committed job. If the hold is gone (it expired), the order still gets the next slot:
 * a paid order is never refused, it may only start later.
 */
export function commit(holdId, pkg, orderId, { now = Date.now(), notBefore = now } = {}) {
  return withLock(async () => {
    const jobs = await loadJobs(now);
    const existing = jobs.find((j) => j.orderId === orderId);
    if (existing) return existing;
    let job = jobs.find((j) => j.id === holdId && j.status === 'held');
    if (job) {
      job.status = 'committed';
      job.orderId = orderId;
      delete job.expiresAt;
    } else {
      job = { id: randomUUID(), sku: pkg.sku, hours: pkg.loadHours, ...nextSlot(jobs, pkg, { now, notBefore }), status: 'committed', orderId };
      jobs.push(job);
    }
    await saveJobs(jobs);
    return job;
  });
}

/** Removes a job by hold id or order id. */
export function release({ holdId, orderId }, { now = Date.now() } = {}) {
  return withLock(async () => {
    const jobs = await loadJobs(now);
    const left = jobs.filter((j) => !((holdId && j.id === holdId) || (orderId && j.orderId === orderId)));
    if (left.length !== jobs.length) await saveJobs(left);
    return jobs.length - left.length;
  });
}
