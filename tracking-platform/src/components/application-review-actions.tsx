"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { hireRoleLabel, type HireRole } from "@/lib/role-labels";

const BTN =
  "rounded px-3 py-2 text-sm cursor-pointer transition disabled:cursor-not-allowed disabled:opacity-45 disabled:pointer-events-none";

function Spent({ children }: { children: ReactNode }) {
  return (
    <span
      className={`${BTN} border border-slate-200 bg-slate-100 font-medium text-slate-500`}
      aria-disabled="true"
      title="Already completed — not available again"
    >
      {children}
    </span>
  );
}

type Props = {
  appId: number;
  status: string;
  suspended: boolean;
  adminNotes: string;
  rejectReason: string;
  /** Hire role — wrapstar, driver, or wraprider (hybrid) */
  role?: HireRole;
  action: (formData: FormData) => Promise<void>;
  /** Onboarding progress (excluding the activation step) — drives the Approve onboarding button */
  onboardingDone?: number;
  onboardingTotal?: number;
  onboardingOpen?: string[];
  portalLastLoginAt?: string;
  portalLoginCount?: number;
  /** Onboarding portal temporarily reopened for this active contractor (rare) */
  onboardingReopened?: boolean;
  onboardingReopenedAt?: string;
  gigEvidenceStatus?: string;
  gigEvidenceNotes?: string;
  /** Booked Zoom slot (ISO, Eastern offset) — empty while the candidate has not picked a time */
  interviewSlotAt?: string;
  interviewResentAt?: string;
  /** Candidate's private scheduling page */
  interviewScheduleUrl?: string;
};

function formatEt(iso: string, withWeekday = false): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    weekday: withWeekday ? "short" : undefined,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ApplicationReviewActions({
  appId,
  status,
  suspended,
  adminNotes,
  rejectReason,
  role = "wrapstar",
  action,
  onboardingDone = 0,
  onboardingTotal = 0,
  onboardingOpen = [],
  portalLastLoginAt,
  portalLoginCount,
  onboardingReopened = false,
  onboardingReopenedAt,
  gigEvidenceStatus = "",
  gigEvidenceNotes = "",
  interviewSlotAt = "",
  interviewResentAt = "",
  interviewScheduleUrl = "",
}: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const busy = pending !== null;
  const roleLabel = hireRoleLabel(role);
  const portalHost =
    role === "driver"
      ? "joyrider.wrrapd.com"
      : role === "wraprider"
        ? "wraprider.wrrapd.com"
        : "wrapstar.wrrapd.com";
  const onboardingComplete = onboardingTotal > 0 && onboardingDone >= onboardingTotal;

  const pastInterview = ["interview", "approved", "active", "declined", "rejected"].includes(status);
  const pastApprove = ["approved", "active", "declined"].includes(status);
  const pastReject = status === "rejected";
  const pastActivate = status === "active";

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-semibold">Review actions</h2>
      {status === "interview" ? (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            interviewSlotAt
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {interviewSlotAt ? (
            <p className="font-semibold">Zoom interview booked: {formatEt(interviewSlotAt, true)} ET</p>
          ) : (
            <p className="font-semibold">Waiting for the candidate to pick a Zoom time</p>
          )}
          <p className="mt-1 text-xs">
            {interviewSlotAt
              ? "The Zoom link and calendar invite went out with the confirmation. A reminder goes out 2 hours before."
              : "The scheduling email lists open 30-minute slots for the next 7 days."}
            {interviewResentAt ? ` Scheduling email last resent ${formatEt(interviewResentAt)} ET.` : ""}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
            <Link href="/admin/applications/interviews" className="font-medium underline">
              Interview calendar
            </Link>
            {interviewScheduleUrl ? (
              <a href={interviewScheduleUrl} target="_blank" rel="noreferrer" className="font-medium underline">
                Candidate&apos;s scheduling page
              </a>
            ) : null}
          </p>
        </div>
      ) : null}
      {status === "approved" ? (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            onboardingComplete
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <p className="font-semibold">
            Onboarding {onboardingDone} of {onboardingTotal} steps complete
            {onboardingComplete ? " — ready to approve" : ""}
          </p>
          {!onboardingComplete && onboardingOpen.length ? (
            <p className="mt-1 text-xs">Still open: {onboardingOpen.join(", ")}</p>
          ) : null}
          <p className="mt-1 text-xs">
            <strong>Approve onboarding</strong> makes this person an active {roleLabel}: the WordPress
            account flips to active, their profile, signed agreements, tax and payout summary and hire
            dates migrate to the ops roster, and they can sign in at <strong>{portalHost}</strong> with
            the same email and password from onboarding.
          </p>
        </div>
      ) : null}
      {status === "active" ? (
        <p className="mt-2 text-xs text-slate-500">
          Portal: {portalHost}
          {portalLastLoginAt
            ? ` · last sign-in ${new Date(portalLastLoginAt).toLocaleString("en-US", {
                timeZone: "America/New_York",
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })} ET`
            : " · never signed in"}
          {portalLoginCount ? ` · ${portalLoginCount} sign-in${portalLoginCount === 1 ? "" : "s"}` : ""}
        </p>
      ) : null}
      {status === "active" ? (
        <p
          className={`mt-2 rounded-lg border px-3 py-2 text-xs ${
            onboardingReopened
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-slate-200 bg-slate-50 text-slate-600"
          }`}
        >
          {onboardingReopened ? (
            <>
              <strong>Onboarding portal reopened</strong>
              {onboardingReopenedAt
                ? ` on ${new Date(onboardingReopenedAt).toLocaleString("en-US", {
                    timeZone: "America/New_York",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })} ET`
                : ""}
              . This {roleLabel} can sign in to the onboarding site again until you close it.
            </>
          ) : (
            <>
              Onboarding portal <strong>closed</strong> — since approval this {roleLabel} signs in
              only at {portalHost}. Reopen only if a document must be re-signed or re-uploaded.
            </>
          )}
        </p>
      ) : null}
      <form
        action={action}
        className="mt-3 space-y-3"
        onSubmit={(e) => {
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          const next = submitter?.value || "working";
          if (next === "activate" && !onboardingComplete && onboardingTotal > 0) {
            const ok = window.confirm(
              `Onboarding is not finished (${onboardingDone} of ${onboardingTotal} steps). Approve onboarding and activate this ${roleLabel} anyway?`,
            );
            if (!ok) {
              e.preventDefault();
              return;
            }
          }
          if (next === "reopen_onboarding") {
            const ok = window.confirm(
              `Reopen the onboarding site for this active ${roleLabel}? This is rare — only for re-signing or re-uploading a document. They will get a short email with the link.`,
            );
            if (!ok) {
              e.preventDefault();
              return;
            }
          }
          if (next === "move_to_wrapstar" || next === "move_to_joyrider") {
            const dest = next === "move_to_wrapstar" ? "WrapStar" : "JoyRider";
            const ok = window.confirm(
              `Move this WrapRider application to ${dest}? Relevant answers will populate a new ${dest} application under review. This WrapRider file will be marked [Switched to ${dest}].`,
            );
            if (!ok) {
              e.preventDefault();
              return;
            }
          }
          setPending(next);
        }}
      >
        <input type="hidden" name="appId" value={appId} />
        <input type="hidden" name="role" value={role} />
        <label className="block text-sm">
          Reviewer notes
          <textarea
            name="adminNotes"
            rows={3}
            defaultValue={adminNotes || ""}
            className="mt-1 w-full cursor-text rounded border px-3 py-2"
            disabled={busy}
          />
        </label>
        {(status === "under_review" || status === "interview") && (
          <label className="block text-sm">
            Reject reason (required for Reject)
            <textarea
              name="rejectReason"
              rows={2}
              defaultValue={rejectReason || ""}
              className="mt-1 w-full cursor-text rounded border px-3 py-2"
              placeholder="Shown in the rejection email"
              disabled={busy}
            />
          </label>
        )}

        <div className="flex flex-wrap gap-2">
          {(role === "driver" || role === "wraprider") && (
            <div className="mb-2 w-full rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-sm font-medium text-slate-900">Delivery gig evidence</p>
              <p className="mt-1 text-xs text-slate-600">
                Live app check, 1099, or a recent earnings PDF. Note the platform and what matched the ID.
              </p>
              <label className="mt-2 block text-sm">
                Evidence
                <select
                  name="gigEvidenceStatus"
                  defaultValue={gigEvidenceStatus || "none"}
                  className="mt-1 w-full rounded border bg-white px-3 py-2"
                  disabled={busy}
                >
                  <option value="none">Not recorded</option>
                  <option value="live_verified">Live app verified</option>
                  <option value="1099">1099-NEC</option>
                  <option value="earnings_pdf">Recent earnings PDF</option>
                  <option value="declined">Declined to show</option>
                  <option value="failed">Did not match</option>
                </select>
              </label>
              <label className="mt-2 block text-sm">
                Platform / what was shown
                <textarea
                  name="gigEvidenceNotes"
                  rows={2}
                  defaultValue={gigEvidenceNotes || ""}
                  className="mt-1 w-full rounded border px-3 py-2"
                  placeholder="DoorDash — live profile, name and photo matched ID"
                  disabled={busy}
                />
              </label>
              <button
                type="submit"
                name="action"
                value="save_gig_evidence"
                disabled={busy}
                className={`${BTN} mt-2 border border-slate-300 bg-white hover:bg-slate-100`}
              >
                {pending === "save_gig_evidence" ? "Saving…" : "Save gig evidence"}
              </button>
            </div>
          )}
          <button
            type="submit"
            name="action"
            value="save_notes"
            disabled={busy}
            className={`${BTN} border border-slate-300 bg-white hover:bg-slate-50`}
          >
            {pending === "save_notes" ? "Saving…" : "Save notes"}
          </button>

          {/* Spent one-shot actions stay visible but dimmed after use */}
          {pastInterview && status !== "under_review" ? (
            <Spent>✓ Zoom scheduling email sent</Spent>
          ) : null}
          {pastApprove ? <Spent>✓ Approved for onboarding</Spent> : null}
          {pastReject ? <Spent>✓ Rejected</Spent> : null}
          {pastActivate ? <Spent>✓ Onboarding approved — active {roleLabel}</Spent> : null}

          {status === "under_review" ? (
            <>
              <button
                type="submit"
                name="action"
                value="interview"
                disabled={busy}
                className={`${BTN} bg-sky-700 text-white hover:bg-sky-800`}
              >
                {pending === "interview" ? "Sending…" : "Request Zoom interview"}
              </button>
              <button
                type="submit"
                name="action"
                value="approve_without_interview"
                disabled={busy}
                className={`${BTN} bg-indigo-700 font-semibold text-white hover:bg-indigo-800`}
                title="Skip interview and send onboarding credentials now (testing or known applicants)"
              >
                {pending === "approve_without_interview" ? "Approving…" : "Approve without interview"}
              </button>
              <button
                type="submit"
                name="action"
                value="reject"
                disabled={busy}
                className={`${BTN} bg-rose-700 text-white hover:bg-rose-800`}
              >
                {pending === "reject" ? "Rejecting…" : "Reject"}
              </button>
            </>
          ) : null}

          {status === "interview" ? (
            <>
              <button
                type="submit"
                name="action"
                value="resend_interview"
                disabled={busy}
                className={`${BTN} border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100`}
                title={
                  interviewSlotAt
                    ? "Send the time picker again — the candidate can move their booking"
                    : "Send the time picker again with the latest open slots"
                }
              >
                {pending === "resend_interview" ? "Sending…" : "Resend scheduling email"}
              </button>
              <button
                type="submit"
                name="action"
                value="approve"
                disabled={busy}
                className={`${BTN} bg-indigo-700 font-semibold text-white hover:bg-indigo-800`}
              >
                {pending === "approve" ? "Approving…" : "Passed interview — approve"}
              </button>
              <button
                type="submit"
                name="action"
                value="approve_without_interview"
                disabled={busy}
                className={`${BTN} border border-indigo-300 bg-indigo-50 font-semibold text-indigo-900 hover:bg-indigo-100`}
                title="Skip the rest of the interview and send onboarding credentials now"
              >
                {pending === "approve_without_interview" ? "Approving…" : "Approve without interview"}
              </button>
              <button
                type="submit"
                name="action"
                value="reject"
                disabled={busy}
                className={`${BTN} bg-rose-700 text-white hover:bg-rose-800`}
              >
                {pending === "reject" ? "Rejecting…" : "Reject"}
              </button>
            </>
          ) : null}

          {role === "wraprider" && (status === "under_review" || status === "interview") ? (
            <div className="mt-1 flex w-full flex-wrap gap-2 border-t border-slate-100 pt-3">
              <p className="w-full text-xs text-slate-600">
                Better fit for a single track? Move copies their relevant answers into a new
                WrapStar or JoyRider application (under review). This WrapRider file is marked{" "}
                <strong>[Switched to …]</strong> and unused answers are archived on it.
              </p>
              <button
                type="submit"
                name="action"
                value="move_to_wrapstar"
                disabled={busy}
                className={`${BTN} bg-violet-700 font-semibold text-white hover:bg-violet-800`}
                title="Create a WrapStar application from this WrapRider and mark this one switched"
              >
                {pending === "move_to_wrapstar" ? "Moving…" : "Move this application to WrapStar"}
              </button>
              <button
                type="submit"
                name="action"
                value="move_to_joyrider"
                disabled={busy}
                className={`${BTN} bg-sky-700 font-semibold text-white hover:bg-sky-800`}
                title="Create a JoyRider application from this WrapRider and mark this one switched"
              >
                {pending === "move_to_joyrider" ? "Moving…" : "Move this application to JoyRider"}
              </button>
            </div>
          ) : null}

          {role === "wraprider" && String(status).startsWith("switched") ? (
            <Spent>✓ Switched — hire continues in the other stream</Spent>
          ) : null}

          {status === "declined" ? (
            <button
              type="submit"
              name="action"
              value="reinvite"
              disabled={busy}
              className={`${BTN} bg-indigo-700 font-semibold text-white hover:bg-indigo-800`}
            >
              {pending === "reinvite" ? "Re-opening…" : "Re-open invitation & resend welcome email"}
            </button>
          ) : null}

          {status === "approved" ? (
            <>
              <label className="flex w-full flex-col gap-1 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm text-slate-800">
                <span className="font-semibold text-emerald-900">
                  {roleLabel === "WrapStar"
                    ? "Wrapping pay"
                    : `Delivery rate for this ${roleLabel} ($ / hour)`}
                </span>
                {roleLabel === "WrapStar" ? (
                  <span className="text-sm text-slate-700">
                    $30.00 per dozen finished wraps (prorated for fewer or more than a dozen), plus a
                    $15.00 bonus upon every 100 wrapped boxes. There is no hourly rate to set.
                  </span>
                ) : (
                  <>
                    <input
                      name="hourlyRateDollars"
                      type="number"
                      step="0.01"
                      min={1}
                      defaultValue="30.00"
                      required
                      className="max-w-[10rem] rounded border border-emerald-300 bg-white px-2 py-1.5"
                    />
                    <span className="text-xs text-slate-600">
                      {roleLabel === "WrapRider"
                        ? "Wrapping is always $30.00 per dozen (prorated) plus a $15.00 bonus every 100 wrapped boxes. This rate is only for the planned delivery route."
                        : "Amazon Flex-style: the planned stops and miles set the hours. Traffic does not add pay."}
                    </span>
                  </>
                )}
              </label>
              <button
                type="submit"
                name="action"
                value="activate"
                disabled={busy}
                className={`${BTN} bg-emerald-700 font-semibold text-white hover:bg-emerald-800`}
                title={`Approve onboarding → active ${roleLabel}. Migrates profile, agreements, tax + payout summary to the roster and unlocks ${portalHost}.`}
              >
                {pending === "activate"
                  ? "Approving…"
                  : `Approve onboarding → active ${roleLabel}`}
              </button>
              <button
                type="submit"
                name="action"
                value="resend_invite"
                disabled={busy}
                className={`${BTN} bg-sky-700 text-white hover:bg-sky-800`}
              >
                {pending === "resend_invite" ? "Sending…" : "Resend welcome email"}
              </button>
              <button
                type="submit"
                name="action"
                value="mark_declined"
                disabled={busy}
                className={`${BTN} bg-orange-700 text-white hover:bg-orange-800`}
              >
                {pending === "mark_declined" ? "Updating…" : "Mark as declined offer"}
              </button>
            </>
          ) : null}

          {status === "active" && !suspended ? (
            <button
              type="submit"
              name="action"
              value="suspend"
              disabled={busy}
              className={`${BTN} bg-amber-700 text-white hover:bg-amber-800`}
            >
              {pending === "suspend" ? "Suspending…" : "Suspend"}
            </button>
          ) : null}

          {status === "active" && !onboardingReopened ? (
            <button
              type="submit"
              name="action"
              value="reopen_onboarding"
              disabled={busy}
              className={`${BTN} border border-slate-400 bg-slate-50 text-slate-800 hover:bg-slate-100`}
              title="Rare: let this active contractor back into the onboarding site to re-sign or re-upload a document"
            >
              {pending === "reopen_onboarding" ? "Reopening…" : "Reopen onboarding portal (rare)"}
            </button>
          ) : null}

          {status === "active" && onboardingReopened ? (
            <button
              type="submit"
              name="action"
              value="close_onboarding"
              disabled={busy}
              className={`${BTN} bg-slate-800 text-white hover:bg-slate-900`}
              title="Close the onboarding site again and sign them out of it"
            >
              {pending === "close_onboarding" ? "Closing…" : "Close onboarding portal"}
            </button>
          ) : null}

          {suspended ? (
            <button
              type="submit"
              name="action"
              value="unsuspend"
              disabled={busy}
              className={`${BTN} bg-slate-800 text-white hover:bg-slate-900`}
            >
              {pending === "unsuspend" ? "Updating…" : "Unsuspend"}
            </button>
          ) : null}

          {["approved", "declined", "interview", "rejected", "abandoned"].includes(status) ? (
            <button
              type="submit"
              name="action"
              value="reset_to_review"
              disabled={busy}
              className={`${BTN} border border-slate-400 bg-slate-50 text-slate-800 hover:bg-slate-100`}
              title="Testing: return this application to Under review so Approve can be tried again"
            >
              {pending === "reset_to_review" ? "Resetting…" : "Reset to under review (test)"}
            </button>
          ) : null}
        </div>
      </form>
      <p className="mt-3 text-xs text-slate-500">
        One-shot actions (approve, reject, interview, approve onboarding) dim after use and cannot run
        again from that state. <strong>Approve without interview</strong> skips Zoom and sends
        onboarding credentials immediately (testing or known applicants). Approve / re-invite emails
        username, a fresh temporary password, login link, and a Decline link.{" "}
        <strong>Approve onboarding</strong> is the final hire step — it activates the {roleLabel} and
        migrates their record to the contractor portal. Declined offers live under{" "}
        <Link className="cursor-pointer underline" href="/admin/applications?status=declined">
          Declined offer
        </Link>
        .
      </p>
    </section>
  );
}
