import { AdminDeliveryHubs } from "@/components/admin-delivery-hubs";
import { AdminZipCodesEditor } from "@/components/admin-zip-codes-editor";
import { WrrapdLogo } from "@/components/wrrapd-logo";
import { getSession } from "@/lib/auth";
import {
  addAllowedZipCodes,
  checkAllowedZipCode,
  fetchAllowedZipCodes,
  fetchCountiesByState,
  fetchCountyZipCodes,
  removeAllowedZipCodes,
  replaceAllowedZipCodes,
  seedAllowedZipCodesStates,
  seedLaunchMetroZipCodes,
  type AllowedZipCodesPayload,
} from "@/lib/wrrapd-zip-codes-admin";
import {
  assignDeliveryHubZips,
  checkDeliveryHubZip,
  clearDeliveryHubZips,
  fetchDeliveryHubReport,
  removeDeliveryHub,
  setDefaultDeliveryHub,
  setDeliveryHubActive,
  upsertDeliveryHub,
  type DeliveryHubInput,
  type DeliveryHubReport,
} from "@/lib/delivery-hubs-admin";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

async function addAction(zips: string[]) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const data = await addAllowedZipCodes(zips);
    revalidatePath("/admin/zip-codes");
    return { ok: true as const, data, added: data.added };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to add ZIPs" };
  }
}

async function removeAction(zips: string[]) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const data = await removeAllowedZipCodes(zips);
    revalidatePath("/admin/zip-codes");
    return { ok: true as const, data, removed: data.removed };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to remove ZIPs" };
  }
}

async function replaceAction(zips: string[], notes?: string) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const data = await replaceAllowedZipCodes(zips, notes);
    revalidatePath("/admin/zip-codes");
    return { ok: true as const, data };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to replace ZIPs" };
  }
}

async function addCountyAction(state: string, county: string, hubId: string) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const zips = await fetchCountyZipCodes(state, county);
    if (!zips.length) {
      return { ok: false as const, error: "That county has no ZIP codes on file." };
    }
    const data = await addAllowedZipCodes(zips);
    await assignDeliveryHubZips(hubId, zips, "add");
    revalidatePath("/admin/zip-codes");
    return { ok: true as const, data, added: data.added, countyZipCount: zips.length };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to add the county" };
  }
}

async function checkAction(zip: string) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const result = await checkAllowedZipCode(zip);
    return { ok: true as const, result };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to check ZIP" };
  }
}

async function seedFlGaAction() {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const data = await seedAllowedZipCodesStates(["FL", "GA"]);
    revalidatePath("/admin/zip-codes");
    return { ok: true as const, data };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to seed ZIPs" };
  }
}

async function seedLaunchMetrosAction() {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    const data = await seedLaunchMetroZipCodes();
    revalidatePath("/admin/zip-codes");
    return { ok: true as const, data };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to seed launch metros" };
  }
}

type HubReportResult = { ok: true; report: DeliveryHubReport } | { ok: false; error: string };

async function hubAction(fn: () => Promise<DeliveryHubReport>, fallback: string): Promise<HubReportResult> {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false, error: "Unauthorized" };
  }
  try {
    const report = await fn();
    revalidatePath("/admin/zip-codes");
    return { ok: true, report };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : fallback };
  }
}

async function upsertHubAction(input: DeliveryHubInput) {
  "use server";
  return hubAction(() => upsertDeliveryHub(input), "Failed to save hub");
}

async function removeHubAction(id: string) {
  "use server";
  return hubAction(() => removeDeliveryHub(id), "Failed to remove hub");
}

async function setHubActiveAction(id: string, active: boolean) {
  "use server";
  return hubAction(() => setDeliveryHubActive(id, active), "Failed to update hub");
}

async function setDefaultHubAction(id: string) {
  "use server";
  return hubAction(() => setDefaultDeliveryHub(id), "Failed to set default hub");
}

async function assignHubZipsAction(id: string, zipCodes: string[], mode: "add" | "replace" = "replace") {
  "use server";
  return hubAction(() => assignDeliveryHubZips(id, zipCodes, mode), "Failed to assign ZIP codes");
}

async function clearHubZipsAction(zipCodes: string[]) {
  "use server";
  return hubAction(() => clearDeliveryHubZips(zipCodes), "Failed to clear ZIP assignments");
}

async function checkHubAction(zip: string) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return { ok: false as const, error: "Unauthorized" };
  }
  try {
    return { ok: true as const, result: await checkDeliveryHubZip(zip) };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to check ZIP" };
  }
}

export default async function AdminZipCodesPage() {
  const session = await getSession();
  if (!session || session.role !== "admin") notFound();

  let initial: AllowedZipCodesPayload | null = null;
  let loadError: string | null = null;
  try {
    initial = await fetchAllowedZipCodes();
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load allowed ZIP codes";
  }

  let hubReport: DeliveryHubReport | null = null;
  let hubError: string | null = null;
  try {
    hubReport = await fetchDeliveryHubReport();
  } catch (e) {
    hubError = e instanceof Error ? e.message : "Failed to load delivery hubs";
  }

  let countiesByState: Record<string, string[]> = {};
  let countyError: string | null = null;
  try {
    countiesByState = await fetchCountiesByState();
  } catch (e) {
    countyError = e instanceof Error ? e.message : "Failed to load counties";
  }

  return (
    <div className="mx-auto max-w-5xl">
      <WrrapdLogo className="mt-2 h-10 w-auto max-w-[180px] object-contain object-left" />
      <h1 className="mt-2 text-3xl font-semibold">Allowed ZIP codes</h1>
      <p className="mt-1 text-sm text-slate-600">
        Add a delivery hub first. Then open giftee ZIP codes and choose which hub retailers ship those
        gifts to. <strong>View ZIPs</strong> on a hub lists every giftee ZIP that currently ships there.
      </p>

      {loadError && (
        <p className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not load allowlist: {loadError}. Ensure{" "}
          <code className="rounded bg-red-100 px-1">WRRAPD_ADMIN_API_KEY</code> matches on the tracking
          platform and pay server.
        </p>
      )}

      {hubError ? (
        <p className="mt-6 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not load delivery hubs: {hubError}
        </p>
      ) : null}
      {hubReport ? (
        <AdminDeliveryHubs
          initial={hubReport}
          onUpsert={upsertHubAction}
          onRemove={removeHubAction}
          onSetActive={setHubActiveAction}
          onSetDefault={setDefaultHubAction}
          onAssignZips={assignHubZipsAction}
          onCheck={checkHubAction}
        />
      ) : null}

      {initial ? (
        <AdminZipCodesEditor
          initial={initial}
          hubs={(hubReport?.hubs || []).filter((h) => h.active).map((h) => ({
            id: h.id,
            name: h.name,
            addressLine1: h.addressLine1,
            city: h.city,
            state: h.state,
            postalCode: h.postalCode,
          }))}
          countiesByState={countiesByState}
          countyError={countyError}
          onAddCounty={addCountyAction}
          onAdd={addAction}
          onRemove={removeAction}
          onReplace={replaceAction}
          onAssignZips={assignHubZipsAction}
          onClearZips={clearHubZipsAction}
          onCheck={checkAction}
          onSeedFlGa={seedFlGaAction}
          onSeedLaunchMetros={seedLaunchMetrosAction}
        />
      ) : null}
    </div>
  );
}
