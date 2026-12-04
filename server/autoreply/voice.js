// Phone answering. Twilio turns the caller's speech into text and reads our replies aloud; the reply itself
// comes from the same engine and the same hard rules as WhatsApp and the site chat (bot.js).
// Each turn is one webhook: Twilio posts what the caller said, we answer with TwiML (<Say> + <Gather>).
// This file is pure apart from the model call, so it can be tested without Twilio.
import { runBot } from './bot.js';
import { env } from './config.js';
import { detectLanguage } from './language.js';

export const CALL_TTL = 30 * 24 * 3600;
const MAX_TURNS = 14;
const MAX_SILENCES = 2;

/** Languages a caller can use, by market. Quebec: French first. Mexico: Spanish first. Strategic Sloth: all three. */
export function callLanguages(client) {
  if (client.region === 'ca') return ['fr', 'en'];
  if (client.region === 'mx') return ['es', 'en'];
  const first = env('VOICE_DEFAULT_LANGUAGE', 'en');
  return [first, ...['en', 'fr', 'es'].filter((l) => l !== first)];
}

/** Speech recognition locale and the voice that reads replies. Voices can be swapped with VOICE_EN / VOICE_FR / VOICE_ES. */
export function voiceFor(lang, client) {
  const speech = { fr: 'fr-CA', es: 'es-MX', en: client?.region === 'ca' ? 'en-CA' : 'en-US' }[lang];
  const voice = env(`VOICE_${lang.toUpperCase()}`, { fr: 'Polly.Gabrielle-Neural', es: 'Polly.Mia-Neural', en: 'Polly.Joanna-Neural' }[lang]);
  return { speech, voice };
}

const LINES = {
  greeting: {
    fr: (n) => `Bonjour, vous êtes bien chez ${n}. Ici l’assistant automatique. Comment puis-je vous aider?`,
    es: (n) => `Hola, se comunicó a ${n}. Le atiende el asistente automático. ¿En qué le puedo ayudar?`,
    en: (n) => `Hi, you’ve reached ${n}. This is the automated assistant. How can I help?`,
  },
  // Said in the other language, right after the greeting.
  offer: { en: 'For English, just say English.', fr: 'Pour le français, dites français.', es: 'Para español, diga español.' },
  switched: { en: 'Sure. How can I help?', fr: 'D’accord. Comment puis-je vous aider?', es: 'Claro. ¿En qué le puedo ayudar?' },
  stillThere: { en: 'Are you still there? How can I help?', fr: 'Êtes-vous toujours là? Comment puis-je vous aider?', es: '¿Sigue ahí? ¿En qué le puedo ayudar?' },
  goodbye: { en: 'Thanks for calling. Goodbye!', fr: 'Merci de votre appel. Bonne journée!', es: 'Gracias por llamar. ¡Que tenga buen día!' },
  messageTaken: {
    en: 'Thank you, I have passed your message on. Someone will call you back. Goodbye!',
    fr: 'Merci, j’ai transmis votre message. On vous rappelle bientôt. Bonne journée!',
    es: 'Gracias, ya pasé su mensaje. Le devuelven la llamada pronto. ¡Que tenga buen día!',
  },
  transferring: { en: 'One moment, I am transferring you.', fr: 'Un instant, je vous transfère.', es: 'Un momento, le comunico.' },
  noAnswer: {
    en: 'Nobody could pick up right now. Please tell me your name and a short message, and someone will call you back.',
    fr: 'Personne n’est disponible pour le moment. Dites-moi votre nom et un court message, et on vous rappelle.',
    es: 'En este momento nadie puede contestar. Dígame su nombre y un mensaje corto, y le devuelven la llamada.',
  },
  tooLong: {
    en: 'I want to make sure this is handled properly, so a person on the team will call you back. Please tell me your name and a short message.',
    fr: 'Pour que ce soit bien réglé, une personne de l’équipe va vous rappeler. Dites-moi votre nom et un court message.',
    es: 'Para atenderle bien, una persona del equipo le va a llamar. Dígame su nombre y un mensaje corto, por favor.',
  },
  unavailable: { en: 'Sorry, this line is not available right now. Please try again later.' },
  error: {
    en: 'Sorry, I am having trouble right now. Someone from the team will call you back at this number. Goodbye!',
    fr: 'Désolé, j’ai un problème en ce moment. Une personne de l’équipe vous rappellera à ce numéro. Bonne journée!',
    es: 'Disculpe, tengo un problema en este momento. Una persona del equipo le llamará a este número. ¡Que tenga buen día!',
  },
};

const NAMES = {
  en: /^\W*(in\s+)?(english|anglais|en anglais|ingl[eé]s|en ingl[eé]s)\W*$/i,
  fr: /^\W*(en\s+)?(fran[cç]ais|french|franc[eé]s|en franc[eé]s)\W*$/i,
  es: /^\W*(en\s+)?(espa[nñ]ol|spanish|espagnol|en espagnol)\W*$/i,
};
const GOODBYE = /\b(bye|goodbye|that'?s (all|it)|no,? thanks?( you)?|nothing else|au revoir|bonne journ[ée]e|c'?est tout|non,? merci|rien d'autre|adi[oó]s|hasta luego|es todo|no,? gracias|nada m[aá]s)\b/i;

/** The language the caller asked for or clearly switched to, if it differs from the current one. */
export function languageSwitch(client, text, current) {
  const allowed = callLanguages(client);
  for (const lang of allowed) if (lang !== current && NAMES[lang].test(text)) return lang;
  // Only on a clear signal, so a short answer like "Tuesday" never flips the language.
  const guess = detectLanguage(text, current);
  return guess !== current && allowed.includes(guess) ? guess : null;
}

export const saysGoodbye = (text) => GOODBYE.test(text) && text.trim().split(/\s+/).length <= 6;

// ---------- TwiML ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const doc = (body) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;

export function say(text, lang, client) {
  return `<Say voice="${esc(voiceFor(lang, client).voice)}">${esc(text)}</Say>`;
}

/** Plays `inner`, then listens. Twilio posts the result (or an empty result) to `action`. */
export function gather(inner, lang, client, action) {
  const model = env('VOICE_SPEECH_MODEL');
  return `<Gather input="speech" language="${voiceFor(lang, client).speech}" speechTimeout="auto" timeout="6" actionOnEmptyResult="true"${model ? ` speechModel="${esc(model)}"` : ''} action="${esc(action)}" method="POST">${inner}</Gather>`;
}

export const unavailableTwiml = () => doc(`${say(LINES.unavailable.en, 'en')}<Hangup/>`);
export const errorTwiml = (lang = 'en', client) => doc(`${say(LINES.error[lang] ?? LINES.error.en, LINES.error[lang] ? lang : 'en', client)}<Hangup/>`);

// ---------- one call ----------

export function newCall({ sid, client, from, to }) {
  return {
    sid, clientId: client.id, from, to, language: callLanguages(client)[0], turns: [], state: 'talk',
    silences: 0, flags: {}, message: null, startedAt: new Date().toISOString(), summarized: false,
  };
}

/** What the owner's summary is about, most important first. */
export function callOutcome(call) {
  if (call.message) return 'message';
  if (call.flags.transferred) return 'transferred';
  if (call.flags.handoff) return 'handoff';
  if (call.flags.booking) return 'booking';
  return call.turns.some((t) => t.role === 'customer') ? 'answered' : 'no_speech';
}

const businessName = (client) => client.business?.name || 'our office';

/**
 * Advances one call by one webhook.
 * step: 'start' (call comes in), 'turn' (Gather result), 'dial' (transfer finished).
 * Returns { twiml, call, ended } where ended means the call is over and the owner should get the summary.
 */
export async function voiceStep({ step, params, client, call, url, model }) {
  const action = (s) => `${url}?step=${s}`;
  const out = (body, ended = false) => ({ twiml: doc(body), call, ended });
  const listen = (text) => out(gather(say(text, call.language, client), call.language, client, action('turn')));
  const bye = (text) => { call.state = 'done'; return out(`${say(text, call.language, client)}<Hangup/>`, true); };
  const takeMessage = (text) => { call.state = 'message'; call.flags.handoff = true; call.silences = 0; return listen(text); };
  const assistant = (text) => call.turns.push({ role: 'assistant', text, at: new Date().toISOString() });

  if (step === 'start') {
    const [first] = callLanguages(client);
    const greeting = LINES.greeting[first](businessName(client));
    const offers = callLanguages(client).slice(1).map((l) => say(LINES.offer[l], l, client)).join('');
    assistant(greeting);
    return out(gather(say(greeting, first, client) + offers, first, client, action('turn')));
  }

  if (step === 'dial') {
    if (params.DialCallStatus === 'completed') { call.state = 'done'; return out('<Hangup/>', true); }
    call.flags.transferred = false;
    assistant(LINES.noAnswer[call.language]);
    return takeMessage(LINES.noAnswer[call.language]);
  }

  // step === 'turn'
  const text = String(params.SpeechResult ?? '').trim();
  if (!text) {
    call.silences += 1;
    if (call.state === 'message' || call.silences >= MAX_SILENCES) return bye(LINES.goodbye[call.language]);
    return listen(LINES.stillThere[call.language]);
  }
  call.silences = 0;
  call.turns.push({ role: 'customer', text, at: new Date().toISOString() });

  if (call.state === 'message') {
    call.message = text;
    assistant(LINES.messageTaken[call.language]);
    return bye(LINES.messageTaken[call.language]);
  }

  const lang = languageSwitch(client, text, call.language);
  if (lang) {
    call.language = lang;
    // A bare "English" is a request; anything longer was heard by the wrong recogniser, so ask again.
    assistant(LINES.switched[lang]);
    return listen(LINES.switched[lang]);
  }

  if (saysGoodbye(text)) { assistant(LINES.goodbye[call.language]); return bye(LINES.goodbye[call.language]); }

  if (call.turns.filter((t) => t.role === 'customer').length > MAX_TURNS) {
    assistant(LINES.tooLong[call.language]);
    return takeMessage(LINES.tooLong[call.language]);
  }

  const history = call.turns.slice(0, -1);
  const result = await runBot({ client, history, message: text, language: call.language, channel: 'voice', model });

  if (result.action === 'handoff') {
    // A person is needed. Ring the owner if they gave a number, otherwise take a message.
    // Sensitive topics (complaints, refunds, medical, legal) are still transferred: a person handles them either way.
    if (client.voice?.forwardTo) {
      call.flags.handoff = true;
      call.flags.transferred = true;
      call.flags.handoffReason = result.reason;
      assistant(LINES.transferring[call.language]);
      const callerId = esc(call.to);
      return out(`${say(LINES.transferring[call.language], call.language, client)}<Dial timeout="20" callerId="${callerId}" action="${esc(action('dial'))}" method="POST"><Number>${esc(client.voice.forwardTo)}</Number></Dial>`);
    }
    call.flags.handoffReason = result.reason;
    assistant(result.reply);
    return takeMessage(result.reply);
  }

  if (result.action === 'booking') call.flags.booking = true;
  assistant(result.reply);
  return listen(result.reply);
}

// ---------- the owner's summary ----------

const OUTCOME_LABEL = {
  message: 'left a message, call them back',
  transferred: 'transferred to you',
  handoff: 'needs a callback',
  booking: 'booking request to confirm',
  answered: 'answered by the assistant',
  no_speech: 'caller said nothing',
};

export function callSummary(client, call, durationSeconds) {
  const outcome = callOutcome(call);
  const label = OUTCOME_LABEL[outcome];
  const lines = call.turns.map((t) => `${t.role === 'customer' ? 'Caller' : 'Assistant'}: ${t.text}`).join('\n');
  const duration = durationSeconds ? `${Math.round(Number(durationSeconds))} s` : 'unknown';
  const text = [
    `Phone call: ${label}.`,
    `Caller: ${call.from}`,
    `Line: ${call.to}`,
    `Duration: ${duration}`,
    `Language: ${call.language}`,
    call.message ? `Message: ${call.message}` : null,
    '',
    lines,
  ].filter((l) => l !== null).join('\n');
  const html = `<p style="font:15px Arial,sans-serif"><strong>Phone call: ${esc(label)}</strong><br>Caller: ${esc(call.from)}<br>Line: ${esc(call.to)}<br>Duration: ${esc(duration)}${call.message ? `<br>Message: ${esc(call.message)}` : ''}</p><pre style="font:13px/1.5 monospace;white-space:pre-wrap">${esc(lines)}</pre>`;
  return {
    to: client.ownerEmail,
    subject: `[Phone] ${businessName(client)}: ${label} (${call.from})`,
    text,
    html,
    outcome,
  };
}
