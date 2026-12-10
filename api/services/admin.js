// GET  /api/services/admin                       all orders, newest first, plus the last daily run (Bearer ADMIN_PASSWORD)
// POST /api/services/admin  { id, action: 'deliver', link, note }   marks delivered, sends the delivery email and credit code
import { checkAdmin, fail, json, preflight, readBody, httpError } from '../../server/autoreply/http.js';
import { store } from '../../server/services/config.js';
import { deliver } from '../../server/services/delivery.js';
import { listOrders } from '../../server/services/orders.js';

export const OPTIONS = preflight;

export async function GET(request) {
  try {
    checkAdmin(request);
    const orders = (await listOrders()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return json(request, { orders, daily: await store.getJSON('daily:last') });
  } catch (error) {
    return fail(request, error);
  }
}

export async function POST(request) {
  try {
    checkAdmin(request);
    const body = await readBody(request, 10_000);
    if (body.action !== 'deliver') throw httpError(400, 'unknown_action');
    const order = await deliver(String(body.id ?? ''), { link: String(body.link ?? '').trim(), note: String(body.note ?? '').trim().slice(0, 2000) });
    return json(request, { order });
  } catch (error) {
    return fail(request, error);
  }
}
