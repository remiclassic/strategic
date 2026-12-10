// GET /api/services/cron   the daily job: intake reminders, moving late intakes, refunds after 21 days.
// Vercel Cron calls it with "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set in the project.
import { timingSafeEqual } from 'node:crypto';
import { env } from '../../server/services/config.js';
import { fail, httpError, json } from '../../server/autoreply/http.js';
import { runDaily } from '../../server/services/delivery.js';

export async function GET(request) {
  try {
    const expected = env('CRON_SECRET');
    if (!expected) throw httpError(503, 'cron_not_configured');
    const given = Buffer.from((request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
    const want = Buffer.from(expected);
    if (given.length !== want.length || !timingSafeEqual(given, want)) throw httpError(401, 'unauthorized');
    return json(request, await runDaily());
  } catch (error) {
    return fail(request, error);
  }
}
