import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";
import { ExtensionTracker, type InstallRow } from "@/components/extension-tracker";

export const dynamic = "force-dynamic";

const PAY_API = (process.env.WRRAPD_PAY_API_ORIGIN || "https://api.wrrapd.com").replace(/\/$/, "");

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

export default async function ExtensionInstallsPage() {
  const session = await requireAdminSession();
  if (!session) redirect("/admin?next=/admin/extension-installs");
  const installs = await loadInstalls();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-blue-800 underline">
          ← Command Center
        </Link>
        <h1 className="mt-2 text-3xl font-bold text-[#0f172a]">Chrome extension tracker</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          One row per Chrome profile with Wrrapd installed. Each install checks in once a day with its version; OS,
          browser and approximate city come from that check-in (the IP address itself is not stored). An email appears
          only after that install paid for a Wrrapd order. Google&rsquo;s Chrome Web Store &ldquo;users&rdquo; number is
          its own weekly estimate and will not match exactly.
        </p>
      </div>
      {installs === null ? (
        <p className="text-rose-700">Could not load installs from the pay server.</p>
      ) : (
        <ExtensionTracker installs={installs} generatedAt={new Date().toISOString()} />
      )}
    </div>
  );
}
