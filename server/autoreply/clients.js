// A "client" is one business the assistant answers for: a paid order, or Strategic Sloth itself.
// Every client has the botExport shape plus id, mode, owner email and channel ids.
import { createRequire } from 'node:module';
import { env, offer, planNames } from './config.js';
import { botLanguageRules } from './language.js';
import { getJSON } from './store.js';

const require = createRequire(import.meta.url);
const slothConfig = require('../../src/data/strategic-sloth-bot.json');

export const SLOTH_ID = 'strategic-sloth';
const FIRST_WEEK = 7 * 24 * 3600 * 1000;

export const BOT_RULES = [
  'Answer only from the approved answers below. Never invent prices, times or availability.',
  'Never confirm a booking. Take the request, say staff will confirm, and alert the staff number.',
  'Hand the chat to a person for anything not covered, complaints, refunds, medical or legal questions.',
];

/** The JSON handed to the bot setup. The Meta token stays in the store under metatoken:<id>. */
export function botExport(order) {
  const o = order.onboarding ?? {};
  return {
    exportedAt: new Date().toISOString(),
    orderId: order.id,
    region: order.region,
    plan: order.plan,
    planName: order.planName,
    language: botLanguageRules(order.region),
    business: o.business ?? {},
    channels: { whatsapp: { ...(o.whatsapp ?? {}), ...(order.meta ?? {}) }, sms: o.sms ?? null },
    answers: o.answers ?? {},
    booking: o.booking ?? null,
    approvedAt: o.review?.approvedAt ?? order.submittedAt ?? null,
    rules: BOT_RULES,
    contact: { email: order.email, phone: order.phone, name: order.contactName },
    addons: order.addons ?? {},
    voice: order.addons?.phone ? { ...(o.voice ?? {}), twilioNumber: order.twilioNumber ?? null } : null,
  };
}

/**
 * "approve": replies wait in the admin queue. "auto": replies go out at once.
 * New clients default to approve for their first week live, as the sales pages promise.
 */
export function botMode(order, now = Date.now()) {
  if (order.botMode === 'approve' || order.botMode === 'auto') return order.botMode;
  if (!order.liveAt) return 'approve';
  return now - Date.parse(order.liveAt) < FIRST_WEEK ? 'approve' : 'auto';
}

export function clientFromOrder(order) {
  return {
    ...botExport(order),
    id: order.id,
    mode: botMode(order),
    ownerEmail: order.email,
    staffWhatsapp: order.onboarding?.booking?.staffWhatsapp || order.onboarding?.business?.phone || null,
    phoneNumberId: order.meta?.phoneNumberId ?? null,
    voice: { forwardTo: cleanPhone(order.onboarding?.voice?.forwardTo, order.region) },
  };
}

/**
 * "+1 (514) 555-0100" -> "+15145550100". A bare 10-digit number gets the region's country code
 * (+1 in Quebec, +52 in Mexico). Null unless it ends up a full international number.
 */
export function cleanPhone(value, region) {
  const n = String(value ?? '').replace(/[^\d+]/g, '');
  const local = region === 'mx' ? '+52' : '+1';
  const withPlus = n.startsWith('+') ? n : n.length === 10 ? `${local}${n}` : `+${n}`;
  return /^\+\d{8,15}$/.test(withPlus) ? withPlus : null;
}

const money = (n, cur) => (cur === 'MXN' ? `MXN ${n.toLocaleString('en-US')}` : `${n} $ CAD`);

/** Plan prices written out from autoreply.json, so the bot can never drift from the pricing page. */
export function autoreplyPricesText() {
  return Object.entries(offer.regions).map(([region, cfg]) => {
    const plans = cfg.plans.map((p) => `${planNames[region][p.id]}: ${money(p.setup, cfg.currency)} setup + ${money(p.monthly, cfg.currency)} per month`).join('; ');
    const pilot = cfg.pilot.spotsLeft > 0
      ? ` Founding offer while spots last: ${planNames[region][cfg.pilot.plan]} for ${money(cfg.pilot.setup, cfg.currency)} setup, first month free.`
      : '';
    const where = region === 'mx' ? 'Mexico (prices in pesos)' : `Quebec (prices in Canadian dollars${cfg.plusTaxes ? ', plus applicable taxes' : ''})`;
    const phone = cfg.addons?.phone
      ? ` Phone answering add-on (the assistant answers calls too, on any plan): ${money(cfg.addons.phone.setup, cfg.currency)} setup + ${money(cfg.addons.phone.monthly, cfg.currency)} per month, call minutes billed by the phone provider.`
      : '';
    return `${where}: ${plans}.${pilot}${phone}`;
  }).join(' ');
}

export function slothClient() {
  const answers = { ...slothConfig.answers, autoreplyPrices: autoreplyPricesText() };
  return {
    ...slothConfig,
    answers,
    id: SLOTH_ID,
    region: 'any',
    mode: 'auto',
    rules: BOT_RULES,
    ownerEmail: env('NOTIFY_EMAIL'),
    staffWhatsapp: null,
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID') ?? null,
  };
}

/** Finds who owns a WhatsApp number. Only live orders answer. */
export async function clientForPhoneNumberId(phoneNumberId) {
  if (phoneNumberId && phoneNumberId === env('WHATSAPP_PHONE_NUMBER_ID')) return slothClient();
  const link = await getJSON(`wa:${phoneNumberId}`);
  const order = link && (await getJSON(`order:${link.orderId}`));
  return order && order.status === 'live' ? clientFromOrder(order) : null;
}

/** Who answers a call to this Twilio number: Strategic Sloth's own line, or a live order with the phone add-on. */
export async function clientForVoiceNumber(number) {
  if (!number) return null;
  if (number === env('TWILIO_VOICE_NUMBER')) return { ...slothClient(), voice: { forwardTo: cleanPhone(env('VOICE_FORWARD_TO')) } };
  const link = await getJSON(`twilio:${number}`);
  const order = link && (await getJSON(`order:${link.orderId}`));
  return order && order.status === 'live' && order.addons?.phone ? clientFromOrder(order) : null;
}

/** WhatsApp token: the client's own from Embedded Signup, or WHATSAPP_TOKEN for Strategic Sloth's number. */
export async function whatsappTokenFor(client) {
  if (client.id === SLOTH_ID) return env('WHATSAPP_TOKEN') ?? null;
  return (await getJSON(`metatoken:${client.id}`))?.token ?? null;
}
