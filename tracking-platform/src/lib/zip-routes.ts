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
  /** auto = filled by Auto-allocate and refreshed on the next run; manual = admin override, never touched by auto. */
  source?: "auto" | "manual";
  updatedAt: string;
  updatedBy?: string;
};

export type ZipRouteTable = {
  routes: ZipRoute[];
  /** Hub id → email of the person who collects retailer packages there. */
  hubPickups: Record<string, string>;
  updatedAt?: string;
  updatedBy?: string;
};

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
    source: raw.source === "auto" ? "auto" : "manual",
    updatedAt: raw.updatedAt || new Date().toISOString(),
    ...(raw.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  };
}

export async function readZipRoutes(): Promise<ZipRouteTable> {
  const ref = routesRef();
  if (!ref) return { routes: [], hubPickups: {} };
  const snap = await ref.get();
  const raw = (snap.data() || {}) as Partial<ZipRouteTable>;
  const routes = (Array.isArray(raw.routes) ? raw.routes : [])
    .map((r) => cleanRoute(r))
    .filter((r): r is ZipRoute => !!r)
    .sort((a, b) => a.zip.localeCompare(b.zip));
  const hubPickups: Record<string, string> = {};
  for (const [hubId, email] of Object.entries(raw.hubPickups || {})) {
    const e = normalizeEmail(String(email || ""));
    if (hubId && e) hubPickups[hubId] = e;
  }
  return { routes, hubPickups, updatedAt: raw.updatedAt, updatedBy: raw.updatedBy };
}

async function writeTable(table: ZipRouteTable, by: string): Promise<void> {
  const ref = routesRef();
  if (!ref) throw new Error("Storage is not configured");
  await ref.set({
    routes: table.routes,
    hubPickups: table.hubPickups,
    updatedAt: new Date().toISOString(),
    updatedBy: by,
  });
}

/** Set or clear who collects packages at a hub. */
export async function saveHubPickup(hubId: string, email: string, by: string): Promise<void> {
  const cur = await readZipRoutes();
  const e = normalizeEmail(email);
  const hubPickups = { ...cur.hubPickups };
  if (e) hubPickups[hubId] = e;
  else delete hubPickups[hubId];
  await writeTable({ ...cur, hubPickups }, by);
}

/**
 * Auto-allocate result: replaces every auto route and fills empty hub pickups.
 * Manual routes and manually set pickups are never changed.
 */
export async function applyAutoAllocation(
  autoRoutes: Array<Pick<ZipRoute, "zip" | "wrapperEmail" | "delivererEmail" | "bulkyDelivererEmail">>,
  pickups: Record<string, string>,
  by: string,
): Promise<{ routes: number; pickups: number }> {
  const cur = await readZipRoutes();
  const now = new Date().toISOString();
  const manual = cur.routes.filter((r) => r.source !== "auto");
  const manualZips = new Set(manual.map((r) => r.zip));
  const autos = autoRoutes
    .filter((r) => !manualZips.has(normalizeRouteZip(r.zip)))
    .map((r) => cleanRoute({ ...r, source: "auto", updatedAt: now, updatedBy: by }))
    .filter((r): r is ZipRoute => !!r);
  const hubPickups = { ...cur.hubPickups };
  let filled = 0;
  for (const [hubId, email] of Object.entries(pickups)) {
    if (!hubPickups[hubId] && normalizeEmail(email)) {
      hubPickups[hubId] = normalizeEmail(email);
      filled += 1;
    }
  }
  await writeTable({ ...cur, routes: [...manual, ...autos], hubPickups }, by);
  return { routes: autos.length, pickups: filled };
}

/**
 * Fill missing routes / empty hub pickups without wiping other auto routes.
 * Used when opening a subset of ZIPs so the rest of the table stays intact.
 */
export async function mergeAutoAllocation(
  autoRoutes: Array<Pick<ZipRoute, "zip" | "wrapperEmail" | "delivererEmail" | "bulkyDelivererEmail">>,
  pickups: Record<string, string>,
  by: string,
): Promise<{ routes: number; pickups: number }> {
  const cur = await readZipRoutes();
  const now = new Date().toISOString();
  const byZip = new Map(cur.routes.map((r) => [r.zip, r]));
  let routes = 0;
  for (const raw of autoRoutes) {
    const zip = normalizeRouteZip(raw.zip);
    const existing = byZip.get(zip);
    if (existing && existing.source !== "auto") continue;
    if (existing) continue;
    const route = cleanRoute({ ...raw, source: "auto", updatedAt: now, updatedBy: by });
    if (!route) continue;
    byZip.set(route.zip, route);
    routes += 1;
  }
  const hubPickups = { ...cur.hubPickups };
  let filled = 0;
  for (const [hubId, email] of Object.entries(pickups)) {
    if (!hubPickups[hubId] && normalizeEmail(email)) {
      hubPickups[hubId] = normalizeEmail(email);
      filled += 1;
    }
  }
  await writeTable({ ...cur, routes: [...byZip.values()], hubPickups }, by);
  return { routes, pickups: filled };
}

/** Upsert one assignment for many ZIPs at once. */
export async function saveZipRoutes(
  zips: string[],
  people: { wrapperEmail: string; delivererEmail?: string; bulkyDelivererEmail?: string; notes?: string },
  by: string,
): Promise<{ saved: string[] }> {
  const now = new Date().toISOString();
  const cur = await readZipRoutes();
  const byZip = new Map(cur.routes.map((r) => [r.zip, r]));
  const saved: string[] = [];
  for (const z of zips) {
    const route = cleanRoute({ zip: z, ...people, source: "manual", updatedAt: now, updatedBy: by });
    if (!route) continue;
    byZip.set(route.zip, route);
    saved.push(route.zip);
  }
  await writeTable({ ...cur, routes: [...byZip.values()] }, by);
  return { saved };
}

export async function removeZipRoutes(zips: string[], by: string): Promise<void> {
  const drop = new Set(zips.map(normalizeRouteZip));
  const cur = await readZipRoutes();
  await writeTable({ ...cur, routes: cur.routes.filter((r) => !drop.has(r.zip)) }, by);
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
