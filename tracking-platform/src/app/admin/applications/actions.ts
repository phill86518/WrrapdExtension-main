"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { deleteWrapstarApplication } from "@/lib/wrapstar-applications-admin";
import { deleteDriverApplication } from "@/lib/driver-applications-admin";
import { deleteWrapriderApplication } from "@/lib/wraprider-applications-admin";
import type { HireRole } from "@/lib/role-labels";

export async function deleteApplicationAction(formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "admin") return;

  const id = Number(formData.get("appId") || 0);
  const rawRole = String(formData.get("role") || "wrapstar");
  const role: HireRole =
    rawRole === "driver" ? "driver" : rawRole === "wraprider" ? "wraprider" : "wrapstar";
  if (!id) {
    redirect("/admin/applications?error=" + encodeURIComponent("Missing application id"));
  }

  try {
    if (role === "driver") await deleteDriverApplication(id);
    else if (role === "wraprider") await deleteWrapriderApplication(id);
    else await deleteWrapstarApplication(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Delete failed";
    redirect(`/admin/applications?error=${encodeURIComponent(msg)}`);
  }

  revalidatePath("/admin/applications");
  revalidatePath(`/admin/applications/${id}`);
  redirect("/admin/applications?deleted=1");
}
