// POST /api/services/course-checkout  (form or JSON: edition)
// Opens a Stripe Checkout Session for one edition of the GAME UX course and redirects to it.
// The price comes from the server-side edition list, so a visitor cannot change it.
import { stripe } from '../../server/services/config.js';
import { buildCourseSessionParams, findEdition } from '../../server/services/course.js';
import { fail, httpError, json, preflight, readBody } from '../../server/autoreply/http.js';

export const OPTIONS = preflight;

export async function POST(request) {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  try {
    const body = await readBody(request, 2_000);
    const edition = findEdition(String(body.edition ?? ''));
    if (!edition) throw httpError(400, 'invalid_edition');
    const session = await stripe().checkout.sessions.create(buildCourseSessionParams(edition));
    return wantsJson ? json(request, { url: session.url }) : Response.redirect(session.url, 303);
  } catch (error) {
    return fail(request, error);
  }
}
