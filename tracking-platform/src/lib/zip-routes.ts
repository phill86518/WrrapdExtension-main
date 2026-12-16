import { getFirestoreDb } from "./firebase-admin";
import { TRACKING_COLLECTIONS } from "./tracking-firestore";
import { parseDimensionText } from "./gift-box";
import type { DeliveryDriver, Order, OrderLineItem, WrapStar } from "./types";

/**
 * Per giftee ZIP: who wraps and who makes the final delivery.
 * People are keyed by email so a route can be set while someone is still onboarding
 * and survives one person holding several roster rows (WrapStar + JoyRider + WrapRider).
 * The receiving hub per ZIP lives with the delivery hubs on the pay server.
 */
export type ZipRoute = {
  zip: string;
  wrapperEmail: string;
  /** Final-mile deliverer. Same email as the wrapper = the wrapper delivers it. */
  delivererEmail: string;
  /** Deliverer for bulky packages (e.g. when the regular deliverer travels by subway). */
  bulkyDelivererEmail?: string;
  notes?: string;
  updatedAt: string;
  updatedBy?: string;
};

export type ZipRouteTable = { routes: ZipRoute[]; updatedAt?: string; updatedBy?: string };

/** Longest side over this, or L+W+H over BULKY_SUM_IN, counts as bulky. */
export const BULKY_LONGEST_IN = 20;
export const BULKY_SUM_IN = 40;

function routesRef() {
  const db = getFirestoreDb();
  return db ? db.collection(TRACKING_COLLECTIONS.runtime).doc("zip_routes") : null;
}

export function normalizeRouteZip(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(0, 5);
}

export function normalizeEmail(raw: string | undefined): string {
  return String(raw || "").trim().toLowerCase();
}

function cleanRoute(raw: Partial<ZipRoute>): ZipRoute | null {
  const zip = normalizeRouteZip(raw.zip || "");
  const wrapperEmail = normalizeEmail(raw.wrapperEmail);
  const delivererEmail = normalizeEmail(raw.delivererEmail) || wrapperEmail;
  if (zip.length !== 5 || !wrapperEmail) return null;
  const bulky = normalizeEmail(raw.bulkyDelivererEmail);
  return {
    zip,
    wrapperEmail,
    delivererEmail,
    ...(bulky && bulky !== delivererEmail ? { bulkyDelivererEmail: bulky } : {}),
    ...(raw.notes ? { notes: String(raw.notes).slice(0, 200) } : {}),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    ...(raw.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  };
}

export async function readZipRoutes(): Promise<ZipRouteTable> {
  const ref = routesRef();
  if (!ref) return { routes: [] };
  const snap = await ref.get();
  const raw = (snap.data() || {}) as Partial<ZipRouteTable>;
  const routes = (Array.isArray(raw.routes) ? raw.routes : [])
    .map((r) => cleanRoute(r))
    .filter((r): r is ZipRoute => !!r)
    .sort((a, b) => a.zip.localeCompare(b.zip));
  return { routes, updatedAt: raw.updatedAt, updatedBy: raw.updatedBy };
}

/** Upsert one assignment for many ZIPs at once. */
export async function saveZipRoutes(
  zips: string[],
  people: { wrapperEmail: string; delivererEmail?: string; bulkyDelivererEmail?: string; notes?: string },
  by: string,
): Promise<{ saved: string[] }> {
  const ref = routesRef();
  if (!ref) throw new Error("Storage is not configured");
  const now = new Date().toISOString();
  const cur = await readZipRoutes();
  const byZip = new Map(cur.routes.map((r) => [r.zip, r]));
  const saved: string[] = [];
  for (const z of zips) {
    const route = cleanRoute({ zip: z, ...people, updatedAt: now, updatedBy: by });
    if (!route) continue;
    byZip.set(route.zip, route);
    saved.push(route.zip);
  }
  await ref.set({ routes: [...byZip.values()], updatedAt: now, updatedBy: by });
  return { saved };
}

export async function removeZipRoutes(zips: string[], by: string): Promise<void> {
  const ref = routesRef();
  if (!ref) throw new Error("Storage is not configured");
  const drop = new Set(zips.map(normalizeRouteZip));
  const cur = await readZipRoutes();
  const now = new Date().toISOString();
  await ref.set({ routes: cur.routes.filter((r) => !drop.has(r.zip)), updatedAt: now, updatedBy: by });
}

function lineIsBulky(line: Pick<OrderLineItem, "packageDimensions" | "productDimensions" | "giftBoxSize">): boolean {
  for (const raw of [line.giftBoxSize, line.packageDimensions, line.productDimensions]) {
    const d = parseDimensionText(raw);
    if (!d) continue;
    return d.l > BULKY_LONGEST_IN || d.l + d.w + d.h > BULKY_SUM_IN;
  }
  return false;
}

/** True when any line's box or retailer package is too big to carry on transit. */
export function orderIsBulky(order: Pick<Order, "lineItems">): boolean {
  return (order.lineItems || []).some(lineIsBulky);
}

/** Roster row for the wrapper: their WrapStar row first, else their WrapRider wrap row. */
export function findWrapperRow(email: string, wrapstars: WrapStar[]): WrapStar | undefined {
  const e = normalizeEmail(email);
  if (!e) return undefined;
  const mine = wrapstars.filter((w) => normalizeEmail(w.email) === e);
  return mine.find((w) => w.hireRole !== "wraprider") || mine[0];
}

export function findCourierRow(email: string, drivers: DeliveryDriver[]): DeliveryDriver | undefined {
  const e = normalizeEmail(email);
  if (!e) return undefined;
  const mine = drivers.filter((d) => normalizeEmail(d.email) === e && d.status === "approved");
  return mine.find((d) => d.hireRole !== "wraprider") || mine[0];
}

/** Who delivers this order under its route, after the bulky rule. */
export function routeDelivererEmail(route: ZipRoute, order: Pick<Order, "lineItems">): string {
  if (route.bulkyDelivererEmail && orderIsBulky(order)) return route.bulkyDelivererEmail;
  return route.delivererEmail;
}
