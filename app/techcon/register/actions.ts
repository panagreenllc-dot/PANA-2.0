"use server";

import { headers } from "next/headers";
import { checkBotId } from "botid/server";
import { getViewer } from "@/lib/members";
import { clientIp, hit } from "@/lib/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";
import {
  REGISTER_PATH, isLikelyRegBot, parseRegistration, readValues, REG_IP_LIMITS, type RegistrationFormState,
} from "@/lib/event-registration";
import { createRegistration, registrationSettings, sendConfirmation, techconEvent } from "@/lib/event-registration-repo";

const GENERIC = "Thanks for registering! If this email address isn't already registered, a confirmation email with a calendar invite is on its way. If you already registered, please check your inbox (including spam) for that email.";
const LATER = `We couldn't take your registration right now. Please try again later, or email us at ${CONTACT_EMAIL}.`;

/**
 * Public Tech Con registration. No account needed. Spam control, in order: honeypot + fill-time check, Vercel BotID
 * (Basic), in-memory per-IP limit, then durable per-email and burst caps counted from stored rows.
 */
export async function registerAction(_prev: RegistrationFormState, fd: FormData): Promise<RegistrationFormState> {
  // Naive bots get the same "thanks" as people; nothing is stored or emailed.
  if (isLikelyRegBot(fd)) return { ok: true, message: GENERIC };
  let isBot = false;
  try {
    isBot = (await checkBotId()).isBot;
  } catch (e) {
    console.error("checkBotId failed", e);
  }
  if (isBot) return { error: `We couldn't verify your browser. Please try again, or email us at ${CONTACT_EMAIL}.`, values: readValues(fd) };

  const ip = clientIp(await headers());
  if (!hit("techcon-reg", ip, REG_IP_LIMITS.perHour, 60 * 60_000) || !hit("techcon-reg-day", ip, REG_IP_LIMITS.perDay, 24 * 60 * 60_000)) {
    return { error: LATER, values: readValues(fd) };
  }

  const { data, state } = parseRegistration(fd);
  if (!data) return state!;

  try {
    const ev = await techconEvent();
    const settings = ev ? await registrationSettings(ev.id) : null;
    if (!ev || !settings?.is_open) return { error: "Registration for Tech Con isn't open right now.", values: readValues(fd) };

    const viewer = await getViewer().catch(() => null);
    if ((viewer?.status as string | undefined) === "banned") return { error: "This account can't register right now.", values: readValues(fd) };
    const userId = viewer?.userId && (viewer.status as string) !== "banned" ? viewer.userId : null;

    const r = await createRegistration(ev.id, userId, data);
    if (r.outcome === "limited") return { error: LATER, values: readValues(fd) };
    if (r.outcome === "closed") return { error: "Registration for Tech Con isn't open right now.", values: readValues(fd) };
    if (r.outcome === "full") return { error: "Tech Con registration is full right now.", values: readValues(fd) };
    // Duplicates get exactly the same response as new registrations, so the form never reveals who is registered.
    if (r.outcome === "created") await sendConfirmation(r.id, r.cancelToken);
    return { ok: true, message: GENERIC };
  } catch (e) {
    console.error("registerAction failed", e);
    return { error: "Something went wrong. Please try again.", values: readValues(fd) };
  }
}

export { REGISTER_PATH };
