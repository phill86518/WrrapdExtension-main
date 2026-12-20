import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  listOrdersForWrapstar,
  listWrapstarsOpsExclusive,
  unassignDeletedWrapstarOrders,
} from "@/lib/data";
import {
  addWrapstar,
  deleteWrapstar,
  founderWrapstarId,
} from "@/lib/wrapstar-registry";
import {
  readWrapstarProfiles,
  setForcedAvailableDates,
  setOnboardingStatus,
} from "@/lib/wrapstar-profiles";
import type { OnboardingStatus } from "@/lib/types";
import { normalizeOrderStatus } from "@/lib/types";
import { formatUsdCents, listEarnings, walletForWrapstar } from "@/lib/finance";
import { printerSizeLabel, trySyncRosterPrinterSites } from "@/lib/printer-coverage-admin";

export const dynamic = "force-dynamic";

async function addAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const name = String(formData.get("name") || "");
  const homePostalCode = String(formData.get("homePostalCode") || "");
  const email = String(formData.get("email") || "");
  const phone = String(formData.get("phone") || "");
  await addWrapstar({ name, homePostalCode, email, phone });
  revalidatePath("/admin/wrapstars");
  redirect("/admin/wrapstars");
}

async function deleteAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const id = String(formData.get("wrapstarId") || "");
  const res = await deleteWrapstar(id);
  if (!res.ok) {
    redirect(`/admin/wrapstars?error=${encodeURIComponent(res.error)}`);
  }
  await unassignDeletedWrapstarOrders(id);
  await trySyncRosterPrinterSites(`delete ${id}`);
  revalidatePath("/admin/wrapstars");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/printer-coverage");
  redirect("/admin/wrapstars?removed=1");
}

async function statusAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const id = String(formData.get("wrapstarId") || "");
  const status = String(formData.get("status") || "pending") as OnboardingStatus;
  const notes = String(formData.get("notes") || "");
  await setOnboardingStatus(id, status, notes);
  // Approval state gates whether this WrapStar's printer unlocks custom designs.
  await trySyncRosterPrinterSites(`status ${id}`);
  revalidatePath("/admin/wrapstars");
  revalidatePath("/admin/printer-coverage");
}

async function forceDatesAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const id = String(formData.get("wrapstarId") || "");
  const raw = String(formData.get("forcedDates") || "");
  const dates = raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
  await setForcedAvailableDates(id, dates);
  revalidatePath("/admin/wrapstars");
}

export default async function AdminWrapstarsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session || session.role !== "admin") notFound();
  // Note: hire applicants live under /admin/applications — this page is the live ops roster only.

  const sp = searchParams ? await searchParams : {};
  const errorMsg = typeof sp.error === "string" ? sp.error : "";
  const removedOk = sp.removed === "1" || sp.removed === "true";

  const [wrapstars, profiles, allEarnings] = await Promise.all([
    listWrapstarsOpsExclusive(),
    readWrapstarProfiles(),
    listEarnings(),
  ]);

  const rows = await Promise.all(
    wrapstars.map(async (w) => {
      const orders = await listOrdersForWrapstar(w.id);
      const open = orders.filter((o) => {
        const st = normalizeOrderStatus(o.status);
        return !["delivered", "cancelled", "refunded"].includes(st);
      }).length;
      const wallet = await walletForWrapstar(w.id);
      const p = profiles[w.id] ?? {
        wrapstarId: w.id,
        onboardingStatus: "pending" as const,
      };
      return { w, p, open, lifetime: orders.length, wallet };
    }),
  );

  void allEarnings;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">WrapStars</h1>
        <Link href="/admin/tax?role=wrapstar" className="rounded border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800">
          Tax forms
        </Link>
      </div>
      {errorMsg ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{errorMsg}</p>
      ) : null}
      {removedOk ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          WrapStar removed.
        </p>
      ) : null}
      <p className="mt-1 text-sm text-slate-600">
        Live ops roster for <strong>wrap-only</strong> WrapStars. Wrap + deliver people are on{" "}
        <Link href="/admin/wrapriders" className="font-medium text-amber-800 underline">
          WrapRiders
        </Link>
        , not this board. New applicants are under{" "}
        <Link href="/admin/applications?status=all" className="font-medium text-blue-700 underline">
          Applications
        </Link>
        — not this page. Printer flags feed{" "}
        <Link href="/admin/printer-coverage" className="font-medium text-blue-700 underline">
          Custom-design coverage
        </Link>
        .
      </p>

      <form action={addAction} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-5">
        <input name="name" placeholder="Name" required className="rounded border px-3 py-2 text-sm" />
        <input
          name="homePostalCode"
          placeholder="Home ZIP"
          required
          pattern="[0-9]{5}"
          className="rounded border px-3 py-2 text-sm"
        />
        <input name="email" placeholder="Email" type="email" className="rounded border px-3 py-2 text-sm" />
        <input name="phone" placeholder="Phone" className="rounded border px-3 py-2 text-sm" />
        <button type="submit" className="rounded bg-slate-900 px-3 py-2 text-sm text-white">
          Add WrapStar
        </button>
      </form>

      <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Home ZIP</th>
              <th className="px-3 py-2">Does</th>
              <th className="px-3 py-2">Printer</th>
              <th className="px-3 py-2">Approval</th>
              <th className="px-3 py-2">Open orders</th>
              <th className="px-3 py-2">Lifetime</th>
              <th className="px-3 py-2">Unpaid</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ w, p, open, lifetime, wallet }) => (
              <tr key={w.id} className="border-t border-slate-100 align-top">
                <td className="px-3 py-3 font-mono text-xs">
                  <Link href={`/admin/wrapstars/${w.id}`} className="text-blue-700 underline">
                    {w.displayId || w.id}
                  </Link>
                </td>
                <td className="px-3 py-3 font-medium">{w.name}</td>
                <td className="px-3 py-3">{w.homePostalCode}</td>
                <td className="px-3 py-3 text-xs">
                  {w.wrapOnly || w.canDeliver === false ? (
                    <span className="whitespace-nowrap rounded-full bg-indigo-100 px-2 py-0.5 text-indigo-900">Wraps only</span>
                  ) : (
                    <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-900">
                      Wraps and delivers
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-xs">
                  {w.hasPrinter ? (
                    <span
                      className="rounded-full bg-fuchsia-100 px-2 py-0.5 text-fuchsia-900"
                      title={printerSizeLabel(w.printerSize) || "Large-format printer"}
                    >
                      🖨 {printerSizeLabel(w.printerSize) || "printer"}
                    </span>
                  ) : w.hasPrinter === false ? (
                    <span className="text-slate-400">none</span>
                  ) : (
                    <span className="text-slate-400">unknown</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <form action={statusAction} className="space-y-1">
                    <input type="hidden" name="wrapstarId" value={w.id} />
                    <select
                      name="status"
                      defaultValue={p.onboardingStatus}
                      className="rounded border px-2 py-1 text-xs"
                    >
                      <option value="pending">Pending review</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Not approved</option>
                    </select>
                    <input
                      name="notes"
                      defaultValue={p.notes || ""}
                      placeholder="Internal note"
                      className="w-full rounded border px-2 py-1 text-xs"
                    />
                    <button type="submit" className="rounded border px-2 py-1 text-xs font-semibold">
                      Save status
                    </button>
                  </form>
                </td>
                <td className="px-3 py-3">{open}</td>
                <td className="px-3 py-3">{lifetime}</td>
                <td className="px-3 py-3">{formatUsdCents(wallet.unpaidCents)}</td>
                <td className="w-56 space-y-2 px-3 py-3">
                  <Link
                    href={`/admin/wrapstars/${w.id}`}
                    className="block rounded-lg bg-slate-900 px-3 py-1.5 text-center text-xs font-semibold text-white"
                  >
                    Open profile
                  </Link>
                  <details className="rounded-lg border border-slate-200 px-2 py-1.5">
                    <summary className="cursor-pointer text-xs font-semibold text-slate-800">
                      Extra work days
                      {(p.forcedAvailableDates || []).length ? ` (${(p.forcedAvailableDates || []).length})` : ""}
                    </summary>
                    <form action={forceDatesAction} className="mt-2 space-y-1">
                      <input type="hidden" name="wrapstarId" value={w.id} />
                      <p className="text-[11px] text-slate-500">
                        Days they can take orders even if not on their calendar. Example: 2026-10-12, 2026-10-13
                      </p>
                      <input
                        name="forcedDates"
                        defaultValue={(p.forcedAvailableDates || []).join(", ")}
                        placeholder="2026-10-12, 2026-10-13"
                        className="w-full rounded border px-2 py-1 text-xs"
                      />
                      <button type="submit" className="rounded border px-2 py-1 text-xs font-semibold">
                        Save days
                      </button>
                    </form>
                  </details>
                  {w.id !== founderWrapstarId() && w.name.trim().toLowerCase() !== "roger" ? (
                    <details className="rounded-lg border border-rose-200 px-2 py-1.5">
                      <summary className="cursor-pointer text-xs font-semibold text-rose-800">Remove WrapStar</summary>
                      <form action={deleteAction} className="mt-2 space-y-1">
                        <input type="hidden" name="wrapstarId" value={w.id} />
                        <p className="text-[11px] text-slate-600">
                          Removes {w.name} from Command Center. Any leftover assignments are cleared.
                        </p>
                        <button type="submit" className="rounded bg-rose-700 px-2 py-1 text-xs font-bold text-white">
                          Yes, remove
                        </button>
                      </form>
                    </details>
                  ) : (
                    <p className="text-[11px] text-slate-400">Founder account (cannot be removed)</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
