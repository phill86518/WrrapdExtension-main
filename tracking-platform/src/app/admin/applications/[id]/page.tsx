import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  getWrapstarApplication,
  runWrapstarApplicationAction,
  type ApplicationAction,
  type WrapstarApplication,
} from "@/lib/wrapstar-applications-admin";
import {
  getDriverApplication,
  runDriverApplicationAction,
  type DriverApplication,
} from "@/lib/driver-applications-admin";
import {
  getWrapriderApplication,
  runWrapriderApplicationAction,
  type WrapriderApplication,
} from "@/lib/wraprider-applications-admin";
import { syncActivatedApplicationToOpsRoster } from "@/lib/sync-activated-wrapstar";
import { syncActivatedApplicationToDriverRoster } from "@/lib/sync-activated-driver";
import { syncActivatedApplicationToWrapriderRoster } from "@/lib/sync-activated-wraprider";
import { ApplicationReviewActions } from "@/components/application-review-actions";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { hireRoleLabel, onboardingStepLabels, type HireRole } from "@/lib/role-labels";
import { formatDateTimeNy } from "@/lib/ny-date";
import { hireTimelineRows } from "@/lib/hire-timeline";
import { deleteApplicationAction } from "../actions";
import { displayApplicationState } from "@/lib/us-state-codes";

export const dynamic = "force-dynamic";

function pick(v: string | string[] | undefined): string | undefined {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return undefined;
}

async function actionForm(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const id = Number(formData.get("appId") || 0);
  const action = String(formData.get("action") || "") as ApplicationAction;
  const rawRole = String(formData.get("role") || "wrapstar");
  const role: HireRole =
    rawRole === "driver" ? "driver" : rawRole === "wraprider" ? "wraprider" : "wrapstar";
  const adminNotes = String(formData.get("adminNotes") || "");
  const rejectReason = String(formData.get("rejectReason") || "");
  const bgStatus = String(formData.get("bgStatus") || "");
  const gigEvidenceStatus = String(formData.get("gigEvidenceStatus") || "");
  const gigEvidenceNotes = String(formData.get("gigEvidenceNotes") || "");
  const { parseHourlyRateDollarsInput, DEFAULT_JOYRIDER_HOURLY_CENTS, DEFAULT_WRAPRIDER_HOURLY_CENTS } =
    await import("@/lib/hourly-rates");
  const parsedRate = parseHourlyRateDollarsInput(formData.get("hourlyRateDollars"));
  const activateHourlyCents =
    action === "activate"
      ? role === "wrapstar"
        ? undefined
        : parsedRate ?? (role === "wraprider" ? DEFAULT_WRAPRIDER_HOURLY_CENTS : DEFAULT_JOYRIDER_HOURLY_CENTS)
      : undefined;
  if (!id || !action) return;

  // Each hire track has its own CPT + ops routes — never cross-read.
  const current =
    role === "driver"
      ? await getDriverApplication(id)
      : role === "wraprider"
        ? await getWrapriderApplication(id)
        : await getWrapstarApplication(id);
  const st = current.status;
  if (
    (action === "approve" || action === "approve_without_interview") &&
    !["under_review", "interview"].includes(st)
  ) {
    redirect(`/admin/applications/${id}?role=${role}&ok=already_approved`);
  }
  if (action === "interview" && st !== "under_review") {
    redirect(`/admin/applications/${id}?role=${role}&ok=already_interview`);
  }
  if (action === "resend_interview" && st !== "interview") {
    redirect(`/admin/applications/${id}?role=${role}&ok=not_interview`);
  }
  if (action === "reject" && !["under_review", "interview"].includes(st)) {
    redirect(`/admin/applications/${id}?role=${role}&ok=already_rejected`);
  }
  if (action === "activate" && st !== "approved") {
    redirect(`/admin/applications/${id}?role=${role}&ok=already_active`);
  }
  if ((action === "reopen_onboarding" || action === "close_onboarding") && st !== "active") {
    redirect(`/admin/applications/${id}?role=${role}&ok=not_active`);
  }
  if (
    action === "reset_to_review" &&
    !["approved", "declined", "interview", "rejected", "abandoned"].includes(st)
  ) {
    redirect(`/admin/applications/${id}?role=${role}&ok=reset_skipped`);
  }
  if (
    (action === "move_to_wrapstar" || action === "move_to_joyrider") &&
    role !== "wraprider"
  ) {
    redirect(`/admin/applications/${id}?role=${role}&ok=move_wrong_role`);
  }
  if (
    (action === "move_to_wrapstar" || action === "move_to_joyrider") &&
    !["under_review", "interview"].includes(st)
  ) {
    redirect(`/admin/applications/${id}?role=${role}&ok=move_skipped`);
  }

  if (role === "driver") {
    const result = await runDriverApplicationAction(id, action, {
      adminNotes,
      rejectReason: action === "reject" ? rejectReason : undefined,
      gigEvidenceStatus: action === "save_gig_evidence" ? gigEvidenceStatus : undefined,
      gigEvidenceNotes: action === "save_gig_evidence" ? gigEvidenceNotes : undefined,
    });
    if (action === "activate" && result.application) {
      await syncActivatedApplicationToDriverRoster(result.application, {
        hourlyRateCents: activateHourlyCents,
      });
    }
  } else if (role === "wraprider") {
    const result = await runWrapriderApplicationAction(id, action, {
      adminNotes,
      rejectReason: action === "reject" ? rejectReason : undefined,
      gigEvidenceStatus: action === "save_gig_evidence" ? gigEvidenceStatus : undefined,
      gigEvidenceNotes: action === "save_gig_evidence" ? gigEvidenceNotes : undefined,
    });
    if (action === "activate" && result.application) {
      await syncActivatedApplicationToWrapriderRoster(result.application, {
        hourlyRateCents: activateHourlyCents,
      });
    }
    if (
      (action === "move_to_wrapstar" || action === "move_to_joyrider") &&
      result.newApplicationId &&
      result.targetRole
    ) {
      revalidatePath("/admin/applications");
      revalidatePath(`/admin/applications/${id}`);
      revalidatePath(`/admin/applications/${result.newApplicationId}`);
      redirect(
        `/admin/applications/${result.newApplicationId}?role=${result.targetRole}&ok=${encodeURIComponent(action)}`,
      );
    }
  } else {
    const result = await runWrapstarApplicationAction(id, action, {
      adminNotes,
      rejectReason: action === "reject" ? rejectReason : undefined,
      bgStatus: action === "save_bg_status" ? bgStatus : undefined,
    });
    if (action === "activate" && result.application) {
      await syncActivatedApplicationToOpsRoster(result.application, {
        hourlyRateCents: activateHourlyCents,
      });
    }
  }

  revalidatePath("/admin/applications");
  revalidatePath(`/admin/applications/${id}`);
  revalidatePath("/admin/wrapstars");
  revalidatePath("/admin/drivers");
  revalidatePath("/admin/wrapriders");
  redirect(`/admin/applications/${id}?role=${role}&ok=${encodeURIComponent(action)}`);
}

export default async function AdminApplicationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  const { id: idStr } = await params;
  const id = Number(idStr);
  const sp = await searchParams;
  const returnTo = `/admin/applications/${idStr}${
    typeof sp.role === "string" ? `?role=${encodeURIComponent(sp.role)}` : ""
  }`;

  if (!session || session.role !== "admin") {
    redirect(`/admin?next=${encodeURIComponent(returnTo)}`);
  }
  if (!Number.isFinite(id) || id <= 0) notFound();

  const okFlash = typeof sp.ok === "string" ? sp.ok : undefined;
  let role: HireRole =
    pick(sp.role) === "driver" ? "driver" : pick(sp.role) === "wraprider" ? "wraprider" : "wrapstar";

  type AnyApplication = WrapstarApplication | DriverApplication | WrapriderApplication;
  const loaders: Record<HireRole, () => Promise<AnyApplication>> = {
    wrapstar: () => getWrapstarApplication(id),
    driver: () => getDriverApplication(id),
    wraprider: () => getWrapriderApplication(id),
  };

  // Each track is its own CPT; post ids are unique across the WordPress site, so if the
  // requested track 404s we try the other two once and correct the role.
  let app: AnyApplication | null = null;
  const fetchErrors: string[] = [];
  let sawNotFound = false;
  const order: HireRole[] = [role, ...(["wrapstar", "driver", "wraprider"] as HireRole[]).filter((r) => r !== role)];
  for (const r of order) {
    try {
      app = await loaders[r]();
      role = r;
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      fetchErrors.push(`${r}: ${msg}`);
      if (/not found|HTTP 404/i.test(msg)) sawNotFound = true;
      app = null;
    }
  }
  if (!app) {
    // Transient WordPress / network failures used to fall through to Next.js notFound(),
    // which looked like a dead page after AutoRefresh. Keep a real 404 only when WP said so.
    if (sawNotFound && fetchErrors.every((e) => /not found|HTTP 404/i.test(e))) {
      notFound();
    }
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-2xl font-semibold text-slate-900">Couldn’t load this application</h1>
        <p className="mt-2 text-sm text-slate-600">
          WordPress didn’t return application #{id}. This is often a short timeout or hiccup —
          not a missing record. Refresh to try again.
        </p>
        {fetchErrors.length ? (
          <pre className="mt-3 overflow-x-auto rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            {fetchErrors.join("\n")}
          </pre>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link className="rounded bg-slate-900 px-3 py-2 text-white" href={returnTo}>
            Retry
          </Link>
          <Link className="rounded border border-slate-300 px-3 py-2" href="/admin/applications">
            Back to Applications
          </Link>
        </div>
      </div>
    );
  }

  const isDriver = role === "driver";
  const isWraprider = role === "wraprider";
  const driverApp = isDriver ? (app as DriverApplication) : null;
  const wrapriderApp = isWraprider ? (app as WrapriderApplication) : null;
  const wrapApp = !isDriver && !isWraprider ? (app as WrapstarApplication) : null;
  const stepLabels = onboardingStepLabels(role);
  const stepOrder = Object.keys(stepLabels);
  const steps = Object.entries(app.onboardingStepsComplete || {}).sort((a, b) => {
    const ia = stepOrder.indexOf(a[0]);
    const ib = stepOrder.indexOf(b[0]);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  const onboarding = wrapApp?.onboarding;
  const timeline = hireTimelineRows({
    submittedAt: app.submittedAt,
    createdAt: app.createdAt,
    interviewAt: app.interviewAt,
    interviewResentAt: app.interviewResentAt,
    interviewBookedAt: app.interviewBookedAt,
    interviewSlotAt: app.interviewSlotAt,
    interviewSkippedAt: app.interviewSkippedAt,
    approvedAt: app.approvedAt,
    inviteSentAt: app.inviteSentAt,
    inviteExpiresAt: app.inviteExpiresAt,
    inviteExpiredAt: app.inviteExpiredAt,
    activatedAt: app.activatedAt,
    rejectedAt: app.rejectedAt,
    abandonedAt: app.abandonedAt,
    declinedAt: app.declinedAt,
    previousDeclinedAt: app.previousDeclinedAt,
    reinvitedAt: app.reinvitedAt,
    suspendedAt: app.suspendedAt,
    unsuspendedAt: app.unsuspendedAt,
    notesUpdatedAt: app.notesUpdatedAt,
    resetAt: app.resetAt,
  });

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href={`/admin/applications?role=${role}`}
        className="text-sm text-blue-700 underline"
      >
        Back to Applications
      </Link>
      <h1 className="mt-3 text-3xl font-semibold text-slate-900">{app.fullName}</h1>
      <p className="text-sm text-slate-600">
        #{app.id} ·{" "}
        <span
          className={
            isDriver
              ? "rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900"
              : isWraprider
                ? "rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900"
                : "rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900"
          }
        >
          {hireRoleLabel(role)}
        </span>{" "}
        · <span className="font-medium">{app.status}</span>
        {app.interviewSkipped ? (
          <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900">
            interview skipped
          </span>
        ) : null}
        {app.suspended ? " · SUSPENDED" : ""}
        {!isDriver && "fitScore" in app && app.fitScore ? ` · Fit ${app.fitScore}/100` : ""}
        {app.greetingName ? ` · Greets as “${app.greetingName}”` : ""}
      </p>

      {okFlash === "interview" ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Zoom scheduling email sent to <strong>{app.email}</strong>
          {app.interviewAt ? <> on {formatDateTimeNy(app.interviewAt)}</> : null}. They pick a 30-minute slot and
          get the Zoom link as soon as they book.
        </p>
      ) : null}

      {app.interviewAt && !app.interviewSkipped && okFlash !== "interview" ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Zoom scheduling email was sent to <strong>{app.email}</strong> on {formatDateTimeNy(app.interviewAt)}
          {app.interviewSlotAt ? <> · interview booked for {formatDateTimeNy(app.interviewSlotAt)}</> : null}.
        </p>
      ) : null}

      {okFlash && okFlash !== "interview" ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Action completed: <strong>{okFlash}</strong>
          {okFlash === "approve" || okFlash === "approve_without_interview"
            ? " — welcome email sent with username, temporary password, and a Decline link."
            : null}
          {okFlash === "approve_without_interview"
            ? " Interview was skipped."
            : null}
          {okFlash === "activate"
            ? isDriver
              ? " — added/updated on the JoyRider ops roster for courier assignment."
              : isWraprider
                ? " — added/updated on the WrapRiders board (their own Command Center category)."
                : " — added/updated on WrapStars ops roster for Command Center assignment."
            : null}
          {okFlash === "reinvite"
            ? " — status set back to Approved; welcome email resent with fresh credentials."
            : null}
          {okFlash === "resend_invite"
            ? " — welcome email resent with a new temporary password."
            : null}
          {okFlash === "save_bg_status" ? " — background-check status saved." : null}
          {okFlash === "resend_interview"
            ? app.interviewSlotAt
              ? " — scheduling email resent. Their current booking stays until they pick a new time."
              : " — scheduling email resent with the latest open times."
            : null}
          {okFlash === "not_interview"
            ? " — skipped: the scheduling email can only be resent while the status is interview."
            : null}
          {okFlash === "activate"
            ? " Onboarding site is now closed for them; they sign in only at the contractor portal."
            : null}
          {okFlash === "reopen_onboarding"
            ? " — onboarding site reopened for this contractor; a short email with the link was sent. Close it again when they're done."
            : null}
          {okFlash === "close_onboarding"
            ? " — onboarding site closed again and their onboarding sessions were signed out."
            : null}
          {okFlash === "not_active" ? " — skipped: only active contractors can have onboarding reopened or closed." : null}
          {okFlash === "move_to_wrapstar"
            ? " — WrapStar application created from a WrapRider. Continue review here in the WrapStar stream."
            : null}
          {okFlash === "move_to_joyrider"
            ? " — JoyRider application created from a WrapRider. Continue review here in the JoyRider stream."
            : null}
        </p>
      ) : null}

      {isWraprider && wrapriderApp?.switchedToAppId ? (
        <p className="mt-3 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-800">
          This WrapRider application is marked{" "}
          <strong>
            [Switched to {wrapriderApp.switchedToLabel || wrapriderApp.switchedTo || "another stream"}]
          </strong>
          . Continue hire on{" "}
          <Link
            className="underline"
            href={`/admin/applications/${wrapriderApp.switchedToAppId}?role=${
              wrapriderApp.switchedTo === "joyrider" ? "driver" : "wrapstar"
            }`}
          >
            #{wrapriderApp.switchedToAppId}
          </Link>
          .
        </p>
      ) : null}

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Hire timeline</h2>
        <p className="mt-1 text-xs text-slate-500">All times Eastern (ET).</p>
        {timeline.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No hire timestamps on this application yet.</p>
        ) : (
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            {timeline.map((row) => (
              <div key={row.key} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <dt className="text-xs uppercase tracking-wide text-slate-500">{row.label}</dt>
                <dd className="text-sm font-medium text-slate-900">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Contact & location</h2>
          <p className="mt-2 text-sm">{app.email}</p>
          <p className="text-sm">Mobile: {app.phoneMobile || "—"}</p>
          <p className="mt-2 text-sm">
            {app.addressLine1}
            {app.addressLine2 ? `, ${app.addressLine2}` : ""}
            <br />
            {app.city}, {displayApplicationState(app.state, app.postalCode)} {app.postalCode}
          </p>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="font-semibold">
            {isDriver ? "JoyRider profile" : isWraprider ? "Wrap + deliver setup" : "Wrap setup"}
          </h2>
          {isDriver && driverApp ? (
            <>
              <p className="mt-2 text-sm">
                Age 21+: <strong>{driverApp.age21 || "—"}</strong>
              </p>
              <p className="text-sm">Valid license: {driverApp.hasValidLicense || "—"}</p>
              <p className="text-sm">Vehicle: {driverApp.hasVehicle || "—"}</p>
              <p className="text-sm">Type: {driverApp.vehicleType || "—"}</p>
              <p className="text-sm">Smartphone: {driverApp.hasSmartphone || "—"}</p>
              <p className="text-sm">Driving record: {driverApp.cleanDrivingRecord || "—"}</p>
              <p className="text-sm">
                Driving abstract: {driverApp.hasDrivingAbstractFile ? "on file" : "no file"}
              </p>
              <p className="text-sm">Bank ready: {driverApp.bankAccountReady || "—"}</p>
            </>
          ) : wrapriderApp ? (
            <>
              <p className="mt-2 text-sm font-medium text-slate-800">Wrapping</p>
              <p className="text-sm">
                Dedicated workspace: <strong>{wrapriderApp.dedicatedWrapWorkspace || "—"}</strong>
              </p>
              <p className="text-sm">
                Large-format printer: {wrapriderApp.hasLargeFormatPrinter || "—"}
                {wrapriderApp.printerSize ? ` (${wrapriderApp.printerSize})` : ""}
              </p>
              <p className="text-sm">
                Video documentation: {wrapriderApp.comfortableVideoMonitoring || "—"}
              </p>
              <p className="mt-3 text-sm font-medium text-slate-800">On the road</p>
              <p className="text-sm">Age 21+: {wrapriderApp.age21 || "—"}</p>
              <p className="text-sm">License: {wrapriderApp.hasValidLicense || "—"}</p>
              <p className="text-sm">
                Vehicle: {wrapriderApp.hasVehicle || "—"}
                {wrapriderApp.vehicleType ? ` (${wrapriderApp.vehicleType})` : ""}
              </p>
              <p className="text-sm">Smartphone: {wrapriderApp.hasSmartphone || "—"}</p>
              <p className="text-sm">Driving record: {wrapriderApp.cleanDrivingRecord || "—"}</p>
              <p className="text-sm">
                Driving abstract: {wrapriderApp.hasDrivingAbstractFile ? "on file" : "no file"}
              </p>
              <p className="text-sm">Max distance: {wrapriderApp.deliveryMaxDistance || "—"}</p>
              <p className="mt-3 text-sm">Bank ready: {wrapriderApp.bankAccountReady || "—"}</p>
            </>
          ) : wrapApp ? (
            <>
              <p className="mt-2 text-sm">
                Workspace: <strong>{wrapApp.dedicatedWrapWorkspace || "—"}</strong>
              </p>
              <p className="text-sm">
                Custom print: {wrapApp.hasLargeFormatPrinter || "—"}
                {wrapApp.printerSize ? ` (${wrapApp.printerSize})` : ""}
              </p>
              <p className="text-sm">Video documentation: {wrapApp.comfortableVideoMonitoring || "—"}</p>
              <p className="text-sm">Finished-wrap photos: {wrapApp.deliveryProofReady || "—"}</p>
              <p className="text-sm">Bank ready: {wrapApp.bankAccountReady || "—"}</p>
              <p className="text-sm">Business: {wrapApp.businessStructure || "—"}</p>
            </>
          ) : null}
        </section>
      </div>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold">{isDriver ? "Availability & motivation" : "Experience & motivation"}</h2>
        {isDriver && driverApp ? (
          <>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
              {driverApp.availability || "—"}
            </p>
            {driverApp.deliveryGigActive ? (
              <p className="mt-2 text-sm text-slate-700">
                <strong>Delivery gigs:</strong> {driverApp.deliveryGigActive}
                {driverApp.deliveryGigPlatforms ? ` · ${driverApp.deliveryGigPlatforms}` : ""}
                {driverApp.fitScore ? ` · Fit ${driverApp.fitScore}` : ""}
              </p>
            ) : null}
            {driverApp.deliveryExperience ? (
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                <strong>Experience:</strong> {driverApp.deliveryExperience}
              </p>
            ) : null}
            {driverApp.backupName || driverApp.backupContact ? (
              <p className="mt-2 text-sm text-slate-700">
                <strong>Backup buddy:</strong>{" "}
                {[driverApp.backupName, driverApp.backupContact].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            <p className="mt-3 text-sm">
              <strong>Why:</strong> {driverApp.whyDrive || driverApp.whyWrapstar || "—"}
            </p>
          </>
        ) : wrapriderApp ? (
          <>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
              {wrapriderApp.giftWrappingExperience || "—"}
            </p>
            {wrapriderApp.availability ? (
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                <strong>Availability:</strong> {wrapriderApp.availability}
              </p>
            ) : null}
            {wrapriderApp.deliveryGigActive ? (
              <p className="mt-2 text-sm text-slate-700">
                <strong>Delivery gigs:</strong> {wrapriderApp.deliveryGigActive}
                {wrapriderApp.deliveryGigPlatforms ? ` · ${wrapriderApp.deliveryGigPlatforms}` : ""}
                {wrapriderApp.fitScore ? ` · Fit ${wrapriderApp.fitScore}` : ""}
              </p>
            ) : null}
            {wrapriderApp.deliveryExperience ? (
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                <strong>Delivery experience:</strong> {wrapriderApp.deliveryExperience}
              </p>
            ) : null}
            {wrapriderApp.backupName || wrapriderApp.backupContact ? (
              <p className="mt-2 text-sm text-slate-700">
                <strong>Backup buddy:</strong>{" "}
                {[wrapriderApp.backupName, wrapriderApp.backupContact].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            <p className="mt-3 text-sm">
              <strong>Why:</strong> {wrapriderApp.whyWraprider || "—"}
            </p>
          </>
        ) : wrapApp ? (
          <>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
              {wrapApp.giftWrappingExperience || ""}
            </p>
            <p className="mt-3 text-sm">
              <strong>Why:</strong> {wrapApp.whyWrapstar || "—"}
            </p>
          </>
        ) : null}
      </section>

      {app.status === "approved" || app.status === "active" ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="font-semibold">
            Onboarding progress (
            {isDriver
              ? "apply.wrrapd.com/driver-onboarding"
              : isWraprider
                ? "apply.wrrapd.com/wraprider-onboarding"
                : "apply.wrrapd.com/onboarding"}
            )
          </h2>
          {app.status === "approved" && app.inviteExpiresAt ? (
            <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800">
              Invitation expires {formatDateTimeNy(app.inviteExpiresAt) || app.inviteExpiresAt}
            </p>
          ) : null}
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {steps.map(([step, done]) => (
              <li key={step} className={done ? "text-emerald-800" : "text-slate-500"}>
                {done ? "✓" : "○"} {stepLabels[step] || step}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Current step: {app.onboardingStep || "—"}</p>
          {(() => {
            const esignAt =
              onboarding?.esignAcceptedAt ||
              driverApp?.esignAcceptedAt ||
              wrapriderApp?.esignAcceptedAt ||
              onboarding?.icSignedAt ||
              driverApp?.icSignedAt ||
              wrapriderApp?.icSignedAt;
            const esignName =
              onboarding?.esignTypedName ||
              driverApp?.esignTypedName ||
              wrapriderApp?.esignTypedName ||
              onboarding?.policiesSignature;
            const esignVersion =
              onboarding?.esignVersion || driverApp?.esignVersion || wrapriderApp?.esignVersion;
            const esignSuite =
              onboarding?.esignSuite || driverApp?.esignSuite || wrapriderApp?.esignSuite;
            const esignIp = onboarding?.esignIp || driverApp?.esignIp || wrapriderApp?.esignIp;
            const esignMethod =
              onboarding?.esignMethod || driverApp?.esignMethod || wrapriderApp?.esignMethod;
            if (!esignAt && !esignName && !esignVersion) return null;
            return (
              <dl className="mt-4 grid gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-sm sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase text-emerald-800">Agreements (ESIGN I Accept)</dt>
                  <dd className="text-emerald-950">
                    {formatDateTimeNy(esignAt) || esignAt || "—"}
                    {esignName ? ` · ${esignName}` : ""}
                    {esignVersion ? ` · packet ${esignVersion}` : ""}
                    {esignSuite ? ` · ${esignSuite}` : ""}
                    {esignMethod ? ` · ${esignMethod}` : ""}
                    {esignIp ? ` · IP ${esignIp}` : ""}
                  </dd>
                </div>
              </dl>
            );
          })()}
          {wrapriderApp ? (
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase text-slate-500">Orientation</dt>
                <dd>{wrapriderApp.orientationScore ? `${wrapriderApp.orientationScore}%` : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Vehicle insurance</dt>
                <dd>{wrapriderApp.hasInsuranceFile ? "COI uploaded" : "no file"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Identity & license</dt>
                <dd>{wrapriderApp.hasIdFile ? "ID on file" : "no file"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Driving abstract</dt>
                <dd>{wrapriderApp.hasDrivingAbstractFile ? "on file" : "no file"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase text-slate-500">Wrapping location</dt>
                <dd className="whitespace-pre-wrap">{wrapriderApp.workspaceAddress || "—"}</dd>
                {wrapriderApp.workspaceNotes ? (
                  <dd className="text-xs text-slate-600">{wrapriderApp.workspaceNotes}</dd>
                ) : null}
                {wrapriderApp.workspaceConfirmedAt ? (
                  <dd className="text-xs text-slate-500">
                    confirmed{" "}
                    {formatDateTimeNy(wrapriderApp.workspaceConfirmedAt) || wrapriderApp.workspaceConfirmedAt}
                  </dd>
                ) : null}
              </div>
            </dl>
          ) : null}
          {onboarding ? (
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase text-slate-500">Policies</dt>
                <dd>
                  {formatDateTimeNy(onboarding.policiesSignedAt) || onboarding.policiesSignedAt || "—"}
                  {onboarding.policiesSignature ? ` · ${onboarding.policiesSignature}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Orientation</dt>
                <dd>{onboarding.orientationScore ? `${onboarding.orientationScore}%` : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Background</dt>
                <dd>
                  {onboarding.bgStatus || "not started"}
                  {onboarding.bgLegalName ? ` · ${onboarding.bgLegalName}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Insurance</dt>
                <dd>
                  {onboarding.hasInsuranceFile ? "COI uploaded" : "no file"}
                  {onboarding.insuranceCarrier ? ` · ${onboarding.insuranceCarrier}` : ""}
                  {onboarding.insuranceExpires ? ` · exp ${onboarding.insuranceExpires}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Identity</dt>
                <dd>
                  {onboarding.hasIdentitySelfie ? "selfie on file" : "no selfie"}
                  {onboarding.identityConfirmedAt
                    ? ` · ${formatDateTimeNy(onboarding.identityConfirmedAt) || onboarding.identityConfirmedAt}`
                    : ""}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase text-slate-500">Wrapping location</dt>
                <dd className="whitespace-pre-wrap">{onboarding.workspaceAddress || "—"}</dd>
                {onboarding.workspaceWindows && onboarding.workspaceWindows.length > 0 ? (
                  <dd className="text-xs text-slate-600">{onboarding.workspaceWindows.join(", ")}</dd>
                ) : null}
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Tax acknowledgments</dt>
                <dd>
                  {formatDateTimeNy(onboarding.taxAckAt) || onboarding.taxAckAt || "—"}
                  {onboarding.taxEDelivery ? " · e-delivery yes" : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Payout</dt>
                <dd>
                  {onboarding.payoutMethod || "—"}
                  {onboarding.payoutBankName ? ` · ${onboarding.payoutBankName}` : ""}
                  {onboarding.payoutAccountLast4 ? ` · ****${onboarding.payoutAccountLast4}` : ""}
                  {onboarding.hasPayoutProof ? " · proof uploaded" : ""}
                  {onboarding.payoutSubmittedAt
                    ? ` · submitted ${formatDateTimeNy(onboarding.payoutSubmittedAt) || onboarding.payoutSubmittedAt}`
                    : ""}
                </dd>
              </div>
            </dl>
          ) : null}
          {wrapApp ? (
            <form action={actionForm} className="mt-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="appId" value={app.id} />
              <input type="hidden" name="role" value="wrapstar" />
              <input type="hidden" name="action" value="save_bg_status" />
              <input type="hidden" name="adminNotes" value={app.adminNotes || ""} />
              <label className="text-sm">
                Background status
                <select
                  name="bgStatus"
                  defaultValue={onboarding?.bgStatus || ""}
                  className="ml-2 rounded border px-2 py-1"
                >
                  <option value="">not started</option>
                  <option value="pending">pending</option>
                  <option value="clear">clear</option>
                  <option value="review">needs review</option>
                </select>
              </label>
              <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white">
                Save
              </button>
            </form>
          ) : null}
        </section>
      ) : null}

      <ApplicationReviewActions
        appId={app.id}
        status={app.status}
        suspended={app.suspended}
        adminNotes={app.adminNotes || ""}
        rejectReason={app.rejectReason || ""}
        role={role}
        action={actionForm}
        onboardingDone={steps.filter(([k, v]) => k !== "activation" && v).length}
        onboardingTotal={steps.filter(([k]) => k !== "activation").length}
        onboardingOpen={steps
          .filter(([k, v]) => k !== "activation" && !v)
          .map(([k]) => stepLabels[k] || k)}
        portalLastLoginAt={app.portalLastLoginAt}
        portalLoginCount={app.portalLoginCount}
        onboardingReopened={!!app.onboardingReopened}
        onboardingReopenedAt={app.onboardingReopenedAt}
        gigEvidenceStatus={driverApp?.gigEvidenceStatus || wrapriderApp?.gigEvidenceStatus || ""}
        gigEvidenceNotes={driverApp?.gigEvidenceNotes || wrapriderApp?.gigEvidenceNotes || ""}
        interviewSlotAt={app.interviewSlotAt || ""}
        interviewResentAt={app.interviewResentAt || ""}
        interviewScheduleUrl={app.interviewScheduleUrl || ""}
      />

      <section className="mt-6 rounded-xl border border-rose-200 bg-rose-50/60 p-4">
        <h2 className="text-sm font-semibold text-rose-900">Delete application</h2>
        <p className="mt-1 text-xs text-rose-800/80">
          Use this for duplicate or unused applications. Active contractors cannot be deleted here.
        </p>
        <div className="mt-3">
          <DeleteApplicationButton
            action={deleteApplicationAction}
            appId={app.id}
            role={role}
            status={app.status}
            name={app.fullName || app.email}
          />
        </div>
      </section>
    </div>
  );
}
