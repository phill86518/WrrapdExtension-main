import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  getInterviewCalendar,
  updateInterviewCalendar,
  type InterviewCalendar,
  type InterviewCalendarAction,
  type InterviewSlot,
} from "@/lib/wrapstar-applications-admin";
import { hireRoleLabel, type HireRole } from "@/lib/role-labels";
import { formatDateTimeNy } from "@/lib/ny-date";

export const dynamic = "force-dynamic";

const BASE = "/admin/applications/interviews";
const ACTIONS: InterviewCalendarAction[] = ["block", "unblock", "block_day", "unblock_day", "cancel"];

function pick(v: string | string[] | undefined): string | undefined {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return undefined;
}

function weekParam(raw: string | undefined): number {
  const n = Number(raw || 0);
  return Number.isFinite(n) ? Math.max(-1, Math.min(8, Math.trunc(n))) : 0;
}

function currentTimeMs(): number {
  return Date.now();
}

async function calendarAction(formData: FormData) {
  "use server";
  const session = await getSession();
  if (!session || session.role !== "admin") return;
  const action = String(formData.get("action") || "") as InterviewCalendarAction;
  const w = weekParam(String(formData.get("w") || "0"));
  const back = (q: string) => `${BASE}?w=${w}&${q}`;
  if (!ACTIONS.includes(action)) redirect(back("err=Unknown+action"));
  try {
    await updateInterviewCalendar({
      action,
      key: String(formData.get("key") || "") || undefined,
      date: String(formData.get("date") || "") || undefined,
      note: String(formData.get("note") || "") || undefined,
      notify: formData.get("notify") === "1",
    });
  } catch (e) {
    redirect(back(`err=${encodeURIComponent(e instanceof Error ? e.message : String(e))}`));
  }
  revalidatePath(BASE);
  revalidatePath("/admin/applications");
  const ok =
    action === "cancel" ? (formData.get("notify") === "1" ? "cancel_notify" : "cancel_quiet") : action;
  redirect(back(`ok=${ok}`));
}

const OK_TEXT: Record<string, string> = {
  block: "Slot blocked — candidates can no longer pick it.",
  unblock: "Slot reopened for candidates.",
  block_day: "Every open slot that day is blocked.",
  unblock_day: "Blocked slots that day are open again (bookings untouched).",
  cancel_notify: "Booking cancelled — the candidate was emailed a fresh set of times.",
  cancel_quiet: "Booking cancelled quietly — no email was sent.",
};

function Hidden({ w, action, k, date }: { w: number; action: string; k?: string; date?: string }) {
  return (
    <>
      <input type="hidden" name="w" value={w} />
      <input type="hidden" name="action" value={action} />
      {k ? <input type="hidden" name="key" value={k} /> : null}
      {date ? <input type="hidden" name="date" value={date} /> : null}
    </>
  );
}

function SlotCell({ slot, w, nowMs }: { slot: InterviewSlot; w: number; nowMs: number }) {
  const started = new Date(slot.start).getTime() <= nowMs;
  if (slot.state === "booked" && slot.booking) {
    const b = slot.booking;
    return (
      <div className="rounded-md border border-sky-300 bg-sky-50 p-1.5 text-xs text-sky-950">
        <Link
          href={`/admin/applications/${b.appId}?role=${b.role}`}
          className="block truncate font-semibold underline"
          title={b.email}
        >
          {b.name || b.email || `#${b.appId}`}
        </Link>
        <span className="block text-[11px] text-sky-800">{hireRoleLabel(b.role as HireRole)}</span>
        {!started ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-[11px] text-sky-800">Cancel…</summary>
            <form action={calendarAction} className="mt-1 space-y-1">
              <Hidden w={w} action="cancel" k={slot.key} />
              <button
                name="notify"
                value="1"
                className="w-full rounded bg-rose-700 px-1.5 py-1 text-[11px] text-white hover:bg-rose-800"
              >
                Cancel + email new times
              </button>
              <button
                name="notify"
                value="0"
                className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
              >
                Cancel quietly
              </button>
            </form>
          </details>
        ) : null}
      </div>
    );
  }
  if (slot.state === "blocked") {
    return (
      <form
        action={calendarAction}
        className="rounded-md border border-slate-300 bg-[repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9_6px,#e2e8f0_6px,#e2e8f0_12px)] p-1.5 text-xs text-slate-600"
      >
        <Hidden w={w} action="unblock" k={slot.key} />
        <span className="block font-medium">Blocked</span>
        {slot.note ? <span className="block truncate text-[11px]" title={slot.note}>{slot.note}</span> : null}
        {!started ? (
          <button className="mt-1 text-[11px] font-medium text-slate-800 underline">Reopen</button>
        ) : null}
      </form>
    );
  }
  if (slot.state === "past") {
    return (
      <div
        className="rounded-md border border-slate-200 bg-slate-100 p-1.5 text-xs text-slate-400"
        title="Too soon or already past — candidates cannot pick it"
      >
        —
      </div>
    );
  }
  return (
    <form action={calendarAction} className="rounded-md border border-emerald-200 bg-white p-1.5 text-xs">
      <Hidden w={w} action="block" k={slot.key} />
      <span className="block font-medium text-emerald-800">Open</span>
      <button className="mt-1 text-[11px] text-slate-500 underline hover:text-slate-800">Block</button>
    </form>
  );
}

export default async function AdminInterviewCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    redirect(`/admin?next=${encodeURIComponent(BASE)}`);
  }
  const sp = await searchParams;
  const w = weekParam(pick(sp.w));
  const ok = pick(sp.ok);
  const err = pick(sp.err);

  let cal: InterviewCalendar | null = null;
  let loadError = "";
  try {
    cal = await getInterviewCalendar({ days: 7, offset: w * 7 });
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }
  const nowMs = currentTimeMs();
  const days = cal?.days || [];
  const rowCount = days[0]?.slots.length || 0;
  const rows = Array.from({ length: rowCount }, (_, i) => i);
  const upcoming = cal?.upcoming || [];

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-sm">
        <Link href="/admin/applications" className="text-slate-600 underline">
          ← Applications
        </Link>
      </p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">Interview calendar</h1>
      <p className="mt-1 text-sm text-slate-600">
        Candidates in <strong>interview</strong> status pick a 30-minute Zoom slot (12–3 PM and 5–8 PM ET)
        from the next {cal?.candidateDays ?? 7} days. Booked and blocked slots are greyed out for everyone
        else; slots less than {Math.round((cal?.leadMinutes ?? 120) / 60)} hours away close automatically.
        Booking sends the Zoom link, a calendar invite, and a reminder 2 hours before.
      </p>

      {ok && OK_TEXT[ok] ? (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {OK_TEXT[ok]}
        </p>
      ) : null}
      {err ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{err}</p>
      ) : null}
      {loadError ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
          Could not load the calendar: {loadError}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        {w > -1 ? (
          <Link href={`${BASE}?w=${w - 1}`} className="rounded border border-slate-300 bg-white px-3 py-1.5">
            ← Previous 7 days
          </Link>
        ) : null}
        {w !== 0 ? (
          <Link href={BASE} className="rounded border border-slate-300 bg-white px-3 py-1.5">
            Today
          </Link>
        ) : null}
        {w < 8 ? (
          <Link href={`${BASE}?w=${w + 1}`} className="rounded border border-slate-300 bg-white px-3 py-1.5">
            Next 7 days →
          </Link>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded border border-emerald-300 bg-white" /> Open
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded border border-sky-300 bg-sky-100" /> Booked
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded border border-slate-300 bg-slate-200" /> Blocked
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded border border-slate-200 bg-slate-100" /> Closed / past
          </span>
        </span>
      </div>

      {days.length ? (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[56rem] table-fixed border-collapse text-left">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="w-20 px-2 py-2">ET</th>
                {days.map((d) => {
                  const hasOpen = d.slots.some((s) => s.state === "open");
                  const hasBlock = d.slots.some((s) => s.state === "blocked");
                  return (
                    <th key={d.date} className="px-1.5 py-2 align-top">
                      <span className="block font-semibold text-slate-900">{d.label}</span>
                      <span className="mt-1 flex flex-wrap gap-x-2 font-normal">
                        {hasOpen ? (
                          <form action={calendarAction}>
                            <Hidden w={w} action="block_day" date={d.date} />
                            <button className="text-[11px] underline">Block day</button>
                          </form>
                        ) : null}
                        {hasBlock ? (
                          <form action={calendarAction}>
                            <Hidden w={w} action="unblock_day" date={d.date} />
                            <button className="text-[11px] underline">Open day</button>
                          </form>
                        ) : null}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr
                  key={i}
                  className={`border-t border-slate-100 ${
                    i > 0 && days[0].slots[i].label === "5:00 PM" ? "border-t-4 border-t-slate-200" : ""
                  }`}
                >
                  <td className="px-2 py-1 text-xs font-medium whitespace-nowrap text-slate-600">
                    {days[0].slots[i].label}
                  </td>
                  {days.map((d) => (
                    <td key={d.date} className="px-1 py-1 align-top">
                      {d.slots[i] ? <SlotCell slot={d.slots[i]} w={w} nowMs={nowMs} /> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Upcoming interviews</h2>
        {upcoming.length ? (
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {upcoming.map((u) => (
              <li key={u.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-56 font-medium text-slate-900">{formatDateTimeNy(u.start)}</span>
                <Link href={`/admin/applications/${u.appId}?role=${u.role}`} className="underline">
                  {u.name || u.email || `#${u.appId}`}
                </Link>
                <span className="text-xs text-slate-500">
                  {hireRoleLabel(u.role as HireRole)} · {u.email}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No interviews booked yet.</p>
        )}
        {cal?.zoomUrl ? (
          <p className="mt-3 text-xs text-slate-500">
            Zoom room for every interview:{" "}
            <a href={cal.zoomUrl} target="_blank" rel="noreferrer" className="underline">
              {cal.zoomUrl}
            </a>
          </p>
        ) : null}
      </section>
    </div>
  );
}
