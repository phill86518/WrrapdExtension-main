import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { listWrapstars, listCourierDrivers } from "@/lib/data";
import { listWrapstarApplications } from "@/lib/wrapstar-applications-admin";
import { listDriverApplications } from "@/lib/driver-applications-admin";
import { listWrapriderApplications } from "@/lib/wraprider-applications-admin";
import { fetchAllowedZipCodes } from "@/lib/wrrapd-zip-codes-admin";
import { checkDeliveryHubZip } from "@/lib/delivery-hubs-admin";
import { JOYRIDER_LABEL, WRAPRIDER_LABEL } from "@/lib/role-labels";
import {
  BULKY_LONGEST_IN,
  BULKY_SUM_IN,
  findCourierRow,
  findWrapperRow,
  normalizeEmail,
  readZipRoutes,
  removeZipRoutes,
  saveZipRoutes,
  type ZipRoute,
} from "@/lib/zip-routes";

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

async function saveAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const zips = zipsFrom(String(formData.get("zips") || ""));
  const wrapperEmail = normalizeEmail(String(formData.get("wrapperEmail") || ""));
  const delivererEmail = normalizeEmail(String(formData.get("delivererEmail") || "")) || wrapperEmail;
  const bulkyDelivererEmail = normalizeEmail(String(formData.get("bulkyDelivererEmail") || ""));
  const notes = String(formData.get("notes") || "").trim();
  if (!zips.length || !wrapperEmail) {
    redirect(`${BASE}?err=${encodeURIComponent("Enter at least one 5-digit ZIP and pick who wraps.")}`);
  }
  const { saved } = await saveZipRoutes(
    zips,
    { wrapperEmail, delivererEmail, bulkyDelivererEmail, notes },
    session.userId || "admin",
  );
  revalidatePath(BASE);
  redirect(`${BASE}?ok=${encodeURIComponent(`Saved ${saved.length} ZIP${saved.length === 1 ? "" : "s"}.`)}`);
}

async function removeAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const zips = formData.getAll("zip").map(String);
  if (!zips.length) redirect(`${BASE}?err=${encodeURIComponent("Tick the ZIPs to remove.")}`);
  await removeZipRoutes(zips, session.userId || "admin");
  revalidatePath(BASE);
  redirect(`${BASE}?ok=${encodeURIComponent(`Removed ${zips.length} ZIP${zips.length === 1 ? "" : "s"}.`)}`);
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
  const session = await getSession();
  if (!session || session.role !== "admin") {
    redirect(`/admin?next=${encodeURIComponent(BASE)}`);
  }
  const sp = await searchParams;
  const ok = pick(sp.ok);
  const err = pick(sp.err);
  const editZip = pick(sp.zip) || "";
  const prefill = {
    zips: zipsFrom(pick(sp.zips) || "").join(" "),
    wrapperEmail: normalizeEmail(pick(sp.wrap)),
    delivererEmail: normalizeEmail(pick(sp.deliver)),
    bulkyDelivererEmail: normalizeEmail(pick(sp.bulky)),
    notes: (pick(sp.notes) || "").slice(0, 200),
  };

  const [table, wrapstars, couriers, wsApps, drvApps, wrApps, allowed] = await Promise.all([
    readZipRoutes(),
    listWrapstars(),
    listCourierDrivers(),
    listWrapstarApplications().catch(() => []),
    listDriverApplications().catch(() => []),
    listWrapriderApplications().catch(() => []),
    fetchAllowedZipCodes().catch(() => null),
  ]);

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
  for (const a of wsApps) {
    if (!CLOSED_STATUSES.has(a.status) && a.status !== "active") addPerson(a.email, a.fullName, `WrapStar applicant · ${a.status}`);
  }
  for (const a of drvApps) {
    if (!CLOSED_STATUSES.has(a.status) && a.status !== "active") addPerson(a.email, a.fullName, `${JOYRIDER_LABEL} applicant · ${a.status}`);
  }
  for (const a of wrApps) {
    if (!CLOSED_STATUSES.has(a.status) && a.status !== "active") addPerson(a.email, a.fullName, `${WRAPRIDER_LABEL} applicant · ${a.status}`);
  }
  const personList = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (email: string | undefined) => (email ? people.get(email)?.name || email : "");

  const routes = table.routes;
  const hubs = await Promise.all(
    routes.map((r) =>
      checkDeliveryHubZip(r.zip)
        .then((c) => c.hubName)
        .catch(() => ""),
    ),
  );

  const approvedWrap = wrapstars;
  const warnings = (r: ZipRoute): string[] => {
    const out: string[] = [];
    if (!findWrapperRow(r.wrapperEmail, approvedWrap)) out.push("wrapper not on the roster yet");
    const check = [r.delivererEmail, r.bulkyDelivererEmail].filter(
      (e): e is string => !!e && e !== r.wrapperEmail,
    );
    for (const e of check) {
      if (!findCourierRow(e, couriers)) out.push(`${nameOf(e)} not an approved deliverer yet`);
    }
    return out;
  };

  const routed = new Set(routes.map((r) => r.zip));
  const unrouted = (allowed?.allowedZipCodes || []).filter((z) => !routed.has(z)).sort();
  const editing = routes.find((r) => r.zip === editZip);

  const summary = new Map<string, { wraps: number; delivers: number; bulky: number }>();
  const bump = (email: string | undefined, k: "wraps" | "delivers" | "bulky") => {
    if (!email) return;
    const s = summary.get(email) || { wraps: 0, delivers: 0, bulky: 0 };
    s[k] += 1;
    summary.set(email, s);
  };
  for (const r of routes) {
    bump(r.wrapperEmail, "wraps");
    bump(r.delivererEmail, "delivers");
    bump(r.bulkyDelivererEmail, "bulky");
  }

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold text-slate-900">Delivery routing by ZIP</h1>
      <p className="mt-1 text-sm text-slate-600">
        For each giftee ZIP: the hub the retailer ships to, who wraps, and who makes the final delivery
        (the same person when the wrapper delivers). A ZIP listed here overrides the usual 15-mile matching;
        manual assignments on an order still win. Bulky packages (longest side over {BULKY_LONGEST_IN} in, or
        L+W+H over {BULKY_SUM_IN} in, from the retailer&apos;s listed size or our box estimate) go to the bulky
        deliverer when one is set — use it for anyone who delivers by subway or on foot. Receiving hubs are
        managed under{" "}
        <Link href="/admin/zip-codes" className="underline">
          Allowed ZIP codes → Delivery hubs
        </Link>
        .
      </p>

      {ok ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{ok}</p>
      ) : null}
      {err ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{err}</p>
      ) : null}

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold">{editing ? `Edit ${editing.zip}` : "Add or update ZIPs"}</h2>
        <form action={saveAction} className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block text-sm md:col-span-2">
            ZIP codes (paste one or many — spaces, commas, or new lines)
            <textarea
              name="zips"
              rows={2}
              defaultValue={editing?.zip || prefill.zips}
              className="mt-1 w-full rounded border px-3 py-2 font-mono text-sm"
              placeholder="11003 11010 11580"
            />
          </label>
          <label className="block text-sm">
            Wraps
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
              blank="The wrapper delivers"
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
              Save routes
            </button>
            {editing ? (
              <Link href={BASE} className="ml-3 text-sm underline">
                Cancel
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      {summary.size ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="font-semibold">By person</h2>
          <ul className="mt-2 grid gap-1 text-sm md:grid-cols-2">
            {[...summary.entries()].map(([email, s]) => (
              <li key={email}>
                <strong>{nameOf(email)}</strong> — wraps {s.wraps} · delivers {s.delivers}
                {s.bulky ? ` · bulky for ${s.bulky}` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form action={removeAction} className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="w-8 px-3 py-2" />
              <th className="px-3 py-2">ZIP</th>
              <th className="px-3 py-2">Receiving hub</th>
              <th className="px-3 py-2">Wraps</th>
              <th className="px-3 py-2">Delivers</th>
              <th className="px-3 py-2">Bulky packages</th>
              <th className="px-3 py-2">Notes</th>
            </tr>
          </thead>
          <tbody>
            {routes.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                  No ZIP routes yet — every ZIP uses the usual 15-mile matching.
                </td>
              </tr>
            ) : null}
            {routes.map((r, i) => {
              const warn = warnings(r);
              return (
                <tr key={r.zip} className="border-t border-slate-100 align-top">
                  <td className="px-3 py-2">
                    <input type="checkbox" name="zip" value={r.zip} aria-label={`Select ${r.zip}`} />
                  </td>
                  <td className="px-3 py-2 font-mono">
                    <Link href={`${BASE}?zip=${r.zip}`} className="underline">
                      {r.zip}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{hubs[i] || "—"}</td>
                  <td className="px-3 py-2">{nameOf(r.wrapperEmail)}</td>
                  <td className="px-3 py-2">
                    {r.delivererEmail === r.wrapperEmail ? "Wrapper delivers" : nameOf(r.delivererEmail)}
                  </td>
                  <td className="px-3 py-2">{r.bulkyDelivererEmail ? nameOf(r.bulkyDelivererEmail) : "—"}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {r.notes || ""}
                    {warn.length ? <span className="block text-amber-700">{warn.join(" · ")}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {routes.length ? (
          <div className="border-t border-slate-100 px-3 py-2">
            <button className="rounded border border-rose-300 bg-white px-3 py-1.5 text-sm text-rose-800 hover:bg-rose-50">
              Remove ticked ZIPs
            </button>
          </div>
        ) : null}
      </form>

      {allowed ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Shopper ZIPs with no route ({unrouted.length})</h2>
          <p className="mt-1 text-xs text-slate-600">These use the usual 15-mile matching.</p>
          {unrouted.length ? (
            <p className="mt-2 font-mono text-xs leading-6 text-slate-700">{unrouted.join(" ")}</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
