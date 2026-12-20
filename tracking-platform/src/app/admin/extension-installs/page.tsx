import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

type InstallRow = {
  installId: string;
  extensionVersion?: string;
  firstSeen?: string;
  lastSeen?: string;
  email?: string;
  lastPaidAt?: string;
  heartbeats?: number;
  os?: string;
  browser?: string;
  country?: string;
  region?: string;
  city?: string;
  duplicateOf?: string;
  test?: boolean;
};

const PAY_API = (process.env.WRRAPD_PAY_API_ORIGIN || "https://api.wrrapd.com").replace(/\/$/, "");
const DAY = 24 * 60 * 60 * 1000;

async function loadInstalls(): Promise<InstallRow[] | null> {
  const key = process.env.WRRAPD_PAY_INTERNAL_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetch(`${PAY_API}/api/internal/extension-installs`, {
      headers: { "X-Wrrapd-Internal-Key": key },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { installs?: InstallRow[] };
    return data.installs || [];
  } catch {
    return null;
  }
}

function countActiveSince(rows: InstallRow[], days: number) {
  const cutoff = Date.now() - days * DAY;
  return rows.filter((r) => r.lastSeen && Date.parse(r.lastSeen) > cutoff).length;
}

function fmt(iso?: string) {
  return iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York" }) : "—";
}

function place(r: InstallRow) {
  const bits = [r.city, r.region, r.country].filter(Boolean);
  return bits.length ? bits.join(", ") : "—";
}

function tally(rows: InstallRow[], pick: (r: InstallRow) => string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = pick(r) || "Unknown";
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export default async function ExtensionInstallsPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string }>;
}) {
  const session = await requireAdminSession();
  if (!session) redirect("/admin?next=/admin/extension-installs");
  const showAll = (await searchParams)?.all === "1";
  const all = await loadInstalls();
  const real = (all || []).filter((r) => !r.duplicateOf && !r.test);
  const rows = showAll ? all || [] : real;
  const active = (days: number) => countActiveSince(real, days);
  const hidden = (all || []).length - real.length;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-blue-800 underline">
          ← Command Center
        </Link>
        <h1 className="mt-2 text-3xl font-bold text-[#0f172a]">Extension installs</h1>
        <p className="mt-1 text-sm text-slate-600">
          One row per Chrome profile with Wrrapd installed. Each checks in once a day with its version; OS, browser
          and approximate city/state come from that check-in (the IP address itself is not stored). An email appears
          only after that install paid for a Wrrapd order.
        </p>
      </div>
      {all === null ? (
        <p className="text-rose-700">Could not load installs from the pay server.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            {[
              ["Real installs", real.length],
              ["Active 1 day", active(1)],
              ["Active 7 days", active(7)],
              ["Active 30 days", active(30)],
              ["Paid at least once", real.filter((r) => r.email).length],
            ].map(([label, n]) => (
              <div key={label} className="rounded-xl border border-[#1a2744]/25 bg-white px-4 py-3 shadow-sm">
                <p className="text-2xl font-bold text-[#0f172a]">{n}</p>
                <p className="text-slate-600">{label}</p>
              </div>
            ))}
          </div>
          <div className="space-y-1 text-sm text-slate-700">
            <p>
              By version: {tally(real, (r) => r.extensionVersion || "?").map(([k, n]) => `${k} (${n})`).join(" · ")}
            </p>
            <p>By OS: {tally(real, (r) => r.os || "").map(([k, n]) => `${k} (${n})`).join(" · ")}</p>
            <p>
              By state/country:{" "}
              {tally(real, (r) => [r.region, r.country].filter(Boolean).join(", "))
                .map(([k, n]) => `${k} (${n})`)
                .join(" · ")}
            </p>
            <p className="text-slate-500">
              {hidden > 0 ? (
                <>
                  {hidden} extra id{hidden === 1 ? "" : "s"} hidden: duplicates that extensions before the fix created
                  on first launch, plus test ids.{" "}
                  <Link className="underline" href={showAll ? "/admin/extension-installs" : "/admin/extension-installs?all=1"}>
                    {showAll ? "Hide them" : "Show them"}
                  </Link>
                </>
              ) : null}
            </p>
            <p className="text-slate-500">
              The Chrome Web Store &ldquo;users&rdquo; number is Google&rsquo;s own weekly estimate and will not match
              this list exactly.
            </p>
          </div>
          <table className="w-full rounded-xl bg-white text-left text-sm shadow-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="p-2">Install</th>
                <th className="p-2">Version</th>
                <th className="p-2">OS / browser</th>
                <th className="p-2">Approx. location</th>
                <th className="p-2">First seen</th>
                <th className="p-2">Last seen</th>
                <th className="p-2">Paid by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.installId}
                  className={`border-b last:border-0 ${r.duplicateOf || r.test ? "text-slate-400" : ""}`}
                >
                  <td className="p-2 font-mono">
                    {r.installId.slice(0, 8)}
                    {r.duplicateOf ? ` (dup of ${r.duplicateOf.slice(0, 8)})` : r.test ? " (test)" : ""}
                  </td>
                  <td className="p-2">{r.extensionVersion || "—"}</td>
                  <td className="p-2">{[r.os, r.browser].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="p-2">{place(r)}</td>
                  <td className="p-2">{fmt(r.firstSeen)}</td>
                  <td className="p-2">{fmt(r.lastSeen)}</td>
                  <td className="p-2">{r.email ? `${r.email} · ${fmt(r.lastPaidAt)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
