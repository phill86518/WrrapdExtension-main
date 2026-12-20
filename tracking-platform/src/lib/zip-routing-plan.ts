import { listCourierDrivers, listWrapstars } from "./data";
import { getWrapstarProfile } from "./wrapstar-profiles";
import { isWrapOnly } from "./metros";
import { ALLOCATION_RADIUS_MILES } from "./allocation";
import { distanceBetweenZipsMiles } from "./zip-centroids-us";
import { fetchDeliveryHubReport, checkDeliveryHubZip, type DeliveryHubRow } from "./delivery-hubs-admin";
import { fetchAllowedZipCodes } from "./wrrapd-zip-codes-admin";
import {
  mergeAutoAllocation,
  normalizeEmail,
  normalizeRouteZip,
  readZipRoutes,
  type ZipRoute,
  type ZipRouteTable,
} from "./zip-routes";
import type { DeliveryDriver, WrapStar } from "./types";

/** People who can be routed today: onboarded wrappers and approved deliverers, each with an email. */
export type ActiveStaff = {
  wrappers: WrapStar[];
  couriers: DeliveryDriver[];
};

export async function loadActiveStaff(): Promise<ActiveStaff> {
  const [wrapstars, drivers] = await Promise.all([listWrapstars(), listCourierDrivers()]);
  const wrappers: WrapStar[] = [];
  for (const w of wrapstars) {
    if (!normalizeEmail(w.email)) continue;
    const p = await getWrapstarProfile(w.id);
    if (p.onboardingStatus === "approved") wrappers.push(w);
  }
  const couriers = drivers.filter((d) => d.status === "approved" && normalizeEmail(d.email));
  return { wrappers, couriers };
}

function miles(zip: string, home: string, service?: string[]): number {
  if ((service || []).includes(zip)) return 0;
  const d = distanceBetweenZipsMiles(zip, home);
  return d == null ? Number.POSITIVE_INFINITY : d;
}

function wrapperByEmail(staff: ActiveStaff, email: string): WrapStar | undefined {
  const e = normalizeEmail(email);
  const mine = staff.wrappers.filter((w) => normalizeEmail(w.email) === e);
  return mine.find((w) => w.hireRole !== "wraprider") || mine[0];
}

function courierByEmail(staff: ActiveStaff, email: string): DeliveryDriver | undefined {
  const e = normalizeEmail(email);
  const mine = staff.couriers.filter((d) => normalizeEmail(d.email) === e);
  return mine.find((d) => d.hireRole !== "wraprider") || mine[0];
}

function nearestCourier(staff: ActiveStaff, zip: string): DeliveryDriver | undefined {
  return staff.couriers
    .map((d) => ({ d, m: miles(zip, d.homePostalCode, d.servicePostalCodes) }))
    .filter((x) => x.m <= ALLOCATION_RADIUS_MILES)
    .sort((a, b) => a.m - b.m || a.d.name.localeCompare(b.d.name))[0]?.d;
}

/** Hub → ZIPs it serves (assigned or nearest), from the pay server; falls back to one check per ZIP. */
export async function hubByZip(openZips: string[]): Promise<{ hubs: DeliveryHubRow[]; byZip: Map<string, string> }> {
  const report = await fetchDeliveryHubReport();
  const byZip = new Map<string, string>();
  const hasServed = report.hubs.some((h) => Array.isArray(h.servedZips));
  if (hasServed) {
    for (const h of report.hubs) for (const z of h.servedZips || []) byZip.set(z, h.id);
  } else {
    for (let i = 0; i < openZips.length; i += 10) {
      const batch = openZips.slice(i, i + 10);
      const res = await Promise.all(batch.map((z) => checkDeliveryHubZip(z).catch(() => null)));
      res.forEach((r, j) => {
        if (r?.hubId) byZip.set(batch[j]!, r.hubId);
      });
    }
  }
  return { hubs: report.hubs, byZip };
}

export type AutoPlan = {
  routes: Array<Pick<ZipRoute, "zip" | "wrapperEmail" | "delivererEmail" | "bulkyDelivererEmail">>;
  pickups: Record<string, string>;
  unfilled: string[];
};

/**
 * Proposed staffing for every open ZIP without a manual route.
 * WrapStar: nearest onboarded wrapper within the allocation radius, preferring one who also delivers,
 * spreading ZIPs across equally close wrappers. Deliverer: the wrapper when they deliver, else their
 * assigned JoyRider, else the nearest approved deliverer. Bulky: a vehicle when the deliverer has none.
 */
export function planAutoAllocation(
  openZips: string[],
  table: ZipRouteTable,
  staff: ActiveStaff,
  hubs: DeliveryHubRow[],
): AutoPlan {
  const manual = new Set(table.routes.filter((r) => r.source !== "auto").map((r) => r.zip));
  const load = new Map<string, number>();
  for (const r of table.routes) {
    if (r.source !== "auto") load.set(r.wrapperEmail, (load.get(r.wrapperEmail) || 0) + 1);
  }
  const routes: AutoPlan["routes"] = [];
  const unfilled: string[] = [];

  for (const zip of [...openZips].sort()) {
    if (manual.has(zip)) continue;
    const ranked = staff.wrappers
      .map((w) => ({ w, m: miles(zip, w.homePostalCode, w.servicePostalCodes), hybrid: !isWrapOnly(w) }))
      .filter((x) => x.m <= ALLOCATION_RADIUS_MILES);
    if (!ranked.length) {
      unfilled.push(zip);
      continue;
    }
    const closest = Math.min(...ranked.map((x) => x.m));
    ranked.sort((a, b) => {
      const aNear = a.m - closest <= 9 ? 0 : 1;
      const bNear = b.m - closest <= 9 ? 0 : 1;
      if (aNear !== bNear) return aNear - bNear;
      if (a.hybrid !== b.hybrid) return a.hybrid ? -1 : 1;
      const la = load.get(normalizeEmail(a.w.email)) || 0;
      const lb = load.get(normalizeEmail(b.w.email)) || 0;
      if (Math.round(a.m) !== Math.round(b.m)) return a.m - b.m;
      if (la !== lb) return la - lb;
      return a.w.allocationRank - b.w.allocationRank;
    });
    const w = ranked[0]!.w;
    const wrapperEmail = normalizeEmail(w.email);
    load.set(wrapperEmail, (load.get(wrapperEmail) || 0) + 1);

    const partner = w.assignedDriverId ? staff.couriers.find((d) => d.id === w.assignedDriverId) : undefined;
    let delivererEmail = "";
    let bulkyDelivererEmail: string | undefined;
    if (!isWrapOnly(w)) {
      delivererEmail = wrapperEmail;
      if (w.hasVehicle === false) {
        const v = partner || nearestCourier(staff, zip);
        if (v) bulkyDelivererEmail = normalizeEmail(v.email);
      }
    } else {
      const c = partner || nearestCourier(staff, zip);
      if (c) delivererEmail = normalizeEmail(c.email);
    }
    if (!delivererEmail) {
      unfilled.push(zip);
      continue;
    }
    routes.push({ zip, wrapperEmail, delivererEmail, bulkyDelivererEmail });
  }

  const pickups: Record<string, string> = {};
  for (const h of hubs) {
    if (!h.active || table.hubPickups[h.id]) continue;
    const c = nearestCourier(staff, h.postalCode);
    const driverWrapper = staff.wrappers
      .filter((w) => !isWrapOnly(w) && w.hasVehicle !== false)
      .map((w) => ({ w, m: miles(h.postalCode, w.homePostalCode) }))
      .filter((x) => x.m <= ALLOCATION_RADIUS_MILES)
      .sort((a, b) => a.m - b.m)[0]?.w;
    const pick = c?.email || driverWrapper?.email;
    if (pick) pickups[h.id] = normalizeEmail(pick);
  }
  return { routes, pickups, unfilled };
}

export type ZipReadiness = {
  zip: string;
  open: boolean;
  hubId?: string;
  hubName?: string;
  pickupEmail?: string;
  route?: ZipRoute;
  /** Blocking — the ZIP is not fully staffed. */
  issues: string[];
  /** Worth a look, not blocking. */
  warnings: string[];
};

/** Every open ZIP needs: an active hub, a pickup person at that hub, an active WrapStar, an active deliverer. */
export function assessZips(input: {
  openZips: string[];
  table: ZipRouteTable;
  staff: ActiveStaff;
  hubs: DeliveryHubRow[];
  hubOf: Map<string, string>;
  nameOf: (email: string) => string;
}): ZipReadiness[] {
  const { openZips, table, staff, hubs, hubOf, nameOf } = input;
  const routeOf = new Map(table.routes.map((r) => [r.zip, r]));
  const open = new Set(openZips);
  const all = [...new Set([...openZips, ...table.routes.map((r) => r.zip)])].sort();

  return all.map((zip) => {
    const issues: string[] = [];
    const warnings: string[] = [];
    const route = routeOf.get(zip);
    const isOpen = open.has(zip);
    const hubId = hubOf.get(zip);
    const hub = hubId ? hubs.find((h) => h.id === hubId) : undefined;
    const pickupEmail = hub ? table.hubPickups[hub.id] : undefined;

    if (!isOpen) {
      warnings.push("Routed but not open to shoppers — remove the route or open the ZIP");
      return { zip, open: false, route, issues, warnings };
    }
    if (!hub) issues.push("No hub serves this ZIP");
    else if (!hub.active) issues.push(`Hub ${hub.name} is inactive`);
    if (hub && !pickupEmail) issues.push(`Nobody picks up at ${hub.name}`);
    else if (pickupEmail && !courierByEmail(staff, pickupEmail) && !wrapperByEmail(staff, pickupEmail)) {
      issues.push(`Pickup person ${nameOf(pickupEmail)} is not active yet`);
    }

    if (!route) {
      issues.push("No WrapStar or deliverer");
    } else {
      const w = wrapperByEmail(staff, route.wrapperEmail);
      if (!w) issues.push(`WrapStar ${nameOf(route.wrapperEmail)} is not onboarded yet`);
      const selfDelivers = route.delivererEmail === route.wrapperEmail;
      if (selfDelivers) {
        if (w && isWrapOnly(w)) issues.push(`${w.name} is wrap-only but set to deliver`);
        if (w && w.hasVehicle === false && !route.bulkyDelivererEmail) {
          warnings.push(`${w.name} has no vehicle — set a bulky-package deliverer`);
        }
      } else if (!courierByEmail(staff, route.delivererEmail)) {
        issues.push(`Deliverer ${nameOf(route.delivererEmail)} is not an approved deliverer yet`);
      }
      if (route.bulkyDelivererEmail && !courierByEmail(staff, route.bulkyDelivererEmail)) {
        issues.push(`Bulky deliverer ${nameOf(route.bulkyDelivererEmail)} is not an approved deliverer yet`);
      }
      if (w) {
        const m = miles(zip, w.homePostalCode, w.servicePostalCodes);
        if (m > ALLOCATION_RADIUS_MILES && Number.isFinite(m)) {
          warnings.push(`${w.name} lives ${Math.round(m)} miles away`);
        }
      }
    }
    return { zip, open: true, hubId, hubName: hub?.name, pickupEmail, route, issues, warnings };
  });
}

export type OpenGateResult = {
  ready: string[];
  blocked: Array<{ zip: string; issues: string[] }>;
};

/**
 * Gate for newly opened shopper ZIPs. Each ZIP must already have:
 * an active hub (or the hub being assigned in this same open), a pickup person
 * at that hub, an onboarded WrapStar, and an approved deliverer.
 * Existing open ZIPs are not re-checked here — only candidates being opened.
 */
export function evaluateOpenCandidates(input: {
  candidateZips: string[];
  alreadyOpen: Set<string>;
  table: ZipRouteTable;
  staff: ActiveStaff;
  hubs: DeliveryHubRow[];
  hubOf: Map<string, string>;
  /** Hub chosen in the same open request; treated as serving every candidate. */
  pendingHubId?: string;
}): OpenGateResult {
  const { candidateZips, alreadyOpen, table, staff, hubs, hubOf, pendingHubId } = input;
  const pending = pendingHubId ? hubs.find((h) => h.id === pendingHubId) : undefined;
  const routeOf = new Map(table.routes.map((r) => [r.zip, r]));
  const ready: string[] = [];
  const blocked: OpenGateResult["blocked"] = [];

  for (const raw of candidateZips) {
    const zip = String(raw || "").replace(/\D/g, "").slice(0, 5);
    if (zip.length !== 5) continue;
    if (alreadyOpen.has(zip)) {
      ready.push(zip);
      continue;
    }

    const issues: string[] = [];
    const hubId = pending?.id || hubOf.get(zip);
    const hub = hubId ? hubs.find((h) => h.id === hubId) : undefined;
    const pickupEmail = hub ? table.hubPickups[hub.id] : undefined;
    const route = routeOf.get(zip);

    if (!hub) issues.push("No hub");
    else if (!hub.active) issues.push(`Hub ${hub.name} is inactive`);
    if (hub && !pickupEmail) issues.push(`Nobody picks up at ${hub.name}`);
    else if (pickupEmail && !courierByEmail(staff, pickupEmail) && !wrapperByEmail(staff, pickupEmail)) {
      issues.push("Pickup person is not active yet");
    }

    if (!route) {
      issues.push("No WrapStar / deliverer route — set it on Delivery routing first");
    } else {
      const w = wrapperByEmail(staff, route.wrapperEmail);
      if (!w) issues.push("WrapStar is not onboarded yet");
      const selfDelivers = route.delivererEmail === route.wrapperEmail;
      if (selfDelivers) {
        if (w && isWrapOnly(w)) issues.push(`${w.name} is wrap-only but set to deliver`);
      } else if (!courierByEmail(staff, route.delivererEmail)) {
        issues.push("Deliverer is not approved yet");
      }
    }

    if (issues.length) blocked.push({ zip, issues });
    else ready.push(zip);
  }

  return { ready, blocked };
}

/** Short admin-facing summary of blocked opens. */
export function formatOpenBlockMessage(blocked: OpenGateResult["blocked"], limit = 8): string {
  if (!blocked.length) return "";
  const lines = blocked.slice(0, limit).map((b) => `${b.zip}: ${b.issues.join("; ")}`);
  const more = blocked.length > limit ? ` (+${blocked.length - limit} more)` : "";
  return `Blocked ${blocked.length} ZIP${blocked.length === 1 ? "" : "s"} — each open ZIP needs a hub, hub pickup, WrapStar, and deliverer. ${lines.join(" · ")}${more}`;
}

export type PrepareOpenResult = OpenGateResult & {
  table: ZipRouteTable;
  hubs: DeliveryHubRow[];
  hubOf: Map<string, string>;
  staff: ActiveStaff;
  autoRoutes: number;
  autoPickups: number;
};

/**
 * Before opening ZIPs: fill empty hub pickups and missing routes via Auto-allocate
 * for the candidates, then return which ones are ready vs blocked.
 */
export async function prepareOpenCandidates(
  candidateZips: string[],
  pendingHubId: string,
  by: string,
): Promise<PrepareOpenResult> {
  const zips = [...new Set(candidateZips.map(normalizeRouteZip).filter((z) => z.length === 5))];
  const [allowed, table0, staff, hubInfo] = await Promise.all([
    fetchAllowedZipCodes(),
    readZipRoutes(),
    loadActiveStaff(),
    hubByZip([]),
  ]);
  const hubs = hubInfo.hubs;
  const hub = hubs.find((h) => h.id === pendingHubId);
  if (!hub) {
    return {
      ready: [],
      blocked: zips.map((zip) => ({ zip, issues: ["Choose an active delivery hub"] })),
      table: table0,
      hubs,
      hubOf: hubInfo.byZip,
      staff,
      autoRoutes: 0,
      autoPickups: 0,
    };
  }
  if (!hub.active) {
    return {
      ready: [],
      blocked: zips.map((zip) => ({ zip, issues: [`Hub ${hub.name} is inactive`] })),
      table: table0,
      hubs,
      hubOf: hubInfo.byZip,
      staff,
      autoRoutes: 0,
      autoPickups: 0,
    };
  }

  // Plan only for candidates that still need a route; merge so other auto routes stay put.
  // Empty need still runs the planner so empty hub pickups can be filled.
  const need = zips.filter((z) => !table0.routes.some((r) => r.zip === z));
  const plan = planAutoAllocation(need, table0, staff, hubs);
  const applied = await mergeAutoAllocation(plan.routes, plan.pickups, by);
  const table = await readZipRoutes();
  const hubOf = new Map(hubInfo.byZip);
  for (const z of zips) hubOf.set(z, hub.id);

  const gate = evaluateOpenCandidates({
    candidateZips: zips,
    alreadyOpen: new Set(allowed.allowedZipCodes),
    table,
    staff,
    hubs,
    hubOf,
    pendingHubId: hub.id,
  });

  return {
    ...gate,
    table,
    hubs,
    hubOf,
    staff,
    autoRoutes: applied.routes,
    autoPickups: applied.pickups,
  };
}
