// Run: npm test. Migration 015 + the shipped Tech Con registration SQL on PGlite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID, createHash, randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { loadMigrations, runMigrations } from "./migrate.mjs";
import * as R from "../lib/event-registration-sql.ts";

async function db({ upTo } = {}) {
  const pg = new PGlite();
  const d = { query: async (t, p) => (await pg.query(t, p)).rows, exec: async (t) => { await pg.exec(t); } };
  await d.exec(readFileSync(new URL("./schema-baseline.sql", import.meta.url), "utf8"));
  const all = loadMigrations();
  await runMigrations(d, upTo ? all.filter((m) => m.version <= upTo) : all, { log: () => {} });
  return { pg, d };
}
const hash = () => createHash("sha256").update(randomBytes(24)).digest("hex");
const tcId = async (d) => (await d.query("SELECT id::text AS id FROM community_posts WHERE slug = 'treasure-coast-tech-con-2027'"))[0].id;

async function register(d, post, o = {}) {
  const tokenHash = o.tokenHash ?? hash();
  const id = randomUUID();
  const minors = o.minors ?? [];
  const [r] = await d.query(R.REG_INSERT_SQL, [
    post, o.user ?? null, o.name ?? "Ana Rivera", o.email ?? "ana@example.com", (o.email ?? "ana@example.com").trim().toLowerCase(),
    o.role ?? "builder", o.project ?? null, o.org ?? null, o.heard ?? null, o.marketing ?? false, tokenHash,
    minors.map((m) => m[0]), minors.map((m) => m[1]), minors.length > 0, id,
  ]);
  return { ...r, id, tokenHash };
}

test("015 adds only the three registration tables, leaves domino_* and other tables unchanged, sets Free and opens registration", async () => {
  const { pg, d } = await db({ upTo: "014" });
  const cols = async () => JSON.stringify(await d.query(
    "SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2"));
  const before = await cols();
  const dominoBefore = JSON.stringify(await d.query("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'domino%' ORDER BY 1"));
  await d.exec(readFileSync(new URL("./migrations/015_techcon_registration.sql", import.meta.url), "utf8"));
  const added = (await d.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'event_registration%' ORDER BY 1")).map((r) => r.table_name);
  assert.deepEqual(added, ["event_registration_minors", "event_registration_settings", "event_registrations"]);
  const after = JSON.parse(await cols()).filter((c) => !c.table_name.startsWith("event_registration"));
  assert.equal(JSON.stringify(after), before, "existing tables unchanged");
  assert.equal(JSON.stringify(await d.query("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'domino%' ORDER BY 1")), dominoBefore);
  const [tc] = await d.query("SELECT price_text, location_name FROM community_posts WHERE slug = 'treasure-coast-tech-con-2027'");
  assert.deepEqual([tc.price_text, tc.location_name], ["Free", "TBD"]);
  const [s] = await d.query("SELECT is_open, capacity FROM event_registration_settings");
  assert.deepEqual([s.is_open, s.capacity], [true, null]);
  const minorCols = (await d.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'event_registration_minors'")).map((r) => r.column_name).sort();
  assert.deepEqual(minorCols, ["age_range", "created_at", "first_name", "id", "registration_id"], "minors: first name + age range only");
  await pg.close();
});

test("015 data changes are guarded: admin-edited price is kept, and re-running never re-opens registration", async () => {
  const { pg, d } = await db({ upTo: "014" });
  await d.query("UPDATE community_posts SET price_text = '$10' WHERE slug = 'treasure-coast-tech-con-2027'");
  const sql = readFileSync(new URL("./migrations/015_techcon_registration.sql", import.meta.url), "utf8");
  await d.exec(sql);
  assert.equal((await d.query("SELECT price_text FROM community_posts WHERE slug = 'treasure-coast-tech-con-2027'"))[0].price_text, "$10");
  await d.query("UPDATE event_registration_settings SET is_open = false");
  await d.exec(sql);
  assert.equal((await d.query("SELECT is_open FROM event_registration_settings"))[0].is_open, false);
  await pg.close();
});

test("registration: create with minors, duplicates by normalized email or member, generic outcome", async () => {
  const { pg, d } = await db();
  const post = await tcId(d);
  await d.query("INSERT INTO members (user_id, email, display_name, status) VALUES ('mem1', 'm@example.com', 'Mem', 'active')");
  const a = await register(d, post, { minors: [["Lia", "under_13"], ["Sam", "16_17"]] });
  assert.equal(a.outcome, "created");
  assert.equal(a.minors_saved, 2);
  assert.equal((await register(d, post, { email: "  ANA@example.com " })).outcome, "duplicate");
  const m = await register(d, post, { email: "mem@example.com", user: "mem1", name: "Mem Ber" });
  assert.equal(m.outcome, "created");
  assert.equal((await register(d, post, { email: "other@example.com", user: "mem1" })).outcome, "duplicate", "same member, different email");
  assert.deepEqual(await d.query(R.REG_COUNTS_SQL, [post]), [{ adults: 2, minors: 2 }]);
  const list = await d.query(R.ADMIN_REG_LIST_SQL, [post]);
  assert.ok(!("email" in list[0]), "admin list has no email column");
  assert.equal(list.find((r) => r.full_name === "Ana Rivera").minors.length, 2);
  assert.ok(!JSON.stringify(await d.query(R.ADMIN_REG_EXPORT_SQL, [post])).includes("@example.com"), "default export has no emails");
  assert.ok(JSON.stringify(await d.query(R.ADMIN_REG_EXPORT_EMAILS_SQL, [post])).includes("ana@example.com"));
  const sum = (await d.query(R.ADMIN_REG_SUMMARY_SQL, [post]))[0];
  assert.deepEqual([sum.active, sum.builder, sum.minors, sum.email_pending], [2, 2, 2, 2]);
  await pg.close();
});

test("minor constraints: age range limited, and deleting the account or registration removes minors", async () => {
  const { pg, d } = await db();
  const post = await tcId(d);
  await assert.rejects(register(d, post, { minors: [["Kid", "adult"]] }));
  await d.query("INSERT INTO members (user_id, email, display_name, status) VALUES ('mem2', 'x@example.com', 'X', 'active')");
  await register(d, post, { email: "x@example.com", user: "mem2", minors: [["Kid", "13_15"]] });
  await d.query("DELETE FROM members WHERE user_id = 'mem2'");
  assert.equal((await d.query("SELECT count(*)::int AS n FROM event_registration_minors"))[0].n, 0);
  assert.equal((await d.query("SELECT count(*)::int AS n FROM event_registrations"))[0].n, 0);
  await pg.close();
});

test("cancel by token hash frees the email for a new registration; unknown token does nothing", async () => {
  const { pg, d } = await db();
  const post = await tcId(d);
  const a = await register(d, post);
  const look = await d.query(R.REG_BY_TOKEN_SQL, [a.tokenHash]);
  assert.equal(look[0].status, "registered");
  assert.ok(!("email" in look[0]));
  assert.equal((await d.query(R.REG_CANCEL_SQL, [hash()])).length, 0);
  assert.equal((await d.query(R.REG_CANCEL_SQL, [a.tokenHash])).length, 1);
  assert.equal((await d.query(R.REG_CANCEL_SQL, [a.tokenHash])).length, 0, "second cancel is a no-op");
  assert.equal((await d.query(R.REG_BY_TOKEN_SQL, [a.tokenHash]))[0].status, "cancelled");
  assert.equal((await register(d, post)).outcome, "created", "can register again after cancelling");
  await pg.close();
});

test("closed registration and optional capacity (adults + minors)", async () => {
  const { pg, d } = await db();
  const post = await tcId(d);
  await d.query(R.ADMIN_REG_SETTINGS_SQL, [post, false, null, "admin"]);
  assert.equal((await register(d, post)).outcome, "closed");
  await d.query(R.ADMIN_REG_SETTINGS_SQL, [post, true, 3, "admin"]);
  assert.equal((await register(d, post, { email: "a@example.com", minors: [["K", "13_15"]] })).outcome, "created");
  assert.equal((await register(d, post, { email: "b@example.com", minors: [["K", "13_15"]] })).outcome, "full", "2 + 2 > 3");
  assert.equal((await register(d, post, { email: "c@example.com" })).outcome, "created");
  assert.equal((await register(d, post, { email: "d@example.com" })).outcome, "full");
  await assert.rejects(d.query(R.ADMIN_REG_SETTINGS_SQL, [post, true, 0, "admin"]));
  await pg.close();
});

test("settings missing = closed; banned member check; email status and pending queue", async () => {
  const { pg, d } = await db();
  const post = await tcId(d);
  const a = await register(d, post);
  await d.query(R.REG_EMAIL_RESULT_SQL, [a.id, "failed", "Resend 429"]);
  assert.deepEqual((await d.query(R.ADMIN_REG_PENDING_EMAILS_SQL, [post, 40])).map((r) => r.id), [a.id]);
  await d.query(R.REG_EMAIL_RESULT_SQL, [a.id, "sent", null]);
  assert.equal((await d.query(R.ADMIN_REG_PENDING_EMAILS_SQL, [post, 40])).length, 0);
  assert.equal((await d.query(R.REG_EMAIL_TARGET_SQL, [a.id]))[0].email_status, "sent");
  await d.query("INSERT INTO members (user_id, email, display_name, status) VALUES ('bad', 'b@example.com', 'B', 'banned')");
  assert.equal((await d.query(R.REG_MEMBER_STATUS_SQL, ["bad"]))[0].status, "banned");
  const stats = (await d.query(R.REG_STATS_SQL, ["ana@example.com"]))[0];
  assert.deepEqual(stats, { same_email_24h: 1, burst_10m: 1 });
  await d.query("DELETE FROM event_registration_settings");
  assert.equal((await register(d, post, { email: "z@example.com" })).outcome, "closed");
  assert.equal((await d.query(R.ADMIN_REG_DELETE_SQL, [a.id, post])).length, 1);
  await pg.close();
});
