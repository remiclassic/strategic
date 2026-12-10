// GET /api/services/availability   next start and delivery dates per package, or the waitlist
import { canadaOpen, catalog } from '../../server/services/config.js';
import { availability, loadJobs } from '../../server/services/schedule.js';
import { fail, json, preflight } from '../../server/autoreply/http.js';

export const OPTIONS = preflight;

export async function GET(request) {
  try {
    const jobs = await loadJobs();
    const packages = Object.fromEntries(catalog.packages.map((p) => [p.sku, availability(jobs, p)]));
    return json(request, { packages, canada: canadaOpen() });
  } catch (error) {
    return fail(request, error);
  }
}
