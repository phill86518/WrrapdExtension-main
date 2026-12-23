import type { ApplicationAction } from "./wrapstar-applications-admin";

export type DriverApplicationStatus =
  | "under_review"
  | "interview"
  | "approved"
  | "declined"
  | "rejected"
  | "abandoned"
  | "active"
  | string;

export type DriverApplication = {
  id: number;
  applicationType: "driver";
  status: DriverApplicationStatus;
  suspended: boolean;
  fullName: string;
  firstName?: string;
  nickname?: string;
  greetingName?: string;
  lastName?: string;
  email: string;
  phoneMobile: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  age21?: string;
  hasValidLicense?: string;
  hasVehicle: string;
  vehicleType?: string;
  hasSmartphone?: string;
  cleanDrivingRecord: string;
  availability?: string;
  whyDrive?: string;
  deliveryExperience?: string;
  backupName?: string;
  backupContact?: string;
  deliveryGigActive?: string;
  deliveryGigPlatforms?: string;
  fitScore?: number;
  fitBreakdown?: string;
  gigEvidenceStatus?: string;
  gigEvidenceNotes?: string;
  gigEvidenceAt?: string;
  bankAccountReady: string;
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
  /** ESIGN clickwrap acceptance (JoyRider agreement suite) */
  esignSuite?: string;
  esignVersion?: string;
  esignAcceptedAt?: string;
  esignTypedName?: string;
  esignIp?: string;
  esignUa?: string;
  esignDocs?: string;
  esignMethod?: string;
  icSignedAt?: string;
  hasIdFile: boolean;
  hasDrivingAbstractFile?: boolean;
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
  /** Last sign-in on joyrider.wrrapd.com (via WP portal-auth) */
  portalLastLoginAt?: string;
  portalLoginCount?: number;
  onboardingReopened?: boolean;
  onboardingReopenedAt?: string;
  onboardingClosedAt?: string;
  userId: number;
  createdAt: string;
  /** Compat with WrapStar UI fields */
  canDeliver?: string;
  whyWrapstar?: string;
};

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
      "WRRAPD_WRAPSTARS_OPS_API_KEY is not set on the tracking platform (must match WordPress)",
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

export async function listDriverApplications(
  status?: string,
  search?: string,
): Promise<DriverApplication[]> {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (search && search.trim()) params.set("q", search.trim());
  const qs = params.toString();
  const r = await fetch(
    `${wpBase()}/wp-json/wrrapd/v1/driver-applications${qs ? `?${qs}` : ""}`,
    {
      headers: opsHeaders(),
      cache: "no-store",
    },
  );
  const body = await parseJson(r);
  let apps = Array.isArray(body.applications)
    ? (body.applications as DriverApplication[])
    : [];
  apps = apps.map((a) => ({ ...a, applicationType: "driver" as const }));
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

export async function getDriverApplication(id: number): Promise<DriverApplication> {
  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/driver-applications/${id}`, {
    headers: opsHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await parseJson(r);
  if (!body.application || typeof body.application !== "object") {
    throw new Error("Driver application not found");
  }
  return { ...(body.application as DriverApplication), applicationType: "driver" };
}

/** Permanently delete a JoyRider application (duplicates). Active rows are rejected by WordPress. */
export async function deleteDriverApplication(id: number): Promise<void> {
  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/driver-applications/${id}`, {
    method: "DELETE",
    headers: opsHeaders(),
    cache: "no-store",
  });
  await parseJson(r);
}

export async function runDriverApplicationAction(
  id: number,
  action: ApplicationAction,
  opts?: {
    adminNotes?: string;
    rejectReason?: string;
    gigEvidenceStatus?: string;
    gigEvidenceNotes?: string;
  },
): Promise<{ application: DriverApplication; passwordIssued?: boolean }> {
  const payload: Record<string, string> = { action };
  if (opts?.adminNotes !== undefined) payload.adminNotes = opts.adminNotes;
  if (opts?.rejectReason !== undefined) payload.rejectReason = opts.rejectReason;
  if (opts?.gigEvidenceStatus !== undefined) payload.gigEvidenceStatus = opts.gigEvidenceStatus;
  if (opts?.gigEvidenceNotes !== undefined) payload.gigEvidenceNotes = opts.gigEvidenceNotes;

  const r = await fetch(`${wpBase()}/wp-json/wrrapd/v1/driver-applications/${id}/action`, {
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
    application: {
      ...(body.application as DriverApplication),
      applicationType: "driver",
    },
    passwordIssued: result?.passwordIssued,
  };
}
