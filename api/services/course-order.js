// GET /api/services/course-order?session_id=cs_...   the buyer's edition and the files it includes
import { courseOrderForSession, publicCourseOrder } from '../../server/services/course.js';
import { fail, json, preflight, sessionIdFrom } from '../../server/autoreply/http.js';

export const OPTIONS = preflight;

export async function GET(request) {
  try {
    const id = sessionIdFrom(new URL(request.url).searchParams.get('session_id'));
    return json(request, publicCourseOrder(await courseOrderForSession(id)));
  } catch (error) {
    return fail(request, error);
  }
}
