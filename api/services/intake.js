// GET /api/services/intake?session_id=cs_...   the buyer's order, dates and saved answers
// PUT /api/services/intake  { session_id, data, submit? }   saves answers; submit completes the intake
import { emailBuyer, emailOwner, intakeReceivedEmail } from '../../server/services/email.js';
import { cleanIntake } from '../../server/services/intake.js';
import { orderForSession, publicOrder, saveOrder, setStatus } from '../../server/services/orders.js';
import { cardIntakeDone } from '../../server/services/trello.js';
import { fail, httpError, json, preflight, readBody, sessionIdFrom } from '../../server/autoreply/http.js';

export const OPTIONS = preflight;

export async function GET(request) {
  try {
    const id = sessionIdFrom(new URL(request.url).searchParams.get('session_id'));
    return json(request, publicOrder(await orderForSession(id)));
  } catch (error) {
    return fail(request, error);
  }
}

export async function PUT(request) {
  try {
    const body = await readBody(request, 60_000);
    const order = await orderForSession(sessionIdFrom(body.session_id));
    if (order.status === 'refunded') throw httpError(409, 'not_editable_refunded');
    // A delivered order is finished: editing the intake would move it back to intake_complete and its card to Ready.
    if (order.status === 'delivered') throw httpError(409, 'not_editable_delivered');
    const submit = Boolean(body.submit);
    order.intake = cleanIntake(order.sku, body.data, { complete: submit });
    if (order.intake.company && !order.company) order.company = order.intake.company;

    if (submit) {
      const first = order.status !== 'intake_complete';
      order.submittedAt = new Date().toISOString();
      setStatus(order, 'intake_complete', 'buyer');
      await saveOrder(order);
      await cardIntakeDone(order).catch((e) => console.error('[services] trello intake', e));
      await Promise.all([
        emailOwner(first ? 'Intake complete' : 'Intake updated', order),
        first ? emailBuyer(order, intakeReceivedEmail(order)) : null,
      ]);
    } else {
      await saveOrder(order);
    }
    return json(request, publicOrder(order));
  } catch (error) {
    if (error?.code === 'missing_fields') return json(request, { error: 'missing_fields', fields: error.fields }, 422);
    return fail(request, error);
  }
}
