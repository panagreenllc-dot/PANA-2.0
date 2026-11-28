import { test } from "node:test";
import assert from "node:assert/strict";
import { decideInquiry, LIMITS, scoreInquiry, type InquiryStats } from "./inquiry-guard";
import { CAN_OFFER, type InquiryInput } from "./partners";

const ALL = CAN_OFFER.map((o) => o.value as string);
const none: InquiryStats = { same_email_24h: 0, same_email_30d: 0, spam_for_email: 0, burst_10m: 0 };
const base = (o: Partial<InquiryInput> = {}): InquiryInput => ({ org_name: "St. Lucie County Library", contact_name: "Jo Doe", contact_email: "jo@lib.example.org", kind: "library", can_offer: ["library_time", "meeting_space"], message: "We can host Saturday blocks for builders.", ...o });

test("guard: genuine inquiries pass", () => {
  assert.equal(decideInquiry(base(), none).kind, "ok");
  assert.equal(decideInquiry(base({ org_name: "Indian River State College", kind: "college", can_offer: ["lab_access", "mentorship", "software_credits", "meeting_space"], message: null }), none).kind, "ok");
  assert.equal(decideInquiry(base({ message: "See https://irsc.edu/labs for details." }), none).kind, "ok", "one link is fine");
  assert.equal(decideInquiry(base(), { ...none, same_email_30d: 1 }).kind, "ok", "one earlier message from the same person is not spam by itself");
  assert.equal(decideInquiry(base({ org_name: "Smith-Jones Law", contact_email: "pat@smithjones.example.com" }), none).kind, "ok");
  assert.equal(decideInquiry(base({ org_name: "Smith, Jones and Brown LLP" }), none).kind, "ok", "real firm names with a suffix are not matched");
});

test("guard: the observed junk is spam", () => {
  const junk1 = base({ org_name: "Hansen, Huels and Miller", kind: "business", can_offer: ALL, message: "My macaroni penguin loves to play with it", contact_email: "leilasz6@gmail.com" });
  const junk2 = base({ org_name: "Kunde - Lehmer", kind: "business", can_offer: ALL, message: "Minus eum quas aut", contact_email: "g.kergadallan@gmail.com" });
  const junk3 = base({ org_name: "Kunde - Lehmer", kind: "business", can_offer: ALL, message: null, contact_email: "dyanburchr80ak@columeds.us" });
  for (const j of [junk1, junk2, junk3]) assert.equal(decideInquiry(j, none).kind, "spam", JSON.stringify(scoreInquiry(j, none)));
  const r = scoreInquiry(junk1, none);
  assert.ok(r.reasons.includes("fake-company-list") && r.reasons.includes("all-offers-ticked") && r.reasons.includes("junk-phrase"));
  assert.ok(!JSON.stringify(r).includes("macaroni"), "reasons are codes, never the submitted text");
});

test("guard: a repeat of an address already seen as spam is spam; ticking everything alone is not", () => {
  assert.equal(decideInquiry(base(), { ...none, spam_for_email: 1 }).kind, "spam");
  assert.equal(decideInquiry(base({ can_offer: ALL }), none).kind, "ok", "all boxes alone (score 3) stays below the threshold");
  assert.equal(decideInquiry(base({ can_offer: ALL }), { ...none, same_email_30d: 1 }).kind, "spam", "all boxes + repeat email");
});

test("guard: durable per-email and burst caps", () => {
  assert.deepEqual(decideInquiry(base(), { ...none, same_email_24h: LIMITS.perEmailPerDay }), { kind: "limited", reason: "email_day" });
  assert.equal(decideInquiry(base(), { ...none, same_email_24h: LIMITS.perEmailPerDay - 1 }).kind, "ok");
  assert.deepEqual(decideInquiry(base(), { ...none, burst_10m: LIMITS.burstPer10Min }), { kind: "limited", reason: "burst" });
});
