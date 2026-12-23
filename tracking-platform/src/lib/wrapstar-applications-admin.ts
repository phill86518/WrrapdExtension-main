export type WrapstarApplicationStatus =
  | "under_review"
  | "interview"
  | "approved"
  | "declined"
  | "rejected"
  | "abandoned"
  | "active"
  | string;

export type WrapstarApplication = {
  id: number;
  applicationType?: "wrapstar";
  status: WrapstarApplicationStatus;
  suspended: boolean;
  fullName: string;
  firstName?: string;
  nickname?: string;
  greetingName?: string;
  lastName?: string;
  email: string;
  phoneMobile: string;
  phoneWork?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  canDeliver: string;
  hasVehicle: string;
  deliveryMaxDistance: string;
  cleanDrivingRecord: string;
  hasLargeFormatPrinter: string;
  printerSize: string;
  giftWrappingExperience: string;
  whyWrapstar: string;
  gigPlatforms: string;
  businessStructure: string;
  bankAccountReady: string;
  wrrapdPoDailyPickup: string;
  dedicatedWrapWorkspace: string;
  comfortableVideoMonitoring: string;
  deliveryProofReady: string;
  fitScore: number;
  fitScoreBreakdown: Record<string, number>;
  experienceRationale: string;
  commitmentRationale: string;
  adminNotes: string;
  rejectReason: string;
  declineNote?: string;
  declinedAt?: string;
  previousDeclinedAt?: string;
  reinvitedAt?: string;
  reinviteCount?: number;
  mustChangePassword?: boolean;
  onboardingStep: string;
  onboardingStepsComplete: Record<string, boolean>;
  onboarding?: {
    policiesSignedAt?: string;
    policiesSignature?: string;
    /** ESIGN clickwrap (full contractor agreement suite) */
    esignSuite?: string;
    esignVersion?: string;
    esignAcceptedAt?: string;
    esignTypedName?: string;
    esignIp?: string;
    esignUa?: string;
    esignDocs?: string;
    esignMethod?: string;
    icSignedAt?: string;
    orientationScore?: string;
    bgLegalName?: string;
    bgOtherNames?: string;
    bgConsentAt?: string;
    bgStatus?: string;
    hasInsuranceFile?: boolean;
    insuranceCarrier?: string;
    insuranceExpires?: string;
    hasIdentitySelfie?: boolean;
    identityConfirmedAt?: string;
    workspaceAddress?: string;
    workspaceWindows?: string[];
    workspaceAccessNotes?: string;
    hasWorkspacePhoto?: boolean;
    taxAckAt?: string;
    taxEDelivery?: boolean;
    payoutMethod?: string;
    payoutHolderName?: string;
    payoutBankName?: string;
    payoutAccountType?: string;
    payoutRouting?: string;
    payoutAccountLast4?: string;
    hasPayoutProof?: boolean;
    payoutSubmittedAt?: string;
  };
  hasIdFile: boolean;
  submittedAt: string;
  approvedAt: string;
  inviteSentAt?: string;
  inviteExpiresAt?: string;
  inviteExpiredAt?: string;
  activatedAt: string;
  interviewAt: string;
  interviewSlotAt?: string;
  interviewBookedAt?: string;
  interviewResentAt?: string;
  interviewScheduleUrl?: string;
  interviewSkipped?: boolean;
  interviewSkippedAt?: string;
  rejectedAt?: string;
  abandonedAt?: string;
  suspendedAt?: string;
  unsuspendedAt?: string;
  notesUpdatedAt?: string;
  resetAt?: string;
  passwordChangedAt?: string;
  /** Last sign-in on wrapstar.wrrapd.com (via WP portal-auth) */
  portalLastLoginAt?: string;
  portalLoginCount?: number;
  /** Command Center temporarily reopened the onboarding portal for this active contractor */
  onboardingReopened?: boolean;
  onboardingReopenedAt?: string;
  onboardingClosedAt?: string;
  userId: number;
  createdAt: string;
};

/**
 * WordPress ops base. Prefer the api.wrrapd.com bridge (VM) — SiteGround often blocks
 * direct Cloud Run → apply.wrrapd.com calls, which made Applications look empty.
 */
function wpBase(): string {
  return (
    process.env.WRRAPD_WRAPSTARS_WP_BASE_URL ||
    process.env.WRRAPD_WRAPSTARS_APPLY_URL ||
    "https://api.wrrapd.com/api/wrapstars-wp-bridge"
  ).replace(/\/$/, "");
}

function opsKey(): string {
  const key = (process.env.WRRAPD_WRAPSTARS_OPS_API_KEY || "").trim();
  if (!key) {
    throw new Error(
      "WRRAPD_WRAPSTARS_OPS_API_KEY is not set on the tracking platform (must match WordPress WRRAPD_WRAPSTARS_OPS_API_KEY)",
    );
  }
  return key;
}

function opsHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json",
    "X-Wrrapd-Wrapstars-Ops-Key": opsKey(),
  };
}

async function parseJson(r: Response): Promise<Record<string, unknown>> {
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const msg =
      typeof body.message === "string"
        ? body.message
        : typeof body.error === "string"
          ? body.error
          : `HTTP ${r.status}`;
    throw new Error(msg);
  }
  return body;
}

export async function listWrapstarApplications(
  status?: string,
  search?: string,
): Promise<WrapstarApplication[]> {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (search && search.trim()) params.set("q", search.trim());
  const qs = params.toString();
  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/applications${qs ? `?${qs}` : ""}`, {
    headers: opsHeaders(),
    cache: "no-store",
  });
  const body = await parseJson(r);
  let apps = Array.isArray(body.applications)
    ? (body.applications as WrapstarApplication[])
    : [];
  apps = apps.map((a) => ({ ...a, applicationType: "wrapstar" as const }));
  // Client-side filter too (works even before SiteGround ops-api search is updated).
  if (search && search.trim()) {
    const needle = search.trim().toLowerCase();
    apps = apps.filter((a) => {
      const hay = [a.fullName, a.email, a.phoneMobile, a.city, String(a.id)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }
  return apps;
}

export async function getWrapstarApplication(id: number): Promise<WrapstarApplication> {
  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/applications/${id}`, {
    headers: opsHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await parseJson(r);
  if (!body.application || typeof body.application !== "object") {
    throw new Error("Application not found");
  }
  return body.application as WrapstarApplication;
}

/** Permanently delete a WrapStar application (duplicates). Active rows are rejected by WordPress. */
export async function deleteWrapstarApplication(id: number): Promise<void> {
  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/applications/${id}`, {
    method: "DELETE",
    headers: opsHeaders(),
    cache: "no-store",
  });
  await parseJson(r);
}

export type ApplicationAction =
  | "interview"
  | "resend_interview"
  | "approve"
  | "approve_without_interview"
  | "reject"
  | "activate"
  | "suspend"
  | "unsuspend"
  | "mark_declined"
  | "reinvite"
  | "resend_invite"
  | "reset_to_review"
  | "reopen_onboarding"
  | "close_onboarding"
  | "save_notes"
  | "save_bg_status"
  | "save_gig_evidence"
  | "move_to_wrapstar"
  | "move_to_joyrider";

export async function runWrapstarApplicationAction(
  id: number,
  action: ApplicationAction,
  opts?: { adminNotes?: string; rejectReason?: string; bgStatus?: string },
): Promise<{ application: WrapstarApplication; passwordIssued?: boolean }> {
  const payload: Record<string, string> = { action };
  if (opts?.adminNotes !== undefined) payload.adminNotes = opts.adminNotes;
  if (opts?.rejectReason !== undefined) payload.rejectReason = opts.rejectReason;
  if (opts?.bgStatus !== undefined) payload.bgStatus = opts.bgStatus;

  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/applications/${id}/action`, {
    method: "POST",
    headers: opsHeaders(),
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const body = await parseJson(r);
  if (!body.application || typeof body.application !== "object") {
    throw new Error("Action succeeded but application missing in response");
  }
  const result = body.result as { passwordIssued?: boolean } | undefined;
  return {
    application: body.application as WrapstarApplication,
    passwordIssued: result?.passwordIssued,
  };
}

export type InterviewSlotState = "open" | "booked" | "blocked" | "past";

export type InterviewSlot = {
  key: string;
  start: string;
  label: string;
  state: InterviewSlotState;
  booking?: {
    role: "wrapstar" | "driver" | "wraprider";
    appId: number;
    name: string;
    email: string;
    bookedAt: string;
  };
  note?: string;
};

export type InterviewCalendarDay = {
  date: string;
  label: string;
  slots: InterviewSlot[];
};

export type InterviewCalendar = {
  timezone: string;
  zoomUrl: string;
  leadMinutes: number;
  candidateDays: number;
  days: InterviewCalendarDay[];
  upcoming: {
    key: string;
    start: string;
    role: "wrapstar" | "driver" | "wraprider";
    appId: number;
    name: string;
    email: string;
  }[];
};

export async function getInterviewCalendar(opts?: {
  days?: number;
  offset?: number;
}): Promise<InterviewCalendar> {
  const params = new URLSearchParams();
  if (opts?.days) params.set("days", String(opts.days));
  if (opts?.offset) params.set("offset", String(opts.offset));
  const qs = params.toString();
  const r = await fetch(
    `${wpBase()}/wp-json/wrrapd/v1/interview-calendar${qs ? `?${qs}` : ""}`,
    { headers: opsHeaders(), cache: "no-store", signal: AbortSignal.timeout(20_000) },
  );
  const body = await parseJson(r);
  return body as unknown as InterviewCalendar;
}

export type InterviewCalendarAction = "block" | "unblock" | "block_day" | "unblock_day" | "cancel";

export async function updateInterviewCalendar(input: {
  action: InterviewCalendarAction;
  key?: string;
  date?: string;
  note?: string;
  notify?: boolean;
}): Promise<Record<string, unknown>> {
  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/interview-calendar`, {
    method: "POST",
    headers: opsHeaders(),
    body: JSON.stringify(input),
    cache: "no-store",
  });
  const body = await parseJson(r);
  if (body.ok === false) {
    throw new Error(typeof body.error === "string" ? body.error : "Calendar update failed");
  }
  return body;
}
