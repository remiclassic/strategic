// Trello cards for paid orders. Needs TRELLO_KEY, TRELLO_TOKEN and the list ids TRELLO_LIST_WAITING (Waiting for
// intake) and TRELLO_LIST_READY (Ready). Without them, cards are skipped and the owner email says so.
// Redis and the owner email stay the record: a failed call never loses an order.
import { env, siteUrl, intakePath } from './config.js';

export const trelloConfigured = () => Boolean(env('TRELLO_KEY') && env('TRELLO_TOKEN') && env('TRELLO_LIST_WAITING'));

async function call(method, path, params) {
  const query = new URLSearchParams({ key: env('TRELLO_KEY'), token: env('TRELLO_TOKEN'), ...params });
  const res = await fetch(`https://api.trello.com/1${path}?${query}`, { method });
  if (!res.ok) throw new Error(`Trello ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const money = (o) => (o.amountTotal == null ? '' : `${(o.amountTotal / 100).toFixed(2)} ${o.currency}`);

export function cardText(order) {
  const lines = [
    `**Buyer:** ${order.contactName || '-'} <${order.email}>`,
    `**Company:** ${order.company || '-'}`,
    `**Package:** ${order.packageName}`,
    `**Paid:** ${money(order)}${order.country ? ` (billing country ${order.country})` : ''}`,
    `**Start:** ${order.start}   **Delivery:** ${order.delivery}`,
    `**Intake:** ${siteUrl()}${intakePath}?session_id=${order.id}`,
    `**Stripe:** https://dashboard.stripe.com/${order.id.startsWith('cs_test_') ? 'test/' : ''}checkout/sessions/${order.id}`,
  ];
  if (order.intake && Object.keys(order.intake).length) {
    lines.push('', '---', '**Intake answers**', ...Object.entries(order.intake).map(([k, v]) => `- **${k}:** ${v}`));
  }
  return lines.join('\n');
}

/** Creates the card in Waiting for intake. Returns the card id. */
export async function createCard(order) {
  const card = await call('POST', '/cards', {
    idList: env('TRELLO_LIST_WAITING'),
    name: `${order.packageName}, ${order.company || order.contactName || order.email}, due ${order.delivery}`,
    desc: cardText(order),
    due: `${order.delivery}T21:00:00.000Z`,
    pos: 'bottom',
  });
  return card.id;
}

/** Adds the intake answers and moves the card to Ready. */
export async function cardIntakeDone(order) {
  if (!order.trelloCardId) return;
  const params = { desc: cardText(order) };
  if (env('TRELLO_LIST_READY')) params.idList = env('TRELLO_LIST_READY');
  await call('PUT', `/cards/${order.trelloCardId}`, params);
}

/** Moves the order's card to the list named by an env var (e.g. TRELLO_LIST_DELIVERED). No-op when unset. */
export async function moveCard(order, listEnv) {
  if (!order.trelloCardId || !trelloConfigured() || !env(listEnv)) return;
  await call('PUT', `/cards/${order.trelloCardId}`, { idList: env(listEnv), dueComplete: listEnv === 'TRELLO_LIST_DELIVERED' ? 'true' : 'false' });
}
