// Browser side of the services store: live start dates, the Buy form and the waitlist form.
// Markup contract:
//   [data-store-api]                     on <body> or any ancestor: the API origin (may be empty)
//   [data-avail="<sku>"]                 text filled with the next start and delivery dates
//   form[data-buy="<sku>"]               the Buy form (business + terms checkboxes)
//   form[data-waitlist="<sku>"]          hidden until the package is full
//   [data-buy-status]                    inside a form: status messages
import { trackStudioEvent } from './studio-tracking';

type Slot = { available: boolean; reason?: string; start?: string; delivery?: string };

const api = (document.querySelector<HTMLElement>('[data-store-api]')?.dataset.storeApi ?? '').replace(/\/$/, '');

export const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

const errorText: Record<string, string> = {
  sold_out: 'That slot was just taken and the schedule is now full. Join the waitlist below and I will email you when a slot opens.',
  terms_required: 'Please confirm the two boxes above.',
  price_not_configured: 'Checkout is not switched on for this package yet. Please use the contact form.',
  stripe_not_configured: 'Checkout is not switched on yet. Please use the contact form.',
};

function showWaitlist(sku: string) {
  document.querySelectorAll<HTMLFormElement>(`form[data-buy="${sku}"]`).forEach((f) => (f.hidden = true));
  document.querySelectorAll<HTMLFormElement>(`form[data-waitlist="${sku}"]`).forEach((f) => (f.hidden = false));
}

async function loadAvailability() {
  const targets = document.querySelectorAll<HTMLElement>('[data-avail]');
  if (!targets.length) return;
  if (!api) {
    targets.forEach((el) => (el.textContent = 'Start date confirmed at checkout.'));
    return;
  }
  try {
    const res = await fetch(`${api}/api/services/availability`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    const { packages } = (await res.json()) as { packages: Record<string, Slot> };
    targets.forEach((el) => {
      const sku = el.dataset.avail!;
      const slot = packages[sku];
      if (!slot) return;
      if (slot.available && slot.start && slot.delivery) {
        el.textContent = `Next start ${longDate(slot.start)}, delivery by ${longDate(slot.delivery)}.`;
      } else if (slot.reason === 'paused') {
        el.textContent = 'The store is paused for now. Join the waitlist and I will email you when it reopens.';
        showWaitlist(sku);
      } else if (slot.reason === 'full') {
        el.textContent = slot.start ? `Fully booked until about ${longDate(slot.start)}. Join the waitlist.` : 'Fully booked. Join the waitlist.';
        showWaitlist(sku);
      }
    });
  } catch {
    targets.forEach((el) => (el.textContent = 'Start date confirmed at checkout.'));
  }
}

function wireBuy(form: HTMLFormElement) {
  const sku = form.dataset.buy!;
  const status = form.querySelector<HTMLElement>('[data-buy-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || button?.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    if (button) button.disabled = true;
    if (status) status.textContent = 'Holding your slot and opening secure checkout…';
    trackStudioEvent('begin_checkout', { location: 'store', package: sku });
    try {
      const res = await fetch(`${api}/api/services/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...data, sku, business: Boolean(data.business), terms: Boolean(data.terms) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) {
        if (body.error === 'sold_out') showWaitlist(sku);
        throw new Error(body.error ?? 'checkout_failed');
      }
      location.href = body.url;
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (status) status.textContent = errorText[code] ?? 'Checkout could not open. Please try again, or use the contact form and I will send you a payment link.';
      if (button) button.disabled = false;
    }
  });
}

function wireWaitlist(form: HTMLFormElement) {
  const sku = form.dataset.waitlist!;
  const status = form.querySelector<HTMLElement>('[data-buy-status]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const email = String(new FormData(form).get('email') ?? '');
    try {
      const res = await fetch(`${api}/api/services/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sku, email }),
      });
      if (!res.ok) throw new Error();
      if (status) status.textContent = 'You are on the list. I will email you when a slot opens.';
      form.reset();
    } catch {
      if (status) status.textContent = 'That did not go through. Please try again or use the contact form.';
    }
  });
}

loadAvailability();
document.querySelectorAll<HTMLFormElement>('form[data-buy]').forEach(wireBuy);
document.querySelectorAll<HTMLFormElement>('form[data-waitlist]').forEach(wireWaitlist);
