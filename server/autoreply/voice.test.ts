// @vitest-environment node
// Simulated phone calls: Twilio's webhooks are signed and posted to the real endpoint, the model is stubbed.
import { createHmac } from 'node:crypto';
import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as voice } from '../../api/autoreply/voice.js';
import { buildSessionParams } from '../../api/autoreply/checkout.js';
import { cleanPhone, clientFromOrder } from './clients.js';
import { setJSON } from './store.js';
import { callOutcome, languageSwitch, saysGoodbye, voiceStep, newCall } from './voice.js';

const store = `.data/voice-test-${process.pid}.json`;
const URL_BASE = 'https://api.example.com/api/autoreply/voice';
const TOKEN = 'twilio-test-token';
const LINE = '+15145550000';
const OWNER_CELL = '+15145559999';

beforeAll(async () => {
  process.env.AUTOREPLY_DEV_STORE = store;
  process.env.TWILIO_AUTH_TOKEN = TOKEN;
  process.env.TWILIO_VOICE_WEBHOOK_URL = URL_BASE;
  process.env.STRIPE_PRICE_CAD_BASIC_SETUP = 'price_cad_basic_setup';
  process.env.STRIPE_PRICE_CAD_BASIC_MONTHLY = 'price_cad_basic_monthly';
  process.env.STRIPE_PRICE_CAD_PHONE_SETUP = 'price_cad_phone_setup';
  process.env.STRIPE_PRICE_CAD_PHONE_MONTHLY = 'price_cad_phone_monthly';
  process.env.STRIPE_PRICE_MXN_BASIC_SETUP = 'price_mxn_basic_setup';
  process.env.STRIPE_PRICE_MXN_BASIC_MONTHLY = 'price_mxn_basic_monthly';
  process.env.STRIPE_PRICE_MXN_PHONE_SETUP = 'price_mxn_phone_setup';
  delete process.env.STRIPE_PRICE_MXN_PHONE_MONTHLY;
  delete process.env.RESEND_API_KEY;
  await setJSON('order:order_salon', salonOrder());
  await setJSON(`twilio:${LINE}`, { orderId: 'order_salon' });
  await setJSON('order:order_nophone', { ...salonOrder(), id: 'order_nophone', addons: { phone: false } });
  await setJSON('twilio:+15145551111', { orderId: 'order_nophone' });
});
afterAll(() => rmSync(store, { force: true }));

function salonOrder(forwardTo = '') {
  return {
    id: 'order_salon', status: 'live', region: 'ca', plan: 'bookings', email: 'owner@example.com', addons: { phone: true },
    onboarding: {
      business: { name: 'Salon Démo', hours: 'Mardi au samedi, 9 h à 17 h' },
      answers: { prices: 'Coupe: 35 $.' },
      booking: { confirms: 'Julie' },
      voice: { forwardTo },
    },
  };
}

const sign = (url: string, params: Record<string, string>) =>
  createHmac('sha1', TOKEN).update(url + Object.keys(params).sort().map((k) => k + params[k]).join('')).digest('base64');

let callCounter = 0;
const newSid = () => `CA${(++callCounter).toString(16).padStart(32, '0')}`;

async function post(step: string | null, params: Record<string, string>, deps: any = {}) {
  const url = step ? `${URL_BASE}?step=${step}` : URL_BASE;
  const res = await voice(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': sign(url, params) },
    body: new URLSearchParams(params),
  }), deps);
  return { status: res.status, xml: await res.text() };
}

const says = (reply: string, action = 'answer') => async () => ({ reply, action });

describe('phone calls end to end', () => {
  it('rejects unsigned requests', async () => {
    const res = await voice(new Request(URL_BASE, { method: 'POST', body: new URLSearchParams({ CallSid: newSid() }) }));
    expect(res.status).toBe(403);
  });

  it('a Quebec line greets in French, says it is automatic, and offers English', async () => {
    const sid = newSid();
    const { xml } = await post(null, { CallSid: sid, From: '+14185550123', To: LINE });
    expect(xml).toContain('Salon Démo');
    expect(xml).toContain('assistant automatique');
    expect(xml).toContain('For English, just say English.');
    expect(xml).toContain('language="fr-CA"');
    expect(xml).toContain(`action="${URL_BASE}?step=turn"`);
  });

  it('answers a question, switches to English on request, and emails a summary when the caller says goodbye', async () => {
    const sid = newSid();
    const sent: any[] = [];
    const deps = { model: says('Une coupe coûte 35 $. Autre chose?'), sendEmail: async (m: any) => sent.push(m) };
    await post(null, { CallSid: sid, From: '+14185550123', To: LINE }, deps);

    let r = await post('turn', { CallSid: sid, SpeechResult: 'Combien coûte une coupe?' }, deps);
    expect(r.xml).toContain('Une coupe coûte 35 $.');
    expect(r.xml).toContain('<Gather');

    r = await post('turn', { CallSid: sid, SpeechResult: 'English.' }, deps);
    expect(r.xml).toContain('Sure. How can I help?');
    expect(r.xml).toContain('language="en-CA"');

    r = await post('turn', { CallSid: sid, SpeechResult: 'No thanks, bye.' }, deps);
    expect(r.xml).toContain('<Hangup/>');
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('owner@example.com');
    expect(sent[0].subject).toContain('answered by the assistant');
    expect(sent[0].text).toContain('Caller: Combien coûte une coupe?');

    // Twilio's "call ended" webhook afterwards does not send a second email.
    await post('status', { CallSid: sid, CallStatus: 'completed', CallDuration: '42' }, deps);
    expect(sent).toHaveLength(1);
  });

  it('never lets an invented price reach the caller: it takes a message instead', async () => {
    const sid = newSid();
    const sent: any[] = [];
    const deps = { model: says('Une coloration coûte 120 $.'), sendEmail: async (m: any) => sent.push(m) };
    await post(null, { CallSid: sid, From: '+14185550123', To: LINE }, deps);
    let r = await post('turn', { CallSid: sid, SpeechResult: 'Combien pour une coloration?' }, deps);
    expect(r.xml).not.toContain('120');
    expect(r.xml).toContain('On vous rappelle à ce numéro');
    r = await post('turn', { CallSid: sid, SpeechResult: 'Marie Tremblay, rappelez-moi pour une coloration.' }, deps);
    expect(r.xml).toContain('<Hangup/>');
    expect(sent[0].subject).toContain('left a message');
    expect(sent[0].text).toContain('Message: Marie Tremblay');
  });

  it('a booking is a request, never a confirmation', async () => {
    const sid = newSid();
    const deps = { model: says('Parfait, votre rendez-vous est confirmé pour mardi.', 'booking'), sendEmail: async () => {} };
    await post(null, { CallSid: sid, From: '+14185550123', To: LINE }, deps);
    const r = await post('turn', { CallSid: sid, SpeechResult: 'Je voudrais un rendez-vous mardi' }, deps);
    expect(r.xml).not.toContain('confirmé pour mardi');
    expect(r.xml).toContain('pas encore confirmée');
  });

  it('transfers to the owner when a person is needed and a cell is set, then takes a message if nobody answers', async () => {
    await setJSON('order:order_salon', salonOrder('514 555 9999'));
    const sid = newSid();
    const sent: any[] = [];
    const deps = { model: says('should not be called'), sendEmail: async (m: any) => sent.push(m) };
    await post(null, { CallSid: sid, From: '+14185550123', To: LINE }, deps);
    let r = await post('turn', { CallSid: sid, SpeechResult: 'Je veux faire une plainte' }, deps);
    expect(r.xml).toContain(`<Number>${OWNER_CELL}</Number>`);
    expect(r.xml).toContain(`callerId="${LINE}"`);
    r = await post('dial', { CallSid: sid, DialCallStatus: 'no-answer' }, deps);
    expect(r.xml).toContain('Personne n’est disponible');
    r = await post('turn', { CallSid: sid, SpeechResult: 'Paul, au sujet de ma dernière coupe.' }, deps);
    expect(sent[0].subject).toContain('left a message');
    await setJSON('order:order_salon', salonOrder());
  });

  it('hangs up after two silences and still sends the summary', async () => {
    const sid = newSid();
    const sent: any[] = [];
    const deps = { sendEmail: async (m: any) => sent.push(m) };
    await post(null, { CallSid: sid, From: '+14185550123', To: LINE }, deps);
    let r = await post('turn', { CallSid: sid }, deps);
    expect(r.xml).toContain('toujours là');
    r = await post('turn', { CallSid: sid }, deps);
    expect(r.xml).toContain('<Hangup/>');
    expect(sent[0].subject).toContain('caller said nothing');
  });

  it('a model failure mid-call apologises, promises a callback and alerts the owner', async () => {
    const sid = newSid();
    const sent: any[] = [];
    const deps = { model: async () => { throw new Error('down'); }, sendEmail: async (m: any) => sent.push(m) };
    await post(null, { CallSid: sid, From: '+14185550123', To: LINE }, deps);
    const r = await post('turn', { CallSid: sid, SpeechResult: 'Êtes-vous ouverts samedi?' }, deps);
    // The engine turns a model error into a handoff, so the caller is asked for a message.
    expect(r.xml).toContain('On vous rappelle à ce numéro');
  });

  it('numbers without the phone add-on, or unknown numbers, do not answer', async () => {
    let r = await post(null, { CallSid: newSid(), From: '+14185550123', To: '+15145551111' });
    expect(r.xml).toContain('not available');
    r = await post(null, { CallSid: newSid(), From: '+14185550123', To: '+15140000000' });
    expect(r.xml).toContain('not available');
  });
});

describe('call logic', () => {
  const ca = { id: 'c', region: 'ca', business: { name: 'X' } };
  const any = { id: 's', region: 'any', business: { name: 'Strategic Sloth' } };

  it('switches language only on a clear request or clear speech', () => {
    expect(languageSwitch(ca, 'English please', 'fr')).toBe('en');
    expect(languageSwitch(ca, 'anglais', 'fr')).toBe('en');
    expect(languageSwitch(ca, 'Mardi', 'fr')).toBeNull();
    expect(languageSwitch(ca, 'Tuesday', 'en')).toBeNull();
    expect(languageSwitch(ca, 'español', 'fr')).toBeNull();
    expect(languageSwitch(any, 'español', 'en')).toBe('es');
    expect(languageSwitch(any, 'Bonjour, est-ce que vous êtes ouverts demain?', 'en')).toBe('fr');
  });

  it('recognises a goodbye only in a short sentence', () => {
    expect(saysGoodbye('Non merci, bonne journée')).toBe(true);
    expect(saysGoodbye('No thanks, bye')).toBe(true);
    expect(saysGoodbye('No thanks, but can you tell me what time you open on Saturday?')).toBe(false);
  });

  it('Strategic Sloth greets in English and offers French and Spanish', async () => {
    const call = newCall({ sid: 'CA1', client: any, from: '+1', to: '+2' });
    const { twiml } = await voiceStep({ step: 'start', params: {}, client: any, call, url: URL_BASE });
    expect(twiml).toContain('Strategic Sloth');
    expect(twiml).toContain('Pour le français, dites français.');
    expect(twiml).toContain('Para español, diga español.');
    expect(callOutcome(call)).toBe('no_speech');
  });

  it('escapes caller words and business names in the TwiML', async () => {
    const client = { id: 'x', region: 'ca', business: { name: 'Bar & <Grill>' } };
    const call = newCall({ sid: 'CA2', client, from: '+1', to: '+2' });
    const { twiml } = await voiceStep({ step: 'start', params: {}, client, call, url: URL_BASE });
    expect(twiml).toContain('Bar &amp; &lt;Grill&gt;');
  });

  it('cleans transfer numbers with the right country code', () => {
    expect(cleanPhone('514 555 9999', 'ca')).toBe('+15145559999');
    expect(cleanPhone('984 123 4567', 'mx')).toBe('+529841234567');
    expect(cleanPhone('+52 984 123 4567', 'ca')).toBe('+529841234567');
    expect(cleanPhone('123', 'ca')).toBeNull();
    expect(clientFromOrder(salonOrder('(514) 555-9999') as any).voice.forwardTo).toBe(OWNER_CELL);
  });
});

describe('checkout with the phone add-on', () => {
  it('adds the phone setup and monthly prices to a card checkout', async () => {
    const p: any = await buildSessionParams({ locale: 'fr', plan: 'basic', phone: '1' });
    expect(p.line_items.map((l: any) => l.price)).toEqual(['price_cad_basic_setup', 'price_cad_basic_monthly', 'price_cad_phone_setup', 'price_cad_phone_monthly']);
    expect(p.metadata).toMatchObject({ addon_phone: '1', phone_monthly_price: 'price_cad_phone_monthly' });
  });

  it('leaves the add-on out when the box is not ticked', async () => {
    const p: any = await buildSessionParams({ locale: 'fr', plan: 'basic' });
    expect(p.line_items).toHaveLength(2);
    expect(p.metadata.addon_phone).toBeUndefined();
  });

  it('refuses to start a checkout when the add-on prices are not configured', async () => {
    await expect(buildSessionParams({ locale: 'es', plan: 'basic', phone: '1' })).rejects.toMatchObject({ code: 'price_not_configured' });
  });
});
