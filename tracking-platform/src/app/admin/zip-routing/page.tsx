import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { listWrapstars, listCourierDrivers } from "@/lib/data";
import { listWrapstarApplications } from "@/lib/wrapstar-applications-admin";
import { listDriverApplications } from "@/lib/driver-applications-admin";
import { listWrapriderApplications } from "@/lib/wraprider-applications-admin";
import { fetchAllowedZipCodes } from "@/lib/wrrapd-zip-codes-admin";
import { JOYRIDER_LABEL, WRAPRIDER_LABEL } from "@/lib/role-labels";
import {
  BULKY_LONGEST_IN,
  BULKY_SUM_IN,
  applyAutoAllocation,
  normalizeEmail,
  readZipRoutes,
  removeZipRoutes,
  saveHubPickup,
  saveZipRoutes,
} from "@/lib/zip-routes";
import { assessZips, hubByZip, loadActiveStaff, planAutoAllocation } from "@/lib/zip-routing-plan";

export const dynamic = "force-dynamic";

const BASE = "/admin/zip-routing";
const CLOSED_STATUSES = new Set(["rejected", "declined", "suspended"]);

function pick(v: string | string[] | undefined): string | undefined {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return undefined;
}

function zipsFrom(raw: string): string[] {
  return [...new Set((raw.match(/\d{5}/g) || []).map((z) => z.slice(0, 5)))];
}

function back(kind: "ok" | "err", text: string): never {
  redirect(`${BASE}?${kind}=${encodeURIComponent(text)}`);
}

async function adminId(): Promise<string | null> {
  const session = await getSession();
  if (!session || session.role !== "admin") return null;
  return session.userId || "admin";
}

async function saveAction(formData: FormData) {
  "use server";
  const by = await adminId();
  if (!by) return;
  const zips = zipsFrom(String(formData.get("zips") || ""));
  const wrapperEmail = normalizeEmail(String(formData.get("wrapperEmail") || ""));
  const delivererEmail = normalizeEmail(String(formData.get("delivererEmail") || "")) || wrapperEmail;
  const bulkyDelivererEmail = normalizeEmail(String(formData.get("bulkyDelivererEmail") || ""));
  const notes = String(formData.get("notes") || "").trim();
  if (!zips.length || !wrapperEmail) back("err", "Enter at least one 5-digit ZIP and pick the WrapStar.");
  const { saved } = await saveZipRoutes(zips, { wrapperEmail, delivererEmail, bulkyDelivererEmail, notes }, by);
  revalidatePath(BASE);
  back("ok", `Saved ${saved.length} ZIP${saved.length === 1 ? "" : "s"} as a manual override.`);
}

async function clearAction(formData: FormData) {
  "use server";
  const by = await adminId();
  if (!by) return;
  const zips = formData.getAll("zip").map(String);
  if (!zips.length) back("err", "Tick the ZIPs to clear.");
  await removeZipRoutes(zips, by);
  revalidatePath(BASE);
  back("ok", `Cleared ${zips.length} ZIP${zips.length === 1 ? "" : "s"}. Run Auto-allocate to refill them.`);
}

async function pickupAction(formData: FormData) {
  "use server";
  const by = await adminId();
  if (!by) return;
  const hubId = String(formData.get("hubId") || "");
  if (!hubId) back("err", "Unknown hub.");
  await saveHubPickup(hubId, String(formData.get("pickupEmail") || ""), by);
  revalidatePath(BASE);
  back("ok", "Hub pickup saved.");
}

async function autoAction() {
  "use server";
  const by = await adminId();
  if (!by) return;
  const [allowed, table, staff] = await Promise.all([fetchAllowedZipCodes(), readZipRoutes(), loadActiveStaff()]);
  const { hubs } = await hubByZip(allowed.allowedZipCodes);
  const plan = planAutoAllocation(allowed.allowedZipCodes, table, staff, hubs);
  const res = await applyAutoAllocation(plan.routes, plan.pickups, by);
  revalidatePath(BASE);
  revalidatePath("/admin/allocations");
  back(
    "ok",
    `Auto-allocated ${res.routes} ZIP${res.routes === 1 ? "" : "s"} and filled ${res.pickups} hub pickup${
      res.pickups === 1 ? "" : "s"
    }. Manual overrides were kept.${
      plan.unfilled.length
        ? ` ${plan.unfilled.length} open ZIP${plan.unfilled.length === 1 ? " has" : "s have"} nobody active within range.`
        : ""
    }`,
  );
}

type Person = { email: string; name: string; tags: string[] };

function PersonSelect({
  name,
  value,
  blank,
  people,
}: {
  name: string;
  value?: string;
  blank: string;
  people: Person[];
}) {
  return (
    <select name={name} defaultValue={value || ""} className="mt-1 w-full rounded border bg-white px-2 py-2 text-sm">
      <option value="">{blank}</option>
      {people.map((p) => (
        <option key={p.email} value={p.email}>
          {p.name} — {p.tags.join(", ")}
        </option>
      ))}
    </select>
  );
}

export default async function AdminZipRoutingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await adminId())) redirect(`/admin?next=${encodeURIComponent(BASE)}`);
  const sp = await searchParams;
  const ok = pick(sp.ok);
  const err = pick(sp.err);
  const editZip = pick(sp.zip) || "";
  const showAll = pick(sp.show) === "all";
  const prefill = {
    zips: zipsFrom(pick(sp.zips) || "").join(" "),
    wrapperEmail: normalizeEmail(pick(sp.wrap)),
    delivererEmail: normalizeEmail(pick(sp.deliver)),
    bulkyDelivererEmail: normalizeEmail(pick(sp.bulky)),
    notes: (pick(sp.notes) || "").slice(0, 200),
  };

  const [table, staff, wrapstars, couriers, wsApps, drvApps, wrApps, allowed] = await Promise.all([
    readZipRoutes(),
    loadActiveStaff(),
    listWrapstars(),
    listCourierDrivers(),
    listWrapstarApplications().catch(() => []),
    listDriverApplications().catch(() => []),
    listWrapriderApplications().catch(() => []),
    fetchAllowedZipCodes().catch(() => null),
  ]);
  const openZips = allowed?.allowedZipCodes || [];
  const hubResult = await hubByZip(openZips).then(
    (v) => ({ ...v, error: "" }),
    (e: unknown) => ({ hubs: [], byZip: new Map<string, string>(), error: e instanceof Error ? e.message : String(e) }),
  );
  const hubLoadError = hubResult.error;
  const hubInfo = hubResult;

  const people = new Map<string, Person>();
  const addPerson = (emailRaw: string | undefined, name: string, tag: string) => {
    const email = normalizeEmail(emailRaw);
    if (!email) return;
    const p = people.get(email) || { email, name: name || email, tags: [] };
    if (!p.tags.includes(tag)) p.tags.push(tag);
    people.set(email, p);
  };
  for (const w of wrapstars) {
    addPerson(w.email, w.name, w.hireRole === "wraprider" ? `${WRAPRIDER_LABEL} (wraps)` : "WrapStar");
  }
  for (const d of couriers) {
    if (d.status === "approved") {
      addPerson(d.email, d.name, d.hireRole === "wraprider" ? `${WRAPRIDER_LABEL} (delivers)` : JOYRIDER_LABEL);
    }
  }
  const applicantTag = (label: string, status: string) => `${label} applicant · ${status}`;
  for (const a of wsApps) {
    if (!CLOSED_STATUSES.has(a.status) && a.status !== "active") addPerson(a.email, a.fullName, applicantTag("WrapStar", a.status));
  }
  for (const a of drvApps) {
    if (!CLOSED_STATUSES.has(a.status) && a.status !== "active") addPerson(a.email, a.fullName, applicantTag(JOYRIDER_LABEL, a.status));
  }
  for (const a of wrApps) {
    if (!CLOSED_STATUSES.has(a.status) && a.status !== "active") addPerson(a.email, a.fullName, applicantTag(WRAPRIDER_LABEL, a.status));
  }
  const personList = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (email: string | undefined) => (email ? people.get(email)?.name || email : "");

  const rows = assessZips({
    openZips,
    table,
    staff,
    hubs: hubInfo.hubs,
    hubOf: hubInfo.byZip,
    nameOf: (e) => nameOf(e),
  });
  const openRows = rows.filter((r) => r.open);
  const ready = openRows.filter((r) => r.issues.length === 0).length;
  const incomplete = openRows.length - ready;
  const stale = rows.filter((r) => !r.open);
  const visible = (showAll ? rows : rows.filter((r) => r.issues.length || r.warnings.length || !r.open)).sort(
    (a, b) => Number(b.issues.length > 0) - Number(a.issues.length > 0) || a.zip.localeCompare(b.zip),
  );
  const editing = table.routes.find((r) => r.zip === editZip);
  const activeHubs = hubInfo.hubs.filter((h) => h.active);
  const servedCount = new Map<string, number>();
  for (const id of hubInfo.byZip.values()) servedCount.set(id, (servedCount.get(id) || 0) + 1);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold text-slate-900">Delivery routing by ZIP</h1>
      <p className="mt-1 text-sm text-slate-600">
        Every ZIP open to shoppers needs four things: a hub the retailer ships to, someone who picks up at that
        hub, a WrapStar, and a deliverer (the WrapStar when they deliver). <strong>Auto-allocate</strong> fills
        every ZIP you have not overridden from active, onboarded people within 15 miles; anything you save below
        is a manual override and auto never changes it. Bulky packages (longest side over {BULKY_LONGEST_IN} in, or
        L+W+H over {BULKY_SUM_IN} in) go to the bulky deliverer when one is set. Hubs and which ZIPs are open are
        managed under{" "}
        <Link href="/admin/zip-codes" className="underline">
          Allowed ZIP codes
        </Link>
        .
      </p>

      {ok ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{ok}</p>
      ) : null}
      {err ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{err}</p>
      ) : null}
      {hubLoadError ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
          Could not load hubs: {hubLoadError}
        </p>
      ) : null}

      <section
        className={`mt-4 flex flex-wrap items-center gap-4 rounded-xl border p-4 shadow-sm ${
          incomplete ? "border-rose-200 bg-rose-50" : "border-emerald-200 bg-emerald-50"
        }`}
      >
        <div className="text-sm">
          <p className="text-lg font-semibold text-slate-900">
            {ready} of {openRows.length} open ZIPs fully staffed
          </p>
          <p className="text-slate-700">
            {incomplete
              ? `${incomplete} open ZIP${incomplete === 1 ? " is" : "s are"} missing a hub, pickup, WrapStar, or deliverer.`
              : "Every open ZIP has a hub, a pickup person, a WrapStar, and a deliverer."}
            {stale.length ? ` ${stale.length} route${stale.length === 1 ? " is" : "s are"} for ZIPs that are not open.` : ""}
          </p>
        </div>
        <form action={autoAction} className="ml-auto">
          <button className="rounded-lg bg-[#0c0638] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16104a]">
            Auto-allocate
          </button>
        </form>
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Hub pickups</h2>
        <p className="mt-1 text-xs text-slate-600">Who collects retailer packages at each hub and brings them to the WrapStar.</p>
        <div className="mt-3 space-y-2">
          {activeHubs.map((h) => (
            <form key={h.id} action={pickupAction} className="grid items-end gap-2 md:grid-cols-[1fr_20rem_auto]">
              <input type="hidden" name="hubId" value={h.id} />
              <div className="text-sm">
                <p className="font-medium text-slate-900">{h.name}</p>
                <p className="text-xs text-slate-600">
                  {h.addressLine1}, {h.city} {h.state} {h.postalCode} · serves {servedCount.get(h.id) || 0} open ZIPs
                  {!table.hubPickups[h.id] && (servedCount.get(h.id) || 0) > 0 ? (
                    <span className="ml-1 font-medium text-rose-700">· nobody picks up</span>
                  ) : null}
                </p>
              </div>
              <PersonSelect people={personList} name="pickupEmail" value={table.hubPickups[h.id]} blank="Nobody yet" />
              <button className="rounded border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50">Save</button>
            </form>
          ))}
          {activeHubs.length === 0 && !hubLoadError ? <p className="text-sm text-slate-500">No active hubs.</p> : null}
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" id="override">
        <h2 className="font-semibold">{editing ? `Override ${editing.zip}` : "Override ZIPs"}</h2>
        <form action={saveAction} className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block text-sm md:col-span-2">
            ZIP codes (one or many — spaces, commas, or new lines)
            <textarea
              name="zips"
              rows={2}
              defaultValue={editing?.zip || editZip || prefill.zips}
              className="mt-1 w-full rounded border px-3 py-2 font-mono text-sm"
              placeholder="11003 11010 11580"
            />
          </label>
          <label className="block text-sm">
            WrapStar
            <PersonSelect
              people={personList}
              name="wrapperEmail"
              value={editing?.wrapperEmail || prefill.wrapperEmail}
              blank="Pick who wraps…"
            />
          </label>
          <label className="block text-sm">
            Delivers
            <PersonSelect
              people={personList}
              name="delivererEmail"
              value={
                editing
                  ? editing.delivererEmail !== editing.wrapperEmail
                    ? editing.delivererEmail
                    : ""
                  : prefill.delivererEmail
              }
              blank="The WrapStar delivers"
            />
          </label>
          <label className="block text-sm">
            Delivers bulky packages
            <PersonSelect
              people={personList}
              name="bulkyDelivererEmail"
              value={editing?.bulkyDelivererEmail || prefill.bulkyDelivererEmail}
              blank="Same as Delivers"
            />
          </label>
          <label className="block text-sm">
            Notes
            <input
              name="notes"
              defaultValue={editing?.notes || prefill.notes}
              className="mt-1 w-full rounded border px-3 py-2 text-sm"
              placeholder="Delivers by subway"
            />
          </label>
          <div className="md:col-span-2">
            <button className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
              Save override
            </button>
            {editing || editZip ? (
              <Link href={BASE} className="ml-3 text-sm underline">
                Cancel
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">{showAll ? "All ZIPs" : "ZIPs that need attention"}</h2>
        <Link href={showAll ? BASE : `${BASE}?show=all`} className="text-sm underline">
          {showAll ? "Show only ZIPs that need attention" : `Show all ${rows.length}`}
        </Link>
      </div>
      <form action={clearAction} className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[60rem] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="w-8 px-3 py-2" />
              <th className="px-3 py-2">ZIP</th>
              <th className="px-3 py-2">Hub</th>
              <th className="px-3 py-2">Pickup</th>
              <th className="px-3 py-2">WrapStar</th>
              <th className="px-3 py-2">Delivers</th>
              <th className="px-3 py-2">Bulky</th>
              <th className="px-3 py-2">Set by</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-slate-500">
                  {showAll ? "No open ZIPs." : "Nothing needs attention."}
                </td>
              </tr>
            ) : null}
            {visible.map((r) => {
              const route = r.route;
              return (
                <tr
                  key={r.zip}
                  className={`border-t border-slate-100 align-top ${r.issues.length ? "bg-rose-50/40" : ""}`}
                >
                  <td className="px-3 py-2">
                    {route ? <input type="checkbox" name="zip" value={r.zip} aria-label={`Select ${r.zip}`} /> : null}
                  </td>
                  <td className="px-3 py-2 font-mono">
                    <Link href={`${BASE}?zip=${r.zip}#override`} className="underline">
                      {r.zip}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{r.hubName || "—"}</td>
                  <td className="px-3 py-2">{r.pickupEmail ? nameOf(r.pickupEmail) : "—"}</td>
                  <td className="px-3 py-2">{route ? nameOf(route.wrapperEmail) : "—"}</td>
                  <td className="px-3 py-2">
                    {!route ? "—" : route.delivererEmail === route.wrapperEmail ? "WrapStar delivers" : nameOf(route.delivererEmail)}
                  </td>
                  <td className="px-3 py-2">{route?.bulkyDelivererEmail ? nameOf(route.bulkyDelivererEmail) : "—"}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {route ? (route.source === "auto" ? "Auto" : "Manual") : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {r.issues.length === 0 && r.warnings.length === 0 ? (
                      <span className="font-medium text-emerald-700">Ready</span>
                    ) : null}
                    {r.issues.map((t) => (
                      <span key={t} className="block font-medium text-rose-700">
                        {t}
                      </span>
                    ))}
                    {r.warnings.map((t) => (
                      <span key={t} className="block text-amber-700">
                        {t}
                      </span>
                    ))}
                    {route?.notes ? <span className="block text-slate-500">{route.notes}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.some((r) => r.route) ? (
          <div className="border-t border-slate-100 px-3 py-2">
            <button className="rounded border border-rose-300 bg-white px-3 py-1.5 text-sm text-rose-800 hover:bg-rose-50">
              Clear ticked routes
            </button>
            <span className="ml-2 text-xs text-slate-500">Cleared ZIPs go back to Auto-allocate on the next run.</span>
          </div>
        ) : null}
      </form>
    </div>
  );
}
