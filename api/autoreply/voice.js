// POST /api/autoreply/voice               a call comes in (the Twilio number's "A call comes in" webhook)
// POST /api/autoreply/voice?step=turn     what the caller said (from <Gather>)
// POST /api/autoreply/voice?step=dial     a transfer to the owner finished (from <Dial action>)
// POST /api/autoreply/voice?step=status   the call ended (the number's "Call status changes" webhook)
// The assistant answers calls to Strategic Sloth's own number (TWILIO_VOICE_NUMBER) and to Twilio numbers
// linked to live orders that bought the phone add-on. The owner gets an email summary of every call.
// Env: TWILIO_AUTH_TOKEN, TWILIO_VOICE_WEBHOOK_URL (the exact public URL of this function, no query string).
import { validSignature } from './twilio-missed-call.js';
import { clientForVoiceNumber } from '../../server/autoreply/clients.js';
import { env } from '../../server/autoreply/config.js';
import { sendEmail } from '../../server/autoreply/email.js';
import { getJSON, hit, setJSON } from '../../server/autoreply/store.js';
import { CALL_TTL, callSummary, errorTwiml, newCall, unavailableTwiml, voiceStep } from '../../server/autoreply/voice.js';

const STEPS = new Set(['start', 'turn', 'dial', 'status']);
const CALLS_PER_CALLER_PER_DAY = 15;

const xml = (body) => new Response(body, { headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' } });
const callKey = (sid) => `call:${sid}`;

async function summarize(client, call, duration, deps) {
  if (call.summarized || !client.ownerEmail) return;
  call.summarized = true;
  const { outcome, ...mail } = callSummary(client, call, duration);
  await (deps.sendEmail ?? sendEmail)(mail).catch((e) => console.error('[autoreply] call summary', e?.message));
}

export async function POST(request, deps = {}) {
  const token = env('TWILIO_AUTH_TOKEN');
  if (!token) return new Response('twilio not configured', { status: 500 });
  const requestUrl = new URL(request.url);
  const base = env('TWILIO_VOICE_WEBHOOK_URL', `${requestUrl.origin}${requestUrl.pathname}`).replace(/\?.*$/, '');
  const params = Object.fromEntries(new URLSearchParams(await request.text()));
  // Twilio signs the exact URL it called, query string included.
  if (!validSignature(token, base + requestUrl.search, params, request.headers.get('x-twilio-signature'))) {
    return new Response('bad signature', { status: 403 });
  }

  const step = STEPS.has(requestUrl.searchParams.get('step')) ? requestUrl.searchParams.get('step') : 'start';
  const sid = String(params.CallSid ?? '');
  if (!/^CA[0-9a-f]{32}$/i.test(sid)) return new Response('bad call', { status: 400 });

  let call = null;
  let client = null;
  try {
    if (step === 'start') {
      client = await clientForVoiceNumber(params.To);
      if (!client) return xml(unavailableTwiml());
      if ((await hit(`rl:call:${params.To}:${params.From}`, 24 * 3600)) > CALLS_PER_CALLER_PER_DAY) return xml(unavailableTwiml());
      call = newCall({ sid, client, from: params.From ?? 'unknown', to: params.To });
      const result = await voiceStep({ step, params, client, call, url: base, model: deps.model });
      await setJSON(callKey(sid), call, CALL_TTL);
      return xml(result.twiml);
    }

    call = await getJSON(callKey(sid));
    if (!call) return xml(step === 'status' ? '<Response/>' : unavailableTwiml());
    client = await clientForVoiceNumber(call.to);
    if (!client) return xml(unavailableTwiml());

    if (step === 'status') {
      // The caller hung up (or we did). Send the summary once.
      if (params.CallStatus === 'completed' || params.CallStatus === 'no-answer' || params.CallStatus === 'failed' || params.CallStatus === 'busy' || params.CallStatus === 'canceled') {
        await summarize(client, call, params.CallDuration, deps);
        await setJSON(callKey(sid), call, CALL_TTL);
      }
      return xml('<Response/>');
    }

    const result = await voiceStep({ step, params, client, call, url: base, model: deps.model });
    if (result.ended) await summarize(client, call, null, deps);
    await setJSON(callKey(sid), call, CALL_TTL);
    return xml(result.twiml);
  } catch (error) {
    // Mid-call: apologise, promise a callback and make sure the owner hears about it.
    console.error('[autoreply] voice', error);
    if (call && client && step !== 'status') {
      call.flags.handoff = true;
      call.flags.handoffReason = 'error';
      await summarize(client, call, null, deps).catch(() => {});
      await setJSON(callKey(sid), call, CALL_TTL).catch(() => {});
      return xml(errorTwiml(call.language, client));
    }
    return xml(step === 'status' ? '<Response/>' : unavailableTwiml());
  }
}
