"use server";

import { headers } from "next/headers";
import { checkBotId } from "botid/server";
import { isLikelyBot, parseInquiry, type InquiryFormState } from "@/lib/partners";
import { submitInquiryGuarded } from "@/lib/partners-repo";
import { clientIp, hit } from "@/lib/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";

const LATER = `Thanks! We've received several messages already. Please try again later or email us at ${CONTACT_EMAIL}.`;

/**
 * Public "Become a partner" form. No account needed. Spam control, in order:
 * honeypot + fill-time check, Vercel BotID (Basic), in-memory per-IP limit, then (in submitInquiryGuarded) durable
 * per-email and burst caps from existing rows, and a content spam score that stores obvious junk as 'spam' with no email.
 */
export async function inquiryAction(_prev: InquiryFormState, fd: FormData): Promise<InquiryFormState> {
  // Naive bots get the same "thanks" as people, so they learn nothing; nothing is stored or emailed.
  if (isLikelyBot(fd)) return { ok: true };
  let isBot = false;
  try {
    isBot = (await checkBotId()).isBot;
  } catch (e) {
    // If the check itself fails we fall back on the other layers rather than turning real partners away.
    console.error("checkBotId failed", e);
  }
  if (isBot) {
    console.info("[inquiry] outcome=botid-blocked");
    const text = (k: string) => String(fd.get(k) ?? "");
    return {
      error: `We couldn't verify your browser. Please try again, or email us at ${CONTACT_EMAIL}.`,
      values: { org_name: text("org_name"), contact_name: text("contact_name"), contact_email: text("contact_email"), kind: text("kind"), message: text("message"), can_offer: fd.getAll("can_offer").map(String) },
    };
  }
  const ip = clientIp(await headers());
  if (!hit("inquiry", ip, 3, 60 * 60_000) || !hit("inquiry-day", ip, 6, 24 * 60 * 60_000)) {
    return { error: LATER };
  }
  const { data, state } = parseInquiry(fd);
  if (!data) return state!;
  try {
    const r = await submitInquiryGuarded(data);
    if (r.outcome === "limited") return { error: LATER, values: { ...data } };
  } catch (e) {
    console.error("inquiryAction failed", e);
    return { error: "Something went wrong. Please try again.", values: { ...data } };
  }
  // Auto-filtered junk gets the same "thanks" as everyone: bots learn nothing.
  return { ok: true };
}
