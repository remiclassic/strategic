// GET /api/services/course-download?session_id=cs_...&file=masterclass
// Streams one course file to the buyer. Only for a paid, unrefunded order, and only files in its edition.
import { assertCanDownload, courseOrderForSession, courseStore, openFile } from '../../server/services/course.js';
import { fail, httpError, sessionIdFrom } from '../../server/autoreply/http.js';

/** Generous for a real buyer on several devices; stops a leaked link from becoming a public mirror. */
const MAX_PER_DAY = 40;

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const id = sessionIdFrom(params.get('session_id'));
    const key = String(params.get('file') ?? '');
    const order = await courseOrderForSession(id);
    assertCanDownload(order, key);
    if ((await courseStore.hit(`dl:${id}`, 86_400)) > MAX_PER_DAY) throw httpError(429, 'too_many_downloads');

    const file = await openFile(key, order.edition);
    return new Response(file.stream, {
      headers: {
        'Content-Type': file.type,
        'Content-Disposition': `attachment; filename="${file.name}"`,
        ...(file.size ? { 'Content-Length': String(file.size) } : {}),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch (error) {
    return fail(request, error);
  }
}
