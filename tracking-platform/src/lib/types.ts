export type OrderStatus =
  | "pending"
  | "scheduled"
  | "assigned"
  | "accepted"
  | "in_progress"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "refunded"
  /** @deprecated Prefer in_progress — kept for legacy Firestore rows */
  | "en_route";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "New",
  scheduled: "Scheduled",
  assigned: "Assigned",
  accepted: "Accepted by WrapStar",
  in_progress: "Wrapping",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
  en_route: "Wrapping",
};

/** Statuses an admin can set from a menu, in workflow order. */
export const ORDER_STATUS_MENU: OrderStatus[] = [
  "pending",
  "scheduled",
  "assigned",
  "accepted",
  "in_progress",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "refunded",
];

export function orderStatusLabel(status: string | undefined): string {
  return ORDER_STATUS_LABEL[status as OrderStatus] || "Scheduled";
}

/** @deprecated Use OrderStatus */
export type DeliveryStatus = OrderStatus;

export type OnboardingStatus = "pending" | "approved" | "rejected";

export type AssignmentSource = "auto" | "manual";

/** Auto-match is a proposal until ops approves it in Command Center → Allocations. */
export type AllocationStatus = "proposed" | "unallocated" | "approved";

export type FulfillmentMode = "self_delivery" | "driver_final_mile";

/** Where the shopper placed the underlying gift order (multi-retailer ingest + ops). */
export type OrderRetailer =
  | "Amazon"
  | "Target"
  | "Lego"
  | "Ulta"
  | "Walmart"
  | "Nordstrom"
  | "Kohl's"
  | "Sephora"
  | "Best Buy"
  | "Etsy"
  | "Shopify";

/** Per-order wrap workflow inside a WrapStar shift. */
export type WrapOrderPhase =
  | "queued"
  | "recording"
  | "label_ready"
  | "complete";

export type FlowerPickupLocation = {
  retailer: "publix" | "target" | "sams" | string;
  storeName: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  productTitle: string;
  retailPrice: number;
  chargedPrice: number;
  sku?: string;
  productUrl?: string;
  imageUrl?: string;
};

export type HubReceipt = {
  status: "received" | "partial" | "damaged" | "missing";
  at: string;
  by: string;
  note?: string;
};

/**
 * An item that arrived at the hub but was not selected for Wrrapd gift-wrapping.
 * Terms: it is the shopper's to collect; they call Customer Service within 48 hours of `receivedAt`.
 */
export type HeldItem = {
  id: string;
  description: string;
  receivedAt: string;
  by: string;
  pickupBy: string;
  status: "held" | "picked_up" | "closed";
  customerNotifiedAt?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  note?: string;
};

export type OrderLineItem = {
  asin?: string;
  title?: string;
  imageUrl?: string;
  /** Legacy: wrrapd | upload | ai */
  wrappingOption?: string;
  flowers?: boolean;
  /** Bouquet title or legacy flowers-N id */
  flowerDesign?: string;
  flowerOfferId?: string;
  flowerAmount?: number;
  flowerImageUrl?: string;
  uploadedDesignPath?: string;
  uploadedDesignFileName?: string;
  /** HTTPS URL for gift-wrap design preview (AI or upload) — email / admin */
  wrappingDesignImageUrl?: string;
  /** GCS object path in wrrapd-media (print / large-format workflow) */
  wrappingDesignStoragePath?: string;
  /** Basename for printer / ops */
  wrappingDesignFileName?: string;
  aiDesignTitle?: string;
  aiDesignDescription?: string;
  giftMessage?: string;
  senderName?: string;
  occasion?: string;
  /** Loose item that needs a cardboard box before the paper is cut. */
  needsGiftBox?: boolean;
  /** Anticipated box size when needsGiftBox is set, e.g. "12 x 9 x 4 in" or "14 x 10 x 3 in estimate". */
  giftBoxSize?: string;
  /** Where giftBoxSize came from. */
  giftBoxSource?: "package" | "product" | "category";
  /** Retailer package size when the product page listed one. */
  packageDimensions?: string;
  /** Retailer product size when the product page listed one. */
  productDimensions?: string;
  /** Retailer department, used when no dimensions were listed. */
  itemCategory?: string;
  /** Optional unit price in USD cents when known from checkout */
  unitPriceCents?: number;
  /** Gift-wrap base for this unit in USD cents (before volume discount). */
  wrapBaseCents?: number;
  /** This unit's share of a multi-item wrap-base discount, in USD cents. */
  wrapDiscountCents?: number;
};

export type Order = {
  /**
   * Wrrapd-internal primary key (Firestore document id), e.g. `wrr-` + hex, generated at ingest/create.
   * Unrelated to Amazon’s order id; see `externalOrderId` for partner-facing reference.
   */
  id: string;
  customerName: string;
  customerPhone: string;
  recipientName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  scheduledFor: string;
  /** Assigned WrapStar (10-digit employee id, prefix 8). */
  wrapstarId?: string;
  wrapstarName?: string;
  /**
   * @deprecated Prefer wrapstarId — kept for legacy Firestore / route code during migration.
   */
  driverId?: string;
  /** @deprecated Prefer wrapstarName */
  driverName?: string;
  assignmentSource?: AssignmentSource;
  status: OrderStatus;
  trackingToken: string;
  etaMinutes?: number;
  latestLocation?: {
    lat: number;
    lng: number;
    updatedAt: string;
  };
  /** Door / hand-off photo — set only by the delivery step. */
  proofPhotoUrl?: string;
  /** Wrapped-gift photo from the wrap step; does not change delivery status. */
  wrapPhotoUrl?: string;
  wrapPhotoAt?: string;
  deliveredAt?: string;
  refunds?: Array<{
    id: string;
    amountCents: number;
    kind: string;
    reason: string;
    by: string;
    at: string;
  }>;
  refundedCents?: number;
  /** Shopper status messages already sent (each fires once). */
  notifiedOutForDeliveryAt?: string;
  notifiedDeliveredAt?: string;
  deliveryProof?: {
    lat?: number;
    lng?: number;
    accuracyM?: number;
    handedTo?: string;
    at: string;
    by: string;
  };
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
  /** Amazon ship day + 1 in production; test phase uses planner dates */
  sourceNote?: string;
  /**
   * Partner-facing reference when set (e.g. Amazon checkout id). Distinct from `id`.
   * UI should prefer this for labels when present; `id` remains the system key for APIs.
   */
  externalOrderId?: string;
  /** Retailer's own order number(s) from the confirmation page, the shopper, or the hub — matches the packing slip. */
  retailerOrderNumbers?: string[];
  /** Hub check-in of the retailer package(s) for this order. */
  hubReceipt?: HubReceipt;
  heldItems?: HeldItem[];
  /** Per WrapStar + calendar day (ET): optimized stop order (1 = first after leaving depot) */
  stopSequence?: number;
  customerEmail?: string;
  /** Lowercase trimmed gifter email — join key for WordPress / future “my orders” (pay server Phase 1). */
  customerEmailNorm?: string;
  /** Stable id per `customerEmailNorm` from pay server `customers/email_to_customer_id.json`. */
  wrrapdCustomerId?: string;
  /** Amazon header "Deliver to {Name}" — used for thank-you salutation when set */
  customerGreetingName?: string;
  /** Amazon YYYY-MM-DD values seen at ingest when customer must choose combined vs fastest Wrrapd */
  amazonDeliveryDatesSnapshot?: string[];
  deliveryPreferencePending?: boolean;
  /** ISO instant — respond by this time (EOD Eastern on order day) */
  deliveryPreferenceRespondBy?: string;
  /** Secret link segment for /delivery-choice */
  deliveryPreferenceToken?: string;
  /** together | earliest | together_deadline_default | set by customer */
  deliveryPreferenceChoice?: string;
  /** Wrapped items included in this Wrrapd order (for notifications + ops context). */
  lineItems?: OrderLineItem[];
  /** E-tailer attribution; omit on legacy rows (treat as unknown / Amazon-only flows historically). */
  retailer?: OrderRetailer;
  /**
   * Non-Amazon retailer's OWN promised delivery date (YYYY-MM-DD, Eastern) captured at checkout.
   * When present, customer notifications show this date + 1 day; when absent, safe wording is used.
   */
  retailerEstimatedDeliveryDate?: string;
  /** Order merchandise / wrap value in USD cents when known from checkout ingest. */
  orderValueCents?: number;
  /** Gift-wrap + AI + upload revenue (pre-tax) in cents from checkout. */
  wrapRevenueCents?: number;
  /** Flowers revenue (pre-tax) in cents from checkout. */
  flowersRevenueCents?: number;
  /**
   * How final mile is staffed.
   * - self_delivery: WrapStar wraps and delivers
   * - driver_final_mile: WrapStar wraps; separate DeliveryDriver does final mile
   */
  fulfillmentMode?: FulfillmentMode;
  /** Assigned courier Driver (separate from WrapStar). Not the legacy driverId alias. */
  courierDriverId?: string;
  courierDriverName?: string;
  /** Special delivery instructions for the courier (from checkout when ingested). */
  deliveryInstructions?: string;
  /** When true (or flowers on line items), driver should pick up flowers. */
  pickupFlowers?: boolean;
  /** Retail store pickup details for manual florist orders + drivers. */
  flowerPickup?: FlowerPickupLocation[];
  /** Florist shop order / ticket number when flowers were placed. */
  floristOrderNumber?: string;
  /** ISO deliver-by deadline for the giftee drop-off. */
  deliverBy?: string;
  /** WrapStar shift that owns today's wrap job for this order. */
  wrapShiftId?: string;
  /** Wrap workflow phase for Admin + WrapStar App. */
  wrapPhase?: WrapOrderPhase;
  wrapVideoStartedAt?: string;
  wrapFinishedAt?: string;
  wrapVideoEndedAt?: string;
  wrapVideoUrl?: string;
  /** Driver-only label QR (PNG) after Finished wrapping. */
  driverLabelQrUrl?: string;
  /** Opaque token for /api/driver/scan/[token] — designated Drivers only. */
  driverLabelToken?: string;
  /** Extra per-item label tokens when one order has more than one wrap. */
  itemLabelTokens?: string[];
  /**
   * Set when WrapStar ends video and wrap is complete — courier may pick up.
   * Admin board uses this with wrapPhase === "complete".
   */
  readyForCourierAt?: string;
  /**
   * proposed = auto-match within 15 miles, waiting for Command Center approval.
   * unallocated = no WrapStar in range (manual assign).
   * approved = live on Orders / WrapStar / JoyRider modules.
   * Legacy rows without this field that already have a WrapStar stay on the boards.
   */
  allocationStatus?: AllocationStatus;
  allocationApprovedAt?: string;
  allocationApprovedBy?: string;
  proposedWrapstarId?: string;
  proposedWrapstarName?: string;
  proposedCourierDriverId?: string;
  proposedCourierDriverName?: string;
  proposedDistanceMiles?: number;
  proposedFulfillmentMode?: FulfillmentMode;
};

export type MetroId =
  | "jacksonville"
  | "orlando"
  | "tampa"
  | "miami"
  | "fort_lauderdale"
  | "atlanta"
  | "savannah"
  | "new_york";

export type Metro = {
  id: MetroId;
  name: string;
  /** ZIP prefixes (3-digit) that map into this metro */
  zipPrefixes: string[];
  driverUnlockMinWrapOnlyCount: number;
};

export type WrapStar = {
  /** 10-digit employee id: 8 + YY + state + zipRev + serial */
  id: string;
  displayId: string;
  name: string;
  /** Home / base ZIP for proximity allocation */
  homePostalCode: string;
  servicePostalCodes?: string[];
  /** Tie-breaker only (lower = preferred when distances equal) */
  allocationRank: number;
  email?: string;
  phone?: string;
  /** Legacy drv-* id if migrated */
  legacyDriverId?: string;
  /** Able to deliver wrapped gifts (hybrid). Default true for seeded founders. */
  canDeliver?: boolean;
  hasVehicle?: boolean;
  /** Max delivery distance band from apply form, e.g. "15-30" */
  deliveryMaxDistance?: string;
  /** Derived: !canDeliver */
  wrapOnly?: boolean;
  /** Optional assigned courier for wrap-only WrapStars */
  assignedDriverId?: string;
  metroId?: MetroId;
  /** Owns a large-format printer → can print custom-design (upload / AI) wrapping paper. */
  hasPrinter?: boolean;
  /** Printer size key from the apply form: under24 | 24 | 36 | 44plus */
  printerSize?: string;
  /**
   * Person-specific hourly rate (cents). Set at Approve onboarding (or edited on roster).
   * Wins over ZIP table and role default when present.
   */
  hourlyRateCents?: number;
  /**
   * WrapRiders are a third hire category. They still get a WrapStar roster row (prefix 8)
   * so the wrap app and wrap allocation work — Command Center hides them from /admin/wrapstars.
   */
  hireRole?: "wrapstar" | "wraprider";
  wrapriderId?: string;
};

/**
 * Courier / final-mile Driver — separate from WrapStar.
 * Do not confuse with legacy Order.driverId (which mirrored wrapstarId).
 */
export type DeliveryDriver = {
  /** 10-digit employee id: 7 + YY + state + zipRev + serial */
  id: string;
  displayId: string;
  name: string;
  homePostalCode: string;
  servicePostalCodes?: string[];
  metroId: MetroId;
  status: OnboardingStatus;
  email?: string;
  phone?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  /** Person-specific hourly rate (cents). Set at activation; wins over ZIP / role default. */
  hourlyRateCents?: number;
  hireRole?: "driver" | "wraprider";
  wrapriderId?: string;
};

/**
 * Hybrid wrap + deliver contractor — Command Center’s third ops category (IDs prefix 6).
 * Linked wrapstarId / courierDriverId power the two contractor apps; ops monitors here.
 */
export type WrapRider = {
  id: string;
  displayId: string;
  name: string;
  homePostalCode: string;
  metroId?: MetroId;
  status: OnboardingStatus;
  email?: string;
  phone?: string;
  notes?: string;
  applicationId?: number;
  wrapstarId?: string;
  courierDriverId?: string;
  vehicleType?: string;
  hasPrinter?: boolean;
  printerSize?: string;
  /** Person-specific hourly rate (cents). Set at activation; wins over ZIP / role default. */
  hourlyRateCents?: number;
  createdAt: string;
  updatedAt: string;
};

/** @deprecated Use WrapStar — legacy alias, not DeliveryDriver */
export type Driver = WrapStar;

export type WrapStarProfile = {
  wrapstarId: string;
  /** @deprecated Prefer wrapstarId */
  driverId?: string;
  onboardingStatus: OnboardingStatus;
  notes?: string;
  /** Admin: force available on YYYY-MM-DD even if WrapStar missed deadline */
  forcedAvailableDates?: string[];
  /**
   * Optional per-WrapStar platform keep on gift-wrap gross (%).
   * When set, overrides global PayoutConfig.platformTakeWrapPercent.
   */
  platformTakeWrapPercent?: number;
  /**
   * Optional per-WrapStar platform keep on flowers gross (%).
   * When set, overrides global PayoutConfig.platformTakeFlowersPercent.
   */
  platformTakeFlowersPercent?: number;
};

/** @deprecated Use WrapStarProfile */
export type DriverProfile = WrapStarProfile;

export type WeekAvailabilityRecord = {
  wrapstarId?: string;
  /** @deprecated Prefer wrapstarId */
  driverId?: string;
  /** ISO date YYYY-MM-DD of the Monday starting that work week */
  weekStartMonday: string;
  submittedAt: string;
  /** calendar date YYYY-MM-DD -> shift availability */
  days: Record<string, DayShiftAvailability>;
};

export type DayShiftAvailability = {
  morning: boolean; // 7:00 AM - 1:00 PM
  afternoon: boolean; // 1:00 PM - 7:00 PM
};

export type WrapStarShiftStatus = "sheet" | "active" | "ended" | "handed_off" | "cancelled";

/** One gift inside a shift. The morning email and the JoyRider label share `code`. */
export type WrapShiftItemPhase = "queued" | "open" | "recording" | "wrapped" | "done";

export type WrapShiftItem = {
  id: string;
  orderId: string;
  lineIndex: number;
  /** Short code printed in the 8am email and scanned to open this gift. */
  code: string;
  /** Opaque token encoded in the QR. Same token is reprinted onto the shipper box. */
  scanToken: string;
  title: string;
  imageUrl?: string;
  occasion?: string;
  wrappingPaper: string;
  customPrint: boolean;
  printFileUrl?: string;
  printFileName?: string;
  /** Loose item: pick up this box before cutting paper. */
  needsBox: boolean;
  boxSize?: string;
  phase: WrapShiftItemPhase;
  openedAt?: string;
  cameraStartedAt?: string;
  /** Set when the cardboard box is in hand, before the paper is cut. */
  boxPickedAt?: string;
  wrappedAt?: string;
  labeledAt?: string;
};

export type WrapStarShift = {
  id: string;
  wrapstarId: string;
  /** Eastern calendar date YYYY-MM-DD */
  dateKey: string;
  startedAt: string;
  /** Set by End shift. Pay uses this timestamp with startedAt. */
  endedAt?: string;
  status: WrapStarShiftStatus;
  /** Ordered list of order ids for this shift (stopSequence). */
  orderIds: string[];
  /** One row per gift on the morning sheet. */
  items?: WrapShiftItem[];
  /** WrapStar confirmed custom/AI wrap paper printed for the day. */
  printsConfirmedAt?: string;
  /** When the 8am gift sheet email went out. */
  morningEmailSentAt?: string;
  handedOffAt?: string;
  createdAt: string;
  updatedAt: string;
};

/** Live video chunk metadata while wrapping a single order. */
export type WrapStarShiftVideo = {
  id: string;
  shiftId: string;
  orderId: string;
  wrapstarId: string;
  segmentIndex: number;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  storagePath?: string;
  downloadUrl?: string;
  contentType: string;
  byteSize?: number;
  kind?: "live_chunk" | "final";
  createdAt: string;
};

export type OrdersFilePayload = {
  version: number;
  orders: Order[];
};

export type EarningsEntry = {
  id: string;
  orderId: string;
  wrapstarId: string;
  wrapstarName: string;
  basePayCents: number;
  peakBonusCents: number;
  tipsCents: number;
  feesCents: number;
  netCents: number;
  currency: "USD";
  earnedAt: string;
  payoutId?: string;
  status: "unpaid" | "included_in_payout" | "paid";
  /** Gross wrap revenue used for % split (cents). */
  wrapRevenueCents?: number;
  /** Gross flowers revenue used for % split (cents). */
  flowersRevenueCents?: number;
  /** Platform keep on wrap (cents). */
  platformWrapTakeCents?: number;
  /** Platform keep on flowers (cents). */
  platformFlowersTakeCents?: number;
};

export type PayoutBatch = {
  id: string;
  wrapstarId: string;
  wrapstarName: string;
  earningIds: string[];
  grossCents: number;
  netCents: number;
  currency: "USD";
  status: "pending" | "paid" | "failed";
  method: "manual_ach_export" | "stripe_connect";
  reference?: string;
  createdAt: string;
  paidAt?: string;
  periodStart?: string;
  periodEnd?: string;
};

export type HourlyZipRate = {
  /** 5-digit ZIP or 3-digit prefix */
  zip: string;
  wrapstarCents: number;
  joyriderCents: number;
  /** WrapRider (third hire track) hourly — own rate, not derived from the other two. Optional on legacy rows. */
  wrapriderCents?: number;
};

export type PayoutConfig = {
  /** @deprecated Per-order fallback — retired. Hourly ZIP rates are the pay model. */
  basePayCents: number;
  peakMultiplier: number;
  tipPassthrough: boolean;
  platformFeeCents: number;
  /** @deprecated Revenue-split model retired 2026-09-13. */
  platformTakeWrapPercent: number;
  /** @deprecated Revenue-split model retired 2026-09-13. */
  platformTakeFlowersPercent: number;
  /** Unused for wrapping (WrapStars are paid $30/dozen). Kept so older ZIP tables still load. */
  wrapstarHourlyCents: number;
  /** Default JoyRider delivery rate (cents) for the planned Amazon Flex-style route. */
  joyriderHourlyCents: number;
  /** Default WrapRider delivery rate (cents) for the planned route. Wrapping is $30/dozen. */
  wrapriderHourlyCents?: number;
  /** @deprecated Wrapping pay has no pace reduction. Kept on older config rows. */
  wrapstarPaceGiftsPerHour: number;
  /** Exact ZIP or 3-digit prefix overrides. */
  hourlyByZip: HourlyZipRate[];
  /** Thursday cron sends payouts only when automatic. Manual = Command Center button only. */
  weeklyPayoutMode?: "manual" | "automatic";
  updatedAt: string;
};

/** Normalize legacy en_route → in_progress for UI/logic. */
export function normalizeOrderStatus(status: string | undefined): OrderStatus {
  if (status === "en_route") return "in_progress";
  const allowed: OrderStatus[] = [
    "pending",
    "scheduled",
    "assigned",
    "accepted",
    "in_progress",
    "out_for_delivery",
    "delivered",
    "cancelled",
    "refunded",
    "en_route",
  ];
  if (status && (allowed as string[]).includes(status)) return status as OrderStatus;
  return "scheduled";
}

/** Prefer wrapstarId; fall back to legacy driverId. */
export function orderWrapstarId(o: Pick<Order, "wrapstarId" | "driverId">): string | undefined {
  return o.wrapstarId || o.driverId;
}

/** True once ops approved (or legacy row already had a live WrapStar). */
export function isAllocationCommitted(
  o: Pick<Order, "allocationStatus" | "assignmentSource" | "wrapstarId" | "driverId">,
): boolean {
  if (o.allocationStatus === "approved") return true;
  if (o.assignmentSource === "manual" && orderWrapstarId(o)) return true;
  if (
    orderWrapstarId(o) &&
    o.allocationStatus !== "proposed" &&
    o.allocationStatus !== "unallocated"
  ) {
    return true;
  }
  return false;
}

/** Orders / WrapStar / JoyRider boards — hide the allocation queue. */
export function isAllocationReleasedToModules(
  o: Pick<Order, "allocationStatus" | "assignmentSource" | "wrapstarId" | "driverId">,
): boolean {
  if (o.allocationStatus === "proposed" || o.allocationStatus === "unallocated") return false;
  return true;
}

export function orderWrapstarName(o: Pick<Order, "wrapstarName" | "driverName">): string | undefined {
  return o.wrapstarName || o.driverName;
}

export function orderCourierDriverId(o: Pick<Order, "courierDriverId">): string | undefined {
  return o.courierDriverId || undefined;
}

export function resolveFulfillmentMode(
  o: Pick<Order, "fulfillmentMode" | "courierDriverId">,
  wrapstar?: Pick<WrapStar, "canDeliver" | "wrapOnly"> | null,
): FulfillmentMode {
  if (o.fulfillmentMode === "self_delivery" || o.fulfillmentMode === "driver_final_mile") {
    return o.fulfillmentMode;
  }
  if (o.courierDriverId) return "driver_final_mile";
  if (wrapstar?.wrapOnly === true || wrapstar?.canDeliver === false) return "driver_final_mile";
  return "self_delivery";
}
