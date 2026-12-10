// Intake answers: only known fields for the order's package, plain trimmed strings or booleans.
import { createRequire } from 'node:module';
import { findPackage } from './config.js';
import { httpError } from '../autoreply/http.js';

const require = createRequire(import.meta.url);
export const forms = require('../../src/data/store-intake.json');

export const fieldsFor = (sku) => [...forms.common, ...(forms[findPackage(sku)?.intake] ?? [])];

/** Cleans answers. With `complete`, every required field must be filled. */
export function cleanIntake(sku, data, { complete = false } = {}) {
  if (!data || typeof data !== 'object') throw httpError(400, 'invalid_data');
  const out = {};
  const missing = [];
  for (const f of fieldsFor(sku)) {
    const raw = data[f.id];
    let value;
    if (f.type === 'checkbox') value = raw === true || raw === 'on' || raw === 'true' || raw === '1';
    else if (f.type === 'select') value = f.options.some(([v]) => v === raw) ? raw : '';
    else value = typeof raw === 'string' ? raw.trim().slice(0, f.type === 'textarea' ? 4000 : 300) : '';
    out[f.id] = value;
    if (f.required && !value) missing.push(f.id);
  }
  if (complete && missing.length) throw Object.assign(httpError(422, 'missing_fields'), { fields: missing });
  return out;
}
