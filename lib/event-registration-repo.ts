// Tech Con built-in registration: data access (Neon) + the confirmation email it triggers.
import { randomUUID } from "node:crypto";
import { raw, type Row } from "@/lib/db";
import { buildIcs } from "@/lib/community";
import { formatEventRange } from "@/lib/datetime";
import { sendEmail, techconConfirmationEmail, techconCancelledEmail, SITE_URL } from "@/lib/email";
import {
  REG_DURABLE_LIMITS, TECHCON_SLUG, hashCancelToken, newCancelToken, type RegistrationInput,
} from "@/lib/event-registration";
import * as S from "@/lib/event-registration-sql";

const q = (text: string, params: unknown[] = []) => raw().query(text, params) as Promise<Row[]>;

export type RegEvent = {
  id: string; slug: string; title: string; body: string; starts_at: Date | string | null; ends_at: Date | string | null;
  location_name: string | null; address: string | null; is_online: boolean; price_text: string | null;
};
export type RegSettings = { post_id: string; is_open: boolean; capacity: number | null; updated_at: Date | string };
export type Minor = { first_name: string; age_range: string };

export const techconEvent = async () => ((await q(S.REG_EVENT_SQL, [TECHCON_SLUG]))[0] as RegEvent | undefined) ?? null;

export async function registrationSettings(postId: string): Promise<RegSettings | null> {
  if (!postId) return null;
  return ((await q(S.REG_SETTINGS_SQL, [postId]))[0] as RegSettings | undefined) ?? null;
}

/** True when the built-in Tech Con registration is switched on. Any error (e.g. migration not applied) = closed. */
export async function techconRegistrationOpen(): Promise<boolean> {
  try {
    const ev = await techconEvent();
    if (!ev) return false;
    return (await registrationSettings(ev.id))?.is_open === true;
  } catch {
    return false;
  }
}

export async function registrationCounts(postId: string): Promise<{ adults: number; minors: number }> {
  const [r] = await q(S.REG_COUNTS_SQL, [postId]);
  return { adults: Number(r?.adults ?? 0), minors: Number(r?.minors ?? 0) };
}

export type RegisterOutcome =
  | { outcome: "created"; id: string; cancelToken: string }
  | { outcome: "duplicate" | "closed" | "full" | "limited" };

export async function createRegistration(postId: string, userId: string | null, d: RegistrationInput): Promise<RegisterOutcome> {
  const [stats] = await q(S.REG_STATS_SQL, [d.email_normalized]);
  if (Number(stats?.same_email_24h ?? 0) >= REG_DURABLE_LIMITS.perEmailPerDay || Number(stats?.burst_10m ?? 0) >= REG_DURABLE_LIMITS.burstPer10Min) {
    console.info("[techcon-reg] outcome=limited");
    return { outcome: "limited" };
  }
  if (userId) {
    const [m] = await q(S.REG_MEMBER_STATUS_SQL, [userId]);
    if (m && m.status !== "active") return { outcome: "closed" };
  }
  const id = randomUUID();
  const cancelToken = newCancelToken();
  const [r] = await q(S.REG_INSERT_SQL, [
    postId, userId, d.full_name, d.email, d.email_normalized, d.role, d.project, d.organization, d.how_heard, d.marketing_opt_in,
    hashCancelToken(cancelToken), d.minors.map((m) => m.first_name), d.minors.map((m) => m.age_range), d.minors.length > 0, id,
  ]);
  const outcome = String(r?.outcome ?? "closed") as "created" | "duplicate" | "closed" | "full";
  console.info(`[techcon-reg] outcome=${outcome}`);
  return outcome === "created" ? { outcome, id, cancelToken } : { outcome };
}

function venueText(ev: RegEvent): string {
  if (ev.is_online && !ev.location_name) return "Online";
  const v = [ev.location_name, ev.address].filter(Boolean).join(", ");
  return !v || /^\s*(tbd|tba|to be announced)\s*\.?\s*$/i.test(ev.location_name ?? "") ? "To be announced (we'll email you when it's confirmed)" : v;
}

/**
 * Sends (or re-sends) the confirmation with the .ics attached and records the delivery status. Never throws.
 * cancelToken null = admin re-send: only the hash is stored, so a fresh cancel token is issued (the old link stops working).
 */
export async function sendConfirmation(registrationId: string, cancelToken: string | null): Promise<"sent" | "failed" | "skipped"> {
  try {
    const [t] = await q(S.REG_EMAIL_TARGET_SQL, [registrationId]);
    const ev = await techconEvent();
    if (!cancelToken) {
      cancelToken = newCancelToken();
      await q(`UPDATE event_registrations SET cancel_token_hash = $2, updated_at = now() WHERE id = $1::uuid`, [registrationId, hashCancelToken(cancelToken)]);
    }
    if (!t || !ev || t.status !== "registered") return "skipped";
    const when = ev.starts_at ? formatEventRange(ev.starts_at as string, ev.ends_at as string | null) : { day: "", time: "" };
    const url = `${SITE_URL}/techcon`;
    const ics = buildIcs({
      uid: ev.id, title: ev.title, starts_at: new Date(ev.starts_at as string), ends_at: ev.ends_at ? new Date(ev.ends_at as string) : null,
      location: ev.is_online && !ev.location_name ? "Online" : [ev.location_name, ev.address].filter(Boolean).join(", ") || null,
      description: ev.body, url,
    });
    const cancelUrl = `${SITE_URL}/techcon/register/cancel/${cancelToken}`;
    const res = await sendEmail(techconConfirmationEmail({
      to: String(t.email), name: String(t.full_name), eventTitle: ev.title, whenText: `${when.day}, ${when.time}`.replace(/^, |, $/g, ""),
      venueText: venueText(ev), priceText: ev.price_text || "Free", minors: Number(t.minors ?? 0), cancelUrl,
      calendarUrl: `${SITE_URL}/events/${ev.slug}/calendar`, ics,
    }));
    const status = res.ok ? "sent" : "skipped" in res && res.skipped ? "queued" : "failed";
    await q(S.REG_EMAIL_RESULT_SQL, [registrationId, status, res.ok ? null : res.error.slice(0, 200)]);
    return status === "sent" ? "sent" : status === "queued" ? "skipped" : "failed";
  } catch (e) {
    console.error("techcon confirmation failed", e);
    await q(S.REG_EMAIL_RESULT_SQL, [registrationId, "failed", "send error"]).catch(() => {});
    return "failed";
  }
}

export type CancelLookup = { id: string; full_name: string; status: string; title: string };
export async function registrationByToken(token: string): Promise<CancelLookup | null> {
  return ((await q(S.REG_BY_TOKEN_SQL, [hashCancelToken(token)]))[0] as CancelLookup | undefined) ?? null;
}

/** Cancels by token; sends a short cancellation note to the registrant. Returns false if already cancelled/unknown. */
export async function cancelByToken(token: string): Promise<boolean> {
  const hash = hashCancelToken(token);
  const [before] = await q(S.REG_BY_TOKEN_SQL, [hash]);
  const done = await q(S.REG_CANCEL_SQL, [hash]);
  if (!done.length) return false;
  const [t] = await q(S.REG_EMAIL_TARGET_SQL, [String(done[0].id)]);
  if (t && before) await sendEmail(techconCancelledEmail({ to: String(t.email), name: String(t.full_name), eventTitle: String(before.title) }));
  return true;
}

// ---------- Admin ----------

export type AdminRegistration = {
  id: string; full_name: string; role: string; organization: string | null; project: string | null; how_heard: string | null;
  status: string; marketing_opt_in: boolean; email_status: string; email_attempts: number; email_sent_at: Date | string | null;
  created_at: Date | string; cancelled_at: Date | string | null; member: boolean; minors: Minor[];
};
const withMinors = <T extends { minors: unknown }>(r: T) => ({ ...r, minors: (typeof r.minors === "string" ? JSON.parse(r.minors) : r.minors ?? []) as Minor[] });

export const adminRegistrations = async (postId: string) => (await q(S.ADMIN_REG_LIST_SQL, [postId])).map((r) => withMinors(r as AdminRegistration));
export const adminExportRows = async (postId: string, emails: boolean) =>
  (await q(emails ? S.ADMIN_REG_EXPORT_EMAILS_SQL : S.ADMIN_REG_EXPORT_SQL, [postId])).map((r) => withMinors(r as AdminRegistration & { email?: string }));

export type AdminRegSummary = { active: number; cancelled: number; builder: number; investor: number; student: number; community: number; marketing: number; email_pending: number; minors: number };
export async function adminRegSummary(postId: string): Promise<AdminRegSummary> {
  const [r] = await q(S.ADMIN_REG_SUMMARY_SQL, [postId]);
  const n = (k: keyof AdminRegSummary) => Number(r?.[k] ?? 0);
  return { active: n("active"), cancelled: n("cancelled"), builder: n("builder"), investor: n("investor"), student: n("student"), community: n("community"), marketing: n("marketing"), email_pending: n("email_pending"), minors: n("minors") };
}

export const adminPendingEmailIds = async (postId: string, limit: number) => (await q(S.ADMIN_REG_PENDING_EMAILS_SQL, [postId, limit])).map((r) => String(r.id));
export const adminRegistrationPost = async (id: string) => ((await q(`SELECT post_id::text AS post_id, status FROM event_registrations WHERE id = $1::uuid`, [id]))[0] as { post_id: string; status: string } | undefined) ?? null;
export const saveRegistrationSettings = async (postId: string, isOpen: boolean, capacity: number | null, adminId: string) =>
  (await q(S.ADMIN_REG_SETTINGS_SQL, [postId, isOpen, capacity, adminId])).length > 0;
export const deleteRegistration = async (id: string, postId: string) => (await q(S.ADMIN_REG_DELETE_SQL, [id, postId])).length > 0;
