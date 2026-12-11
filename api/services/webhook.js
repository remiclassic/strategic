// POST /api/services/webhook  (Stripe, signed with STRIPE_WEBHOOK_SECRET_SERVICES)
// A separate endpoint from the auto-reply one, with its own secret. Subscribe it to:
// checkout.session.completed, checkout.session.expired, charge.refunded.
// Handles metadata.offer = services (packages) and course (the GAME UX course); the auto-reply webhook ignores
// these and this one ignores those.
import { OFFER, env, stripe } from '../../server/services/config.js';
import { release } from '../../server/services/schedule.js';
import { handlePaid, handleRefund } from '../../server/services/orders.js';
import { COURSE_OFFER, handleCoursePaid, handleCourseRefund } from '../../server/services/course.js';

export async function POST(request) {
  const secret = env('STRIPE_WEBHOOK_SECRET_SERVICES');
  if (!secret) return new Response('webhook not configured', { status: 500 });
  const raw = await request.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, request.headers.get('stripe-signature') ?? '', secret);
  } catch (error) {
    return new Response(`invalid signature: ${error.message}`, { status: 400 });
  }

  const object = event.data.object;
  try {
    switch (event.type) {
      case 'checkout.session.completed':
        if (object.metadata?.offer === OFFER && object.payment_status === 'paid') await handlePaid(object);
        if (object.metadata?.offer === COURSE_OFFER && object.payment_status === 'paid') await handleCoursePaid(object);
        break;
      case 'checkout.session.expired':
        if (object.metadata?.offer === OFFER && object.metadata.hold_id) await release({ holdId: object.metadata.hold_id });
        break;
      case 'charge.refunded':
        // Charges carry no session metadata; the order is found by its payment intent.
        if (!(await handleCourseRefund(object))) await handleRefund(object);
        break;
    }
  } catch (error) {
    console.error('[services] webhook', event.type, error);
    return new Response('handler error', { status: 500 }); // Stripe retries; every step is safe to repeat.
  }
  return new Response('ok');
}
