// Treasure Coast Tech Con built-in registration: pure validation, labels, tokens and CSV helpers (unit-tested). No I/O.
import { createHash, randomBytes } from "node:crypto";
import { HONEYPOT, MIN_FILL_MS } from "@/lib/partners";

export const TECHCON_SLUG = "treasure-coast-tech-con-2027";
export const REGISTER_PATH = "/techcon/register";

export const REG_ROLES = [
  { value: "builder", label: "Builder / exhibitor" },
  { value: "investor", label: "Investor" },
  { value: "student", label: "Student" },
  { value: "community", label: "Community" },
] as const;
export type RegRole = (typeof REG_ROLES)[number]["value"];

export const HOW_HEARD = [
  { value: "promo_video", label: "A promo video" },
  { value: "social", label: "Social media" },
  { value: "friend", label: "Friend, family or colleague" },
  { value: "school", label: "School or college" },
  { value: "pana", label: "PANA community or website" },
  { value: "search", label: "Search engine" },
  { value: "other", label: "Other" },
] as const;

export const AGE_RANGES = [
  { value: "under_13", label: "Under 13" },
  { value: "13_15", label: "13–15" },
  { value: "16_17", label: "16–17" },
] as const;
export type AgeRange = (typeof AGE_RANGES)[number]["value"];

export const MAX_MINORS = 6;
export const REG_LIMITS = { name: [2, 100], email: 254, project: 500, organization: 120, minorName: 40 } as const;

/** Durable limits counted from stored rows. The burst limit is deliberately high for a promoted event. */
export const REG_DURABLE_LIMITS = { perEmailPerDay: 5, burstPer10Min: 150 } as const;
/** In-memory per-IP speed bumps (per serverless instance). */
export const REG_IP_LIMITS = { perHour: 12, perDay: 30 } as const;

export const roleLabel = (v: string) => REG_ROLES.find((r) => r.value === v)?.label ?? v;
export const heardLabel = (v: string | null) => (v ? HOW_HEARD.find((h) => h.value === v)?.label ?? v : "");
export const ageLabel = (v: string) => AGE_RANGES.find((a) => a.value === v)?.label ?? v;

export type MinorInput = { first_name: string; age_range: AgeRange };

export type RegistrationInput = {
  full_name: string;
  email: string;
  email_normalized: string;
  role: RegRole;
  project: string | null;
  organization: string | null;
  how_heard: string | null;
  marketing_opt_in: boolean;
  minors: MinorInput[];
};

export type RegistrationValues = {
  full_name: string; email: string; role: string; project: string; organization: string; how_heard: string;
  marketing_opt_in: boolean; minors: { first_name: string; age_range: string }[];
};

export type RegistrationFormState = {
  ok?: boolean;
  /** Generic outcome shown after submit (same text for new and duplicate registrations). */
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: RegistrationValues;
};

const clean = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
const multiline = (v: unknown) => String(v ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const normalizeEmail = (v: string) => v.trim().toLowerCase();

/** Same honeypot + fill-time check as the public partner form. */
export function isLikelyRegBot(fd: FormData, now = Date.now()): boolean {
  if (String(fd.get(HONEYPOT) ?? "") !== "") return true;
  const started = Number(String(fd.get("form_started") ?? ""));
  return !Number.isFinite(started) || started <= 0 || now - started < MIN_FILL_MS || now - started > 24 * 3600_000;
}

export function readValues(fd: FormData): RegistrationValues {
  const names = fd.getAll("minor_first_name").map(clean);
  const ages = fd.getAll("minor_age_range").map((v) => String(v ?? "").trim());
  const minors = names.map((first_name, i) => ({ first_name, age_range: ages[i] ?? "" }))
    .filter((m) => m.first_name || m.age_range).slice(0, MAX_MINORS + 1);
  return {
    full_name: clean(fd.get("full_name")), email: clean(fd.get("email")), role: String(fd.get("role") ?? ""),
    project: multiline(fd.get("project")), organization: clean(fd.get("organization")), how_heard: String(fd.get("how_heard") ?? ""),
    marketing_opt_in: fd.get("marketing_opt_in") === "on", minors,
  };
}

export function parseRegistration(fd: FormData): { data?: RegistrationInput; state?: RegistrationFormState } {
  const values = readValues(fd);
  const fe: Record<string, string> = {};
  if (values.full_name.length < REG_LIMITS.name[0] || values.full_name.length > REG_LIMITS.name[1]) fe.full_name = "Please enter your name (2–100 characters).";
  const email_normalized = normalizeEmail(values.email);
  if (!EMAIL_RE.test(email_normalized) || email_normalized.length > REG_LIMITS.email) fe.email = "Please enter a valid email address.";
  const role = REG_ROLES.find((r) => r.value === values.role)?.value;
  if (!role) fe.role = "Please choose the option that best describes you.";
  if (values.project.length > REG_LIMITS.project) fe.project = "Please keep the project description under 500 characters.";
  if (values.organization.length > REG_LIMITS.organization) fe.organization = "Please keep the organization under 120 characters.";
  const how = values.how_heard ? HOW_HEARD.find((h) => h.value === values.how_heard)?.value ?? null : null;
  if (values.how_heard && !how) fe.how_heard = "Please choose one of the listed options.";
  if (fd.get("adult_18") !== "on") fe.adult_18 = "Please confirm that you are 18 or older.";
  if (fd.get("consent") !== "on") fe.consent = "Please agree so we can store your registration and email you about the event.";

  const minors: MinorInput[] = [];
  if (values.minors.length > MAX_MINORS) fe.minors = `You can add up to ${MAX_MINORS} minors.`;
  values.minors.slice(0, MAX_MINORS).forEach((m, i) => {
    const age = AGE_RANGES.find((a) => a.value === m.age_range)?.value;
    if (!m.first_name || m.first_name.length > REG_LIMITS.minorName) fe[`minor_${i}`] = "Please enter the minor's first name only (up to 40 characters).";
    else if (/@|\d{3}/.test(m.first_name)) fe[`minor_${i}`] = "Please enter only the minor's first name, without contact details.";
    if (!age) fe[`minor_age_${i}`] = "Please choose an age range.";
    if (m.first_name && age) minors.push({ first_name: m.first_name, age_range: age });
  });
  if (values.minors.length > 0 && fd.get("guardian_confirm") !== "on") {
    fe.guardian_confirm = "Please confirm that you are the parent or legal guardian of each minor and will accompany them.";
  }
  if (Object.keys(fe).length) return { state: { error: "Please check the highlighted fields.", fieldErrors: fe, values } };
  return {
    data: {
      full_name: values.full_name, email: values.email.trim(), email_normalized, role: role!,
      project: values.project || null, organization: values.organization || null, how_heard: how,
      marketing_opt_in: values.marketing_opt_in, minors,
    },
  };
}

/** Private cancel link token: 128+ bits, URL-safe. Only its SHA-256 hash is stored. */
export const CANCEL_TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
export const newCancelToken = () => randomBytes(24).toString("base64url");
export const hashCancelToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Admin capacity field: blank = no cap. */
export function parseCapacity(raw: unknown): { ok: true; capacity: number | null } | { ok: false } {
  const s = String(raw ?? "").trim();
  if (!s) return { ok: true, capacity: null };
  if (!/^\d{1,6}$/.test(s)) return { ok: false };
  const n = Number(s);
  return n >= 1 && n <= 100000 ? { ok: true, capacity: n } : { ok: false };
}

// ---- CSV (admin only) ----

/** Quote a CSV cell and neutralize spreadsheet formulas (=, +, -, @, tab, CR). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) || s.startsWith("'") ? `"${s.replace(/"/g, '""')}"` : s;
}

export type CsvRow = {
  created_at: Date | string; full_name: string; role: string; organization: string | null; project: string | null;
  how_heard: string | null; status: string; minors: { first_name: string; age_range: string }[];
  email?: string; marketing_opt_in?: boolean; email_status?: string; member?: boolean;
};

/** Default export: names, no emails. With emails=true (admin contact export): adds the registrant's email. */
export function registrationsCsv(rows: CsvRow[], opts: { emails: boolean }): string {
  const head = ["Registered at (UTC)", "Name", "Role", "Organization", "Project", "How heard", "Status", "Minors (first name, age range)", "Minors count"];
  if (opts.emails) head.push("Email", "Marketing opt-in", "Confirmation email", "Signed-in member");
  const lines = [head.map(csvCell).join(",")];
  for (const r of rows) {
    const cells: unknown[] = [
      new Date(r.created_at).toISOString(), r.full_name, roleLabel(r.role), r.organization, r.project, heardLabel(r.how_heard), r.status,
      r.minors.map((m) => `${m.first_name} (${ageLabel(m.age_range)})`).join("; "), r.minors.length,
    ];
    if (opts.emails) cells.push(r.email ?? "", r.marketing_opt_in ? "yes" : "no", r.email_status ?? "", r.member ? "yes" : "no");
    lines.push(cells.map(csvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
