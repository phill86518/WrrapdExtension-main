import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { listWrapstarApplications } from "@/lib/wrapstar-applications-admin";
import { listDriverApplications } from "@/lib/driver-applications-admin";
import { listWrapriderApplications } from "@/lib/wraprider-applications-admin";
import {
  hireRoleLabel,
  JOYRIDER_LABEL,
  JOYRIDER_LABEL_PLURAL,
  WRAPRIDER_LABEL,
  WRAPRIDER_LABEL_PLURAL,
  type HireRole,
} from "@/lib/role-labels";
import { formatDateTimeNy } from "@/lib/ny-date";
import { latestHireAction } from "@/lib/hire-timeline";
import { displayApplicationState } from "@/lib/us-state-codes";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { deleteApplicationAction } from "./actions";

export const dynamic = "force-dynamic";

function pick(v: string | string[] | undefined): string | undefined {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return undefined;
}

const ROLE_FILTERS = [
  { id: "all", label: "All roles" },
  { id: "wrapstar", label: "WrapStars" },
  { id: "driver", label: JOYRIDER_LABEL_PLURAL },
  { id: "wraprider", label: WRAPRIDER_LABEL_PLURAL },
] as const;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "under_review", label: "Under review" },
  { id: "interview", label: "Interview" },
  { id: "approved", label: "Approved (onboarding)" },
  { id: "declined", label: "Declined offer" },
  { id: "active", label: "Active" },
  { id: "rejected", label: "Rejected" },
  { id: "abandoned", label: "Abandoned" },
  { id: "switched_to_wrapstar", label: "Switched → WrapStar" },
  { id: "switched_to_joyrider", label: "Switched → JoyRider" },
] as const;

function statusBadge(status: string) {
  const map: Record<string, string> = {
    under_review: "bg-amber-100 text-amber-900",
    interview: "bg-sky-100 text-sky-900",
    approved: "bg-indigo-100 text-indigo-900",
    declined: "bg-orange-100 text-orange-900",
    active: "bg-emerald-100 text-emerald-900",
    rejected: "bg-rose-100 text-rose-900",
    abandoned: "bg-slate-200 text-slate-800",
    switched_to_wrapstar: "bg-violet-100 text-violet-900",
    switched_to_joyrider: "bg-sky-100 text-sky-900",
  };
  return map[status] || "bg-slate-100 text-slate-700";
}

type Row = {
  id: number;
  role: HireRole;
  fullName: string;
  email: string;
  city: string;
  state: string;
  postalCode: string;
  status: string;
  submittedAt: string;
  createdAt: string;
  approvedAt?: string;
  interviewAt?: string;
  interviewSkippedAt?: string;
  interviewSlotAt?: string;
  activatedAt?: string;
  rejectedAt?: string;
  abandonedAt?: string;
  declinedAt?: string;
  reinvitedAt?: string;
  inviteSentAt?: string;
  resetAt?: string;
  fitScore?: number;
  canDeliver?: string;
  vehicleType?: string;
};

export default async function AdminApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    const next = "/admin/applications";
    redirect(`/admin?next=${encodeURIComponent(next)}`);
  }

  const sp = await searchParams;
  const status = pick(sp.status) || "all";
  const role = pick(sp.role) || "all";
  const q = (pick(sp.q) || "").trim();
  const deletedOk = pick(sp.deleted) === "1";
  const flashError = pick(sp.error) || "";

  let apps: Row[] = [];
  let error: string | null = null;
  try {
    const statusArg = status === "all" ? undefined : status;
    const qArg = q || undefined;
    // Three distinct CPTs / ops routes — one per hire track.
    const wantWs = role === "all" || role === "wrapstar";
    const wantDrv = role === "all" || role === "driver";
    const wantWr = role === "all" || role === "wraprider";
    const onlyOne = role !== "all";

    const [ws, drv, wr] = await Promise.all([
      wantWs
        ? listWrapstarApplications(statusArg, qArg).catch((e) => {
            if (onlyOne) throw e;
            console.error("WrapStar applications load failed:", e);
            return [] as Awaited<ReturnType<typeof listWrapstarApplications>>;
          })
        : Promise.resolve([]),
      wantDrv
        ? listDriverApplications(statusArg, qArg).catch((e) => {
            // JoyRider routes may not be deployed yet — don't blank the other tracks.
            if (onlyOne) throw e;
            console.error("JoyRider applications load failed:", e);
            return [] as Awaited<ReturnType<typeof listDriverApplications>>;
          })
        : Promise.resolve([]),
      wantWr
        ? listWrapriderApplications(statusArg, qArg).catch((e) => {
            // WrapRider routes may not be deployed yet — don't blank the other tracks.
            if (onlyOne) throw e;
            console.error("WrapRider applications load failed:", e);
            return [] as Awaited<ReturnType<typeof listWrapriderApplications>>;
          })
        : Promise.resolve([]),
    ]);

    apps = [
      ...ws.map(
        (a): Row => ({
          id: a.id,
          role: "wrapstar",
          fullName: a.fullName,
          email: a.email,
          city: a.city,
          state: displayApplicationState(a.state, a.postalCode),
          postalCode: a.postalCode,
          status: a.status,
          submittedAt: a.submittedAt,
          createdAt: a.createdAt,
          approvedAt: a.approvedAt,
          interviewAt: a.interviewAt,
          interviewSkippedAt: a.interviewSkippedAt,
          interviewSlotAt: a.interviewSlotAt,
          activatedAt: a.activatedAt,
          rejectedAt: a.rejectedAt,
          abandonedAt: a.abandonedAt,
          declinedAt: a.declinedAt,
          reinvitedAt: a.reinvitedAt,
          inviteSentAt: a.inviteSentAt,
          resetAt: a.resetAt,
          fitScore: a.fitScore,
          canDeliver: a.canDeliver,
        }),
      ),
      ...drv.map(
        (a): Row => ({
          id: a.id,
          role: "driver",
          fullName: a.fullName,
          email: a.email,
          city: a.city,
          state: displayApplicationState(a.state, a.postalCode),
          postalCode: a.postalCode,
          status: a.status,
          submittedAt: a.submittedAt,
          createdAt: a.createdAt,
          approvedAt: a.approvedAt,
          interviewAt: a.interviewAt,
          interviewSkippedAt: a.interviewSkippedAt,
          interviewSlotAt: a.interviewSlotAt,
          activatedAt: a.activatedAt,
          rejectedAt: a.rejectedAt,
          abandonedAt: a.abandonedAt,
          declinedAt: a.declinedAt,
          reinvitedAt: a.reinvitedAt,
          inviteSentAt: a.inviteSentAt,
          resetAt: a.resetAt,
          vehicleType: a.vehicleType,
          canDeliver: "yes",
          fitScore: a.fitScore,
        }),
      ),
      ...wr.map(
        (a): Row => ({
          id: a.id,
          role: "wraprider",
          fullName: a.fullName,
          email: a.email,
          city: a.city,
          state: displayApplicationState(a.state, a.postalCode),
          postalCode: a.postalCode,
          status: a.status,
          submittedAt: a.submittedAt,
          createdAt: a.createdAt,
          approvedAt: a.approvedAt,
          interviewAt: a.interviewAt,
          interviewSkippedAt: a.interviewSkippedAt,
          interviewSlotAt: a.interviewSlotAt,
          activatedAt: a.activatedAt,
          rejectedAt: a.rejectedAt,
          abandonedAt: a.abandonedAt,
          declinedAt: a.declinedAt,
          reinvitedAt: a.reinvitedAt,
          inviteSentAt: a.inviteSentAt,
          resetAt: a.resetAt,
          vehicleType: a.vehicleType,
          canDeliver: "yes",
          fitScore: a.fitScore,
        }),
      ),
    ]
      .sort((a, b) => (b.submittedAt || b.createdAt || "").localeCompare(a.submittedAt || a.createdAt || ""));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const href = (next: { status?: string; role?: string; q?: string }) => {
    const params = new URLSearchParams();
    params.set("status", next.status ?? status);
    params.set("role", next.role ?? role);
    const qq = next.q !== undefined ? next.q : q;
    if (qq) params.set("q", qq);
    return `/admin/applications?${params.toString()}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">Applications</h1>
        <Link
          href="/admin/applications/interviews"
          className="rounded border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-900 hover:bg-sky-100"
        >
          Interview calendar
        </Link>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Three separate hire tracks from apply.wrrapd.com — WrapStars (<code>/apply</code>),{" "}
        {JOYRIDER_LABEL_PLURAL} (<code>/drive/driver-apply</code>), and {WRAPRIDER_LABEL_PLURAL} (
        <code>/wraprider/apply</code>) — each with its own application record and its own
        apply.wrrapd.com onboarding portal. Approve to email login credentials. Activated{" "}
        {WRAPRIDER_LABEL_PLURAL} live on their own{" "}
        <Link href="/admin/wrapriders" className="font-medium text-amber-800 underline">
          WrapRiders
        </Link>{" "}
        board — not WrapStars or JoyRiders. Use <strong>Delete</strong> to clear duplicate
        applications (active hires cannot be deleted).
      </p>
      {deletedOk ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Application deleted.
        </p>
      ) : null}
      {flashError ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
          {flashError}
        </p>
      ) : null}

      <form className="mt-4 flex flex-wrap items-end gap-2" method="get">
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="role" value={role} />
        <label className="block text-sm">
          Search name / email / phone
          <input
            name="q"
            defaultValue={q}
            placeholder="e.g. name or email"
            className="mt-1 block w-72 max-w-full rounded border px-3 py-2"
          />
        </label>
        <button type="submit" className="rounded bg-slate-900 px-3 py-2 text-sm text-white">
          Search
        </button>
        {q ? (
          <Link href={href({ q: "" })} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm">
            Clear
          </Link>
        ) : null}
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {ROLE_FILTERS.map((f) => (
          <Link
            key={f.id}
            href={href({ role: f.id })}
            className={
              role === f.id
                ? "rounded-full bg-blue-800 px-3 py-1.5 text-sm text-white"
                : "rounded-full bg-blue-50 px-3 py-1.5 text-sm text-blue-900 hover:bg-blue-100"
            }
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={href({ status: f.id })}
            className={
              status === f.id
                ? "rounded-full bg-slate-900 px-3 py-1.5 text-sm text-white"
                : "rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-200"
            }
          >
            {f.label}
          </Link>
        ))}
      </div>

      {!error ? (
        <p className="mt-3 text-sm text-slate-600">
          Showing <strong>{apps.length}</strong> application{apps.length === 1 ? "" : "s"}
          {role !== "all" ? ` · role: ${role}` : ""}
          {status !== "all" ? ` · filter: ${status}` : ""}
          {q ? ` · search: “${q}”` : ""}
        </p>
      ) : null}

      {error ? (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">Could not load applications from WordPress</p>
          <p className="mt-1">{error}</p>
          <p className="mt-2 text-xs">
            Use{" "}
            <code className="rounded bg-red-100 px-1">
              WRRAPD_WRAPSTARS_WP_BASE_URL=https://api.wrrapd.com/api/wrapstars-wp-bridge
            </code>{" "}
            and matching{" "}
            <code className="rounded bg-red-100 px-1">WRRAPD_WRAPSTARS_OPS_API_KEY</code>. Deploy
            the JoyRider MU-plugins for{" "}
            <code className="rounded bg-red-100 px-1">/driver-applications</code> and the WrapRider
            MU-plugins for{" "}
            <code className="rounded bg-red-100 px-1">/wraprider-applications</code> routes.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Name / email</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Location</th>
                <th className="px-3 py-2">Detail</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Submitted</th>
                <th className="px-3 py-2">Approved</th>
                <th className="px-3 py-2">Latest action</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {apps.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-slate-500">
                    No applications in this view. Try <strong>All</strong>, clear search, or confirm
                    the WordPress JoyRider / WrapRider routes are deployed if filtering{" "}
                    {JOYRIDER_LABEL_PLURAL} or {WRAPRIDER_LABEL_PLURAL}.
                  </td>
                </tr>
              ) : (
                apps.map((a) => {
                  const latest = latestHireAction(a);
                  return (
                  <tr key={`${a.role}-${a.id}`} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3">
                      <Link
                        href={`/admin/applications/${a.id}?role=${a.role}`}
                        className="font-medium text-blue-700 underline"
                      >
                        {a.fullName || a.email}
                      </Link>
                      <div className="text-xs text-slate-500">{a.email}</div>
                      <div className="text-xs text-slate-400">#{a.id}</div>
                    </td>
                    <td className="px-3 py-3">
                      {a.role === "driver" ? (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900">
                          {hireRoleLabel("driver")}
                        </span>
                      ) : a.role === "wraprider" ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                          {WRAPRIDER_LABEL}
                        </span>
                      ) : (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-900">
                          WrapStar
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {a.city}, {a.state} {a.postalCode}
                    </td>
                    <td className="px-3 py-3">
                      {a.role === "driver" ? (
                        <span className="text-xs text-slate-600">{a.vehicleType || JOYRIDER_LABEL}</span>
                      ) : a.role === "wraprider" ? (
                        <span className="text-xs text-slate-600">
                          wrap + deliver{a.vehicleType ? ` · ${a.vehicleType}` : ""}
                        </span>
                      ) : (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-900">
                          wrap
                        </span>
                      )}
                      {(a.role === "wrapstar" || a.role === "driver" || a.role === "wraprider") && a.fitScore ? (
                        <span className="ml-1 text-xs font-semibold">Fit {a.fitScore}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge(a.status)}`}>
                        {a.status}
                      </span>
                      {a.status === "interview" ? (
                        <span className="mt-1 block whitespace-nowrap text-xs text-slate-600">
                          {a.interviewSlotAt
                            ? `Zoom ${formatDateTimeNy(a.interviewSlotAt)}`
                            : "Awaiting time pick"}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTimeNy(a.submittedAt || a.createdAt) || "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTimeNy(a.approvedAt) || "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {latest ? (
                        <span>
                          <span className="block font-medium text-slate-800">{latest.label}</span>
                          <span className="whitespace-nowrap">{latest.value}</span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <DeleteApplicationButton
                        action={deleteApplicationAction}
                        appId={a.id}
                        role={a.role}
                        status={a.status}
                        name={a.fullName || a.email}
                        compact
                      />
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
