// Run: npm test. Tech Con registration validation, bot checks, capacity parsing and CSV escaping.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  csvCell, hashCancelToken, isLikelyRegBot, newCancelToken, normalizeEmail, parseCapacity, parseRegistration, registrationsCsv,
  CANCEL_TOKEN_RE, MAX_MINORS,
} from "./event-registration";
import { HONEYPOT } from "./partners";
import { techconConfirmationEmail, sendEmail } from "./email";

type V = string | string[];
const fd = (o: Record<string, V>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x); return f; };
const base: Record<string, V> = { full_name: "Ana Rivera", email: "  Ana@Example.COM ", role: "builder", adult_18: "on", consent: "on" };

test("valid guest registration: normalized email, optional fields null, marketing off by default", () => {
  const { data } = parseRegistration(fd(base));
  assert.ok(data);
  assert.equal(data!.email_normalized, "ana@example.com");
  assert.equal(data!.email, "Ana@Example.COM");
  assert.deepEqual([data!.project, data!.organization, data!.how_heard, data!.marketing_opt_in, data!.minors], [null, null, null, false, []]);
  assert.equal(normalizeEmail(" X@Y.Z "), "x@y.z");
});

test("required fields: name, email, role, 18+ confirmation and consent", () => {
  for (const k of ["full_name", "email", "role", "adult_18", "consent"]) {
    const o = { ...base }; delete o[k];
    const r = parseRegistration(fd(o));
    assert.ok(r.state?.fieldErrors?.[k], k + " is required");
  }
  assert.ok(parseRegistration(fd({ ...base, email: "not-an-email" })).state?.fieldErrors?.email);
  assert.ok(parseRegistration(fd({ ...base, role: "sponsor" })).state?.fieldErrors?.role);
  assert.ok(parseRegistration(fd({ ...base, how_heard: "billboard" })).state?.fieldErrors?.how_heard);
  assert.ok(parseRegistration(fd({ ...base, project: "x".repeat(501) })).state?.fieldErrors?.project);
  const ok = parseRegistration(fd({ ...base, role: "student", how_heard: "promo_video", organization: "IRSC", project: "A study app", marketing_opt_in: "on" }));
  assert.deepEqual([ok.data?.role, ok.data?.how_heard, ok.data?.organization, ok.data?.marketing_opt_in], ["student", "promo_video", "IRSC", true]);
});

test("minors: first name + age range only, guardian confirmation required", () => {
  const m = { ...base, minor_first_name: ["Lia", "Sam"], minor_age_range: ["under_13", "16_17"] };
  assert.ok(parseRegistration(fd(m)).state?.fieldErrors?.guardian_confirm, "guardian confirmation required when minors are added");
  const ok = parseRegistration(fd({ ...m, guardian_confirm: "on" }));
  assert.deepEqual(ok.data?.minors, [{ first_name: "Lia", age_range: "under_13" }, { first_name: "Sam", age_range: "16_17" }]);
  assert.ok(parseRegistration(fd({ ...base, minor_first_name: "Lia", minor_age_range: "18_20", guardian_confirm: "on" })).state?.fieldErrors?.minor_age_0);
  assert.ok(parseRegistration(fd({ ...base, minor_first_name: "Lia", minor_age_range: "", guardian_confirm: "on" })).state?.fieldErrors?.minor_age_0);
  assert.ok(parseRegistration(fd({ ...base, minor_first_name: "", minor_age_range: "13_15", guardian_confirm: "on" })).state?.fieldErrors?.minor_0);
  assert.ok(parseRegistration(fd({ ...base, minor_first_name: "lia@example.com", minor_age_range: "13_15", guardian_confirm: "on" })).state?.fieldErrors?.minor_0, "no emails in a minor's name");
  const many = Array.from({ length: MAX_MINORS + 1 }, () => "Kid");
  assert.ok(parseRegistration(fd({ ...base, minor_first_name: many, minor_age_range: many.map(() => "13_15"), guardian_confirm: "on" })).state?.fieldErrors?.minors);
  // Blank rows added by the form are ignored and don't require the guardian box.
  const blank = parseRegistration(fd({ ...base, minor_first_name: "", minor_age_range: "" }));
  assert.deepEqual(blank.data?.minors, []);
});

test("honeypot and fill-time checks", () => {
  const now = Date.now();
  assert.equal(isLikelyRegBot(fd({ form_started: String(now - 10_000) }), now), false);
  assert.equal(isLikelyRegBot(fd({ form_started: String(now - 10_000), [HONEYPOT]: "x" }), now), true);
  assert.equal(isLikelyRegBot(fd({ form_started: String(now - 500) }), now), true);
  assert.equal(isLikelyRegBot(fd({}), now), true);
});

test("capacity parsing: blank = no cap", () => {
  assert.deepEqual(parseCapacity(""), { ok: true, capacity: null });
  assert.deepEqual(parseCapacity(" 250 "), { ok: true, capacity: 250 });
  for (const bad of ["0", "-1", "abc", "1.5", "100001"]) assert.equal(parseCapacity(bad).ok, false, bad);
});

test("cancel tokens are random, URL-safe, and stored only as a SHA-256 hash", () => {
  const a = newCancelToken(), b = newCancelToken();
  assert.notEqual(a, b);
  assert.ok(CANCEL_TOKEN_RE.test(a));
  const h = hashCancelToken(a);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, a);
  assert.equal(hashCancelToken(a), h);
});

test("CSV escaping: quotes, commas, newlines and spreadsheet formulas", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('a "b", c'), '"a ""b"", c"');
  assert.equal(csvCell("=HYPERLINK(\"http://x\")"), '"\'=HYPERLINK(""http://x"")"');
  for (const bad of ["+1", "-2", "@cmd", "\tx", "\rx"]) assert.ok(csvCell(bad).replace(/^"/, "").startsWith("'"), bad);
  assert.equal(csvCell(null), "");
  const rows = [{ created_at: "2026-12-31T12:00:00Z", full_name: "=cmd|' /C calc'!A0", role: "builder", organization: "A, B", project: null,
    how_heard: "social", status: "registered", minors: [{ first_name: "Lia", age_range: "under_13" }], email: "ana@example.com", marketing_opt_in: false, email_status: "sent", member: false }];
  const noEmail = registrationsCsv(rows, { emails: false });
  assert.ok(!noEmail.includes("ana@example.com"), "default export has no emails");
  assert.ok(!/Email/.test(noEmail.split("\r\n")[0]));
  assert.ok(noEmail.includes("\"'=cmd|' /C calc'!A0\""));
  assert.ok(noEmail.includes("Lia (Under 13)"));
  const withEmail = registrationsCsv(rows, { emails: true });
  assert.ok(withEmail.includes("ana@example.com"));
  assert.ok(withEmail.split("\r\n")[0].includes("Email"));
});

test("confirmation email attaches the .ics calendar file", async () => {
  const msg = techconConfirmationEmail({ to: ["ana@example.com"], name: "Ana", eventTitle: "Treasure Coast Tech Con 2027", whenText: "Sunday, May 30, 2027, 10:30 AM – 5:00 PM ET",
    venueText: "TBD", priceText: "Free", minors: 1, cancelUrl: "https://panagreen.org/techcon/register/cancel/abc", calendarUrl: "https://panagreen.org/events/treasure-coast-tech-con-2027/calendar",
    ics: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n" } as never);
  assert.ok(msg.text.includes("/techcon/register/cancel/abc"));
  assert.ok(!msg.text.includes("/me"), "guest footer doesn't point to the member page");
  let body: { attachments?: { filename: string; content: string }[] } = {};
  await sendEmail(msg, { apiKey: "re_test", allowReserved: true, fetchImpl: (async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return new Response(JSON.stringify({ id: "x" }), { status: 200 }); }) as unknown as typeof fetch });
  assert.equal(body.attachments?.[0]?.filename, "treasure-coast-tech-con-2027.ics");
  assert.ok(Buffer.from(body.attachments![0].content, "base64").toString("utf8").startsWith("BEGIN:VCALENDAR"));
});
