// Spam guard for the public "Become a partner" form. Pure functions (no database, no email), unit-tested.
// Obvious junk is stored with status 'spam' and sends NO email (neither to PANA nor to the typed address);
// real inquiries behave as before. Reasons are short codes (never the submitted text), safe to log.
import { CAN_OFFER, type InquiryInput } from "@/lib/partners";

export const SPAM_THRESHOLD = 4;
/** Max inquiries from one email address in 24 hours, and max inquiries from anyone in 10 minutes. */
export const LIMITS = { perEmailPerDay: 3, burstPer10Min: 8 } as const;

export type InquiryStats = { same_email_24h: number; same_email_30d: number; spam_for_email: number; burst_10m: number };
export type GuardResult =
  | { kind: "limited"; reason: "email_day" | "burst" }
  | { kind: "spam"; score: number; reasons: string[] }
  | { kind: "ok"; score: number; reasons: string[] };

// Fake-company shapes from name generators: "Hansen, Huels and Miller" and "Kunde - Lehmer".
const SURNAME = "\\p{Lu}[\\p{L}'\u2019]+";
const FAKE_LIST = new RegExp(`^${SURNAME}(?:, ${SURNAME})+,? and ${SURNAME}$`, "u");
const FAKE_DASH = new RegExp(`^${SURNAME} ?[-\u2013] ?${SURNAME}$`, "u");
const JUNK_PHRASES = /lorem ipsum|macaroni penguin|loves? to play with|test ?message|\basdf|\bqwer|\bfoo ?bar\b|dolor sit amet/i;

export function scoreInquiry(d: InquiryInput, stats: InquiryStats): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const add = (n: number, why: string) => { score += n; reasons.push(why); };

  const org = d.org_name.trim();
  if (FAKE_LIST.test(org)) add(3, "fake-company-list");
  else if (FAKE_DASH.test(org)) add(2, "fake-company-dash");

  if (d.can_offer.length >= CAN_OFFER.length) add(3, "all-offers-ticked");
  else if (d.can_offer.length >= CAN_OFFER.length - 2) add(1, "most-offers-ticked");

  const msg = d.message ?? "";
  if (JUNK_PHRASES.test(msg) || JUNK_PHRASES.test(org)) add(3, "junk-phrase");
  if (/\S{26,}/.test(msg.replace(/https?:\/\/\S+/g, ""))) add(2, "gibberish-word");
  if (/https?:\/\//.test(msg)) add(1, "link-in-message");

  const local = d.contact_email.split("@")[0] ?? "";
  if (/^[a-z]+\d{2,}[a-z]+/.test(local) || /\d{5,}/.test(local)) add(1, "random-looking-email");

  if (stats.spam_for_email > 0) add(4, "email-seen-as-spam");
  else if (stats.same_email_30d > 0) add(2, "repeat-email");

  return { score, reasons };
}

export function decideInquiry(d: InquiryInput, stats: InquiryStats): GuardResult {
  if (stats.same_email_24h >= LIMITS.perEmailPerDay) return { kind: "limited", reason: "email_day" };
  if (stats.burst_10m >= LIMITS.burstPer10Min) return { kind: "limited", reason: "burst" };
  const { score, reasons } = scoreInquiry(d, stats);
  return score >= SPAM_THRESHOLD ? { kind: "spam", score, reasons } : { kind: "ok", score, reasons };
}
