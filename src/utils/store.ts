// Shared helpers for the services store pages. The catalog lives in src/data/store.json.
import catalog from '../data/store.json';

export type StorePackage = (typeof catalog.packages)[number];

export const storeCatalog = catalog;
export const storePackages = catalog.packages;
export const livePackages = catalog.packages.filter((p) => p.live);
export const storePackage = (sku: string) => catalog.packages.find((p) => p.sku === sku);

/** API origin for the store functions. Empty on a build without the API, so pages fall back to the contact form. */
export const storeApi = ((import.meta.env.PUBLIC_SERVICES_API ?? import.meta.env.PUBLIC_AUTOREPLY_API ?? '') as string).replace(/\/$/, '');

export const usd = (n: number) => `US$${n.toLocaleString('en-US')}`;
export const turnaround = (p: StorePackage) => `${p.turnaroundDays} business days`;
export const packageHref = (sku: string) => `/packages/${sku}/`;
