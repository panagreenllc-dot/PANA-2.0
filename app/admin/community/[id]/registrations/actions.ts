"use server";
// Admin → Community → Registrations (Tech Con built-in registration). Every action requires an admin and is audited.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseUuid } from "@/lib/incubator";
import { parseCapacity } from "@/lib/event-registration";
import {
  adminPendingEmailIds, adminRegistrationPost, deleteRegistration, saveRegistrationSettings, sendConfirmation,
} from "@/lib/event-registration-repo";

/** Max confirmation emails re-sent per click, to stay well under Resend's free 100/day shared with the rest of the site. */
const RESEND_BATCH = 40;

const page = (postId: string) => `/admin/community/${postId}/registrations`;
const back = (postId: string, q: Record<string, string>) => `${page(postId)}?${new URLSearchParams(q).toString()}`;
const refresh = (postId: string) => { revalidatePath(page(postId)); revalidatePath("/techcon"); revalidatePath("/techcon/register"); };

export async function registrationSettingsAction(fd: FormData) {
  const admin = await requireAdmin();
  const postId = parseUuid(fd.get("post_id"));
  if (!postId) redirect("/admin/community");
  const isOpen = fd.get("is_open") === "open";
  const cap = parseCapacity(fd.get("capacity"));
  if (!cap.ok) redirect(back(postId, { error: "Capacity must be blank (no cap) or a whole number from 1 to 100000." }));
  const ok = await saveRegistrationSettings(postId, isOpen, cap.capacity, admin.id).catch((e) => { console.error("saveRegistrationSettings failed", e); return false; });
  if (ok) await audit(admin.id, "event_registration_settings", "community_post", postId, `registration ${isOpen ? "open" : "closed"}, capacity ${cap.capacity ?? "none"}`);
  refresh(postId);
  redirect(back(postId, ok ? { notice: "settings" } : { error: "Couldn't save the registration settings." }));
}

export async function resendConfirmationAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseUuid(fd.get("id"));
  const reg = id ? await adminRegistrationPost(id) : null;
  if (!id || !reg) redirect("/admin/community");
  if (reg.status !== "registered") redirect(back(reg.post_id, { error: "That registration is cancelled." }));
  const r = await sendConfirmation(id, null);
  await audit(admin.id, "event_registration_resend", "event_registration", id, r);
  refresh(reg.post_id);
  redirect(back(reg.post_id, r === "sent" ? { notice: "resent" } : { error: "The confirmation email couldn't be sent (it stays queued)." }));
}

export async function resendPendingAction(fd: FormData) {
  const admin = await requireAdmin();
  const postId = parseUuid(fd.get("post_id"));
  if (!postId) redirect("/admin/community");
  const ids = await adminPendingEmailIds(postId, RESEND_BATCH);
  let sent = 0;
  for (const id of ids) if ((await sendConfirmation(id, null)) === "sent") sent++;
  await audit(admin.id, "event_registration_resend_pending", "community_post", postId, `${sent} sent of ${ids.length}`);
  refresh(postId);
  redirect(back(postId, { notice: "pending", sent: String(sent), tried: String(ids.length) }));
}

export async function deleteRegistrationAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseUuid(fd.get("id"));
  const reg = id ? await adminRegistrationPost(id) : null;
  if (!id || !reg) redirect("/admin/community");
  const ok = await deleteRegistration(id, reg.post_id);
  if (ok) await audit(admin.id, "event_registration_delete", "event_registration", id);
  refresh(reg.post_id);
  redirect(back(reg.post_id, ok ? { notice: "deleted" } : { error: "Couldn't delete that registration." }));
}
