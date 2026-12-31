"use server";

import { redirect } from "next/navigation";
import { CANCEL_TOKEN_RE } from "@/lib/event-registration";
import { cancelByToken } from "@/lib/event-registration-repo";

/** Cancels only on an explicit POST from the button, so email link scanners can't cancel a registration. */
export async function cancelRegistrationAction(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  if (!CANCEL_TOKEN_RE.test(token)) redirect("/techcon");
  const ok = await cancelByToken(token).catch(() => false);
  redirect(`/techcon/register/cancel/${token}?done=${ok ? "1" : "0"}`);
}
