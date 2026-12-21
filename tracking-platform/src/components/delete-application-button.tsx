"use client";

type Props = {
  action: (formData: FormData) => Promise<void>;
  appId: number;
  role: "wrapstar" | "driver" | "wraprider";
  status: string;
  name?: string;
  compact?: boolean;
};

export function DeleteApplicationButton({
  action,
  appId,
  role,
  status,
  name,
  compact = false,
}: Props) {
  if (status === "active") {
    return (
      <p className={compact ? "text-[11px] text-slate-400" : "text-xs text-slate-500"}>
        Active — cannot delete
      </p>
    );
  }

  const who = name?.trim() || `#${appId}`;
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (
          !window.confirm(
            `Permanently delete application ${who}? This is for clearing duplicates and cannot be undone.`,
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="appId" value={appId} />
      <input type="hidden" name="role" value={role} />
      <button
        type="submit"
        className={
          compact
            ? "rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
            : "rounded bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800"
        }
      >
        {compact ? "Delete" : "Delete application"}
      </button>
    </form>
  );
}
