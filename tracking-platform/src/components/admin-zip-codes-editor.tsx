"use client";

import dynamic from "next/dynamic";
import { useMemo, useState, useTransition } from "react";
import type { AllowedZipCodesPayload, ZipCheckResult } from "@/lib/wrrapd-zip-codes-admin";

const ZipAllowlistMap = dynamic(
  () => import("@/components/zip-allowlist-map").then((mod) => mod.ZipAllowlistMap),
  { ssr: false },
);

type HubChoice = {
  id: string;
  name: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
};

type PayloadResult = { ok: true; data: AllowedZipCodesPayload } | { ok: false; error: string };
type HubResult = { ok: true } | { ok: false; error: string };
type CheckResult = { ok: true; result: ZipCheckResult } | { ok: false; error: string };
type MutateResult =
  | { ok: true; data: AllowedZipCodesPayload; added?: number; removed?: number; countyZipCount?: number }
  | { ok: false; error: string };

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
  MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};

function stateLabel(code: string): string {
  return STATE_NAMES[code] ? `${STATE_NAMES[code]} (${code})` : code;
}

function prettyPlace(name: string): string {
  return name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (match) => match.toUpperCase());
}

function parseZipBlob(text: string): string[] {
  return String(text || "")
    .split(/[\s,;|]+/)
    .map((z) => z.replace(/\D/g, "").slice(0, 5))
    .filter((z) => z.length === 5);
}

function downloadCsv(zips: string[]) {
  const lines = ["postal_code", ...zips];
  const blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `wrrapd-allowed-zip-codes-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AdminZipCodesEditor({
  initial,
  hubs,
  countiesByState,
  countyError,
  onAddCounty,
  onAdd,
  onRemove,
  onReplace,
  onAssignZips,
  onClearZips,
  onCheck,
  onSeedFlGa,
  onSeedLaunchMetros,
}: {
  initial: AllowedZipCodesPayload;
  hubs: HubChoice[];
  countiesByState: Record<string, string[]>;
  countyError: string | null;
  onAddCounty: (state: string, county: string, hubId: string) => Promise<MutateResult>;
  onAdd: (zips: string[]) => Promise<MutateResult>;
  onRemove: (zips: string[]) => Promise<MutateResult>;
  onReplace: (zips: string[], notes?: string) => Promise<PayloadResult>;
  onAssignZips: (id: string, zipCodes: string[], mode?: "add" | "replace") => Promise<HubResult>;
  onClearZips: (zipCodes: string[]) => Promise<HubResult>;
  onCheck: (zip: string) => Promise<CheckResult>;
  onSeedFlGa: () => Promise<PayloadResult>;
  onSeedLaunchMetros: () => Promise<PayloadResult>;
}) {
  const [data, setData] = useState(initial);
  const stateCodes = useMemo(
    () => Object.keys(countiesByState).sort((a, b) => stateLabel(a).localeCompare(stateLabel(b))),
    [countiesByState],
  );
  const [countyState, setCountyState] = useState(stateCodes.includes("NY") ? "NY" : stateCodes[0] || "");
  const [countyName, setCountyName] = useState("");
  const [addHubId, setAddHubId] = useState(hubs.length === 1 ? hubs[0].id : "");
  const [addText, setAddText] = useState("");
  const [removeText, setRemoveText] = useState("");
  const [checkZip, setCheckZip] = useState("");
  const [checkResult, setCheckResult] = useState<ZipCheckResult | null>(null);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const counties = useMemo(
    () => [...(countiesByState[countyState] || [])].sort((a, b) => a.localeCompare(b)),
    [countiesByState, countyState],
  );
  const selectedCounty = counties.includes(countyName) ? countyName : counties[0] || "";

  const filtered = useMemo(() => {
    const q = filter.replace(/\D/g, "").slice(0, 5);
    if (!q) return data.allowedZipCodes;
    return data.allowedZipCodes.filter((z) => z.startsWith(q));
  }, [data.allowedZipCodes, filter]);

  const run = (fn: () => Promise<void>) => {
    setError(null);
    setMessage(null);
    startTransition(() => {
      void fn();
    });
  };

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Delivery allowlist</h2>
            <p className="mt-1 text-sm text-slate-600">
              {data.count.toLocaleString()} ZIP codes allowed
              {data.updatedAt ? ` · updated ${new Date(data.updatedAt).toLocaleString()}` : ""}
            </p>
            {data.notes ? <p className="mt-1 text-xs text-slate-500">{data.notes}</p> : null}
            {hubs.length === 0 ? (
              <p className="mt-2 text-sm text-amber-800">Add a delivery hub above before opening ZIP codes.</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || hubs.length === 0}
              title={hubs.length === 0 ? "Add a delivery hub before opening ZIP codes" : undefined}
              onClick={() => setMapOpen(true)}
              className="rounded-lg bg-[#0c0638] px-3 py-2 text-sm font-semibold text-white hover:bg-[#16104a] disabled:opacity-50"
            >
              Open Map
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => downloadCsv(data.allowedZipCodes)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Download CSV
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  if (
                    !window.confirm(
                      "Replace the entire allowlist with launch metros only (Atlanta, Savannah, Duval, Miami, Orlando, Tampa)?",
                    )
                  ) {
                    return;
                  }
                  const r = await onSeedLaunchMetros();
                  if (!r.ok) {
                    setError(r.error);
                    return;
                  }
                  setData(r.data);
                  setMessage(`Seeded launch metros (${r.data.count.toLocaleString()} ZIPs).`);
                })
              }
              className="rounded-lg bg-orange-600 px-3 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50"
            >
              Seed launch metros
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  if (
                    !window.confirm(
                      "Replace the entire allowlist with all Florida + Georgia ZIPs from the county index?",
                    )
                  ) {
                    return;
                  }
                  const r = await onSeedFlGa();
                  if (!r.ok) {
                    setError(r.error);
                    return;
                  }
                  setData(r.data);
                  setMessage(`Seeded FL+GA (${r.data.count.toLocaleString()} ZIPs).`);
                })
              }
              className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Reseed FL + GA
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="font-semibold text-slate-900">Check a ZIP</h3>
          <p className="mt-1 text-sm text-slate-600">See whether a 5-digit ZIP is currently allowed for delivery.</p>
          <div className="mt-3 flex gap-2">
            <input
              value={checkZip}
              onChange={(e) => setCheckZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
              inputMode="numeric"
              maxLength={5}
              placeholder="32226"
              className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={pending || checkZip.length !== 5}
              onClick={() =>
                run(async () => {
                  const r = await onCheck(checkZip);
                  if (!r.ok) {
                    setError(r.error);
                    setCheckResult(null);
                    return;
                  }
                  setCheckResult(r.result);
                })
              }
              className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
            >
              Check
            </button>
          </div>
          {checkResult ? (
            <p
              className={`mt-3 rounded-lg px-3 py-2 text-sm ${
                checkResult.allowed
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border border-red-200 bg-red-50 text-red-900"
              }`}
            >
              <strong>{checkResult.postalCode}</strong> is{" "}
              {checkResult.allowed ? "ALLOWED" : "NOT allowed"}
              {checkResult.geo
                ? ` · ${checkResult.geo.county} County, ${checkResult.geo.state}`
                : " · not found in ZIP→county index"}
            </p>
          ) : null}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="font-semibold text-slate-900">Filter list</h3>
          <p className="mt-1 text-sm text-slate-600">Type a prefix to narrow the on-screen list.</p>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value.replace(/\D/g, "").slice(0, 5))}
            inputMode="numeric"
            maxLength={5}
            placeholder="32"
            className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <p className="mt-2 text-xs text-slate-500">
            Showing {filtered.length.toLocaleString()} of {data.count.toLocaleString()}
          </p>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="font-semibold text-slate-900">Add a county</h3>
        <p className="mt-1 text-sm text-slate-600">
          Pick a state, then a county. Every ZIP code in that county is opened for delivery and shipped to the hub
          you choose. ZIP codes already on the list stay put.
        </p>
        {countyError ? (
          <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{countyError}</p>
        ) : null}
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-slate-600">
            State
            <select
              value={countyState}
              onChange={(e) => {
                setCountyState(e.target.value);
                setCountyName("");
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              disabled={stateCodes.length === 0}
            >
              {stateCodes.map((code) => (
                <option key={code} value={code}>
                  {stateLabel(code)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-600">
            County
            <select
              value={selectedCounty}
              onChange={(e) => setCountyName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              disabled={counties.length === 0}
            >
              {counties.map((name) => (
                <option key={name} value={name}>
                  {prettyPlace(name)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-600">
            Ship these ZIP codes to
            <select
              value={addHubId}
              onChange={(e) => setAddHubId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              disabled={hubs.length === 0}
            >
              <option value="">{hubs.length === 0 ? "Add a hub first" : "Choose a hub"}</option>
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} · {h.addressLine1}, {h.postalCode}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="button"
          disabled={pending || !addHubId || !countyState || !selectedCounty}
          onClick={() =>
            run(async () => {
              const hub = hubs.find((h) => h.id === addHubId);
              if (!hub) {
                setError("Choose the hub these ZIP codes ship to.");
                return;
              }
              const r = await onAddCounty(countyState, selectedCounty, hub.id);
              if (!r.ok) {
                setError(r.error);
                return;
              }
              setData(r.data);
              const place = `${prettyPlace(selectedCounty)} County, ${stateLabel(countyState)}`;
              setMessage(
                `Opened ${r.countyZipCount ?? r.added ?? 0} ZIP codes in ${place}. ${r.added ?? 0} were new. Retailers ship them to ${hub.name}.`,
              );
            })
          }
          className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          {selectedCounty ? `Add ${prettyPlace(selectedCounty)} County` : "Add county"}
        </button>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="font-semibold text-slate-900">Add ZIP codes</h3>
          <p className="mt-1 text-sm text-slate-600">
            Choose the hub retailers ship to, then paste the giftee ZIP codes. A hub has to exist before these
            ZIP codes can be opened.
          </p>
          <label className="mt-3 block text-xs text-slate-600">
            Ship these ZIP codes to
            <select
              value={addHubId}
              onChange={(e) => setAddHubId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              disabled={hubs.length === 0}
            >
              <option value="">{hubs.length === 0 ? "Add a hub first" : "Choose a hub"}</option>
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} · {h.addressLine1}, {h.city} {h.state} {h.postalCode}
                </option>
              ))}
            </select>
          </label>
          <textarea
            value={addText}
            onChange={(e) => setAddText(e.target.value)}
            rows={6}
            placeholder={"32226\n30309\n30002"}
            className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
          />
          <button
            type="button"
            disabled={pending || !addHubId || parseZipBlob(addText).length === 0}
            onClick={() =>
              run(async () => {
                const zips = parseZipBlob(addText);
                const hub = hubs.find((h) => h.id === addHubId);
                if (!hub) {
                  setError("Choose the hub these ZIP codes ship to.");
                  return;
                }
                const r = await onAdd(zips);
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                const pinned = await onAssignZips(hub.id, zips, "add");
                if (!pinned.ok) {
                  setData(r.data);
                  setError(pinned.error);
                  return;
                }
                setData(r.data);
                setAddText("");
                setMessage(`Added ${r.added ?? 0} ZIP code(s) for ${hub.name}. Retailers ship those gifts to ${hub.addressLine1}.`);
              })
            }
            className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Add to allowlist
          </button>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="font-semibold text-slate-900">Remove ZIP codes</h3>
          <p className="mt-1 text-sm text-slate-600">Paste ZIPs to remove from the allowlist.</p>
          <textarea
            value={removeText}
            onChange={(e) => setRemoveText(e.target.value)}
            rows={6}
            placeholder={"10001\n90210"}
            className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
          />
          <button
            type="button"
            disabled={pending || parseZipBlob(removeText).length === 0}
            onClick={() =>
              run(async () => {
                const zips = parseZipBlob(removeText);
                const r = await onRemove(zips);
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                const cleared = await onClearZips(zips);
                setData(r.data);
                setRemoveText("");
                if (!cleared.ok) {
                  setError(cleared.error);
                  return;
                }
                setMessage(`Removed ${r.removed ?? 0} ZIP(s). Allowlist now has ${r.data.count}.`);
              })
            }
            className="mt-3 rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            Remove from allowlist
          </button>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-900">Current allowlist</h3>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                if (
                  !window.confirm(
                    "Replace the entire allowlist with ONLY the currently filtered ZIPs shown below? This cannot be undone without reseed/restore.",
                  )
                ) {
                  return;
                }
                const r = await onReplace(filtered, "Replaced from filtered admin view");
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                const kept = new Set(filtered);
                const removed = data.allowedZipCodes.filter((z) => !kept.has(z));
                if (removed.length) {
                  const cleared = await onClearZips(removed);
                  if (!cleared.ok) {
                    setData(r.data);
                    setError(cleared.error);
                    return;
                  }
                }
                setData(r.data);
                setMessage(`Replaced allowlist with ${r.data.count} ZIP(s).`);
              })
            }
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            Replace entire list with filtered view
          </button>
        </div>
        <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-slate-100 bg-slate-50 p-3 font-mono text-xs leading-6 text-slate-800">
          {filtered.length ? filtered.join(", ") : "No ZIPs match this filter."}
        </div>
      </section>

      {message ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>
      ) : null}
      {pending ? <p className="text-sm text-slate-500">Working…</p> : null}
      {mapOpen ? (
        <ZipAllowlistMap
          allowed={data.allowedZipCodes}
          hubs={hubs}
          onClose={() => setMapOpen(false)}
          onSave={async (zips, hubId) => {
            const previous = new Set(data.allowedZipCodes);
            const next = new Set(zips);
            const added = zips.filter((z) => !previous.has(z));
            const removed = data.allowedZipCodes.filter((z) => !next.has(z));
            if (added.length > 0 && !hubId) {
              return { ok: false as const, error: "Choose the hub the newly opened ZIP codes ship to." };
            }
            const result = await onReplace(
              zips,
              `Gift-wrapping delivery areas updated from the ZIP map — ${zips.length} ZIPs.`,
            );
            if (!result.ok) return result;
            if (added.length > 0 && hubId) {
              const pinned = await onAssignZips(hubId, added, "add");
              if (!pinned.ok) {
                setData(result.data);
                return { ok: false as const, error: pinned.error };
              }
            }
            if (removed.length > 0) {
              const cleared = await onClearZips(removed);
              if (!cleared.ok) {
                setData(result.data);
                return { ok: false as const, error: cleared.error };
              }
            }
            setData(result.data);
            const hub = hubs.find((h) => h.id === hubId);
            setMessage(
              added.length && hub
                ? `Saved the map. ${added.length.toLocaleString()} newly opened ZIP codes ship to ${hub.name}.`
                : `Saved ${result.data.count.toLocaleString()} ZIP codes from the map.`,
            );
            setMapOpen(false);
            return result;
          }}
        />
      ) : null}
    </div>
  );
}
