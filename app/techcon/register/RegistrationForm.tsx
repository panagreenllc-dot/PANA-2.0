"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { HONEYPOT } from "@/lib/partners";
import { AGE_RANGES, HOW_HEARD, MAX_MINORS, REG_LIMITS, REG_ROLES, type RegistrationFormState } from "@/lib/event-registration";
import { registerAction } from "./actions";

const input = "w-full rounded-lg border border-white/10 bg-black px-3 py-2 text-white placeholder:text-gray-600 focus:border-green-500 focus:outline-none";
const label = "mb-1 block text-sm text-gray-300";

export default function RegistrationForm({ prefill }: { prefill: { full_name: string; email: string } | null }) {
  const [state, formAction, pending] = useActionState<RegistrationFormState, FormData>(registerAction, {});
  const [started] = useState(() => Date.now());
  const v = state.values;
  const [minorCount, setMinorCount] = useState(v?.minors.length ?? 0);

  if (state.ok) {
    return (
      <div className="rounded-2xl border border-green-500/40 bg-green-500/10 p-8" role="status">
        <h2 className="mb-2 text-xl font-semibold">Thank you!</h2>
        <p className="text-gray-300">{state.message}</p>
        <p className="mt-4 text-sm text-gray-400">
          Add the event to your calendar: <a href="/events/treasure-coast-tech-con-2027/calendar" download className="text-green-400 underline">download the calendar file</a>.
        </p>
        <Link href="/techcon" className="mt-6 inline-block rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold hover:bg-white hover:text-black">Back to Tech Con</Link>
      </div>
    );
  }
  const fe = state.fieldErrors ?? {};
  const err = (k: string) => fe[k] && <p className="mt-1 text-xs text-red-400">{fe[k]}</p>;
  const minors = Array.from({ length: minorCount }, (_, i) => v?.minors[i] ?? { first_name: "", age_range: "" });

  return (
    <form action={formAction} className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
      <input type="hidden" name="form_started" value={started} suppressHydrationWarning />
      {/* Honeypot: hidden from people and screen readers; bots that fill it are ignored. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor={HONEYPOT}>Fax number</label>
        <input id={HONEYPOT} name={HONEYPOT} type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      {state.error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{state.error}</p>}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="full_name">Your name *</label>
          <input id="full_name" name="full_name" required minLength={REG_LIMITS.name[0]} maxLength={REG_LIMITS.name[1]} defaultValue={v?.full_name ?? prefill?.full_name ?? ""} className={input} autoComplete="name" />
          {err("full_name")}
        </div>
        <div>
          <label className={label} htmlFor="email">Your email *</label>
          <input id="email" name="email" type="email" required maxLength={REG_LIMITS.email} defaultValue={v?.email ?? prefill?.email ?? ""} className={input} autoComplete="email" />
          <p className="mt-1 text-xs text-gray-500">We send your confirmation here. Only PANA admins can see it; it&apos;s never shown on the site.</p>
          {err("email")}
        </div>
      </div>

      <fieldset>
        <legend className={label}>I&apos;m attending as *</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {REG_ROLES.map((r) => (
            <label key={r.value} className="flex items-center gap-2 text-sm text-gray-300">
              <input type="radio" name="role" value={r.value} required defaultChecked={v?.role === r.value} className="h-4 w-4 accent-green-500" /> {r.label}
            </label>
          ))}
        </div>
        {err("role")}
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="organization">Organization or school (optional)</label>
          <input id="organization" name="organization" maxLength={REG_LIMITS.organization} defaultValue={v?.organization ?? ""} className={input} autoComplete="organization" />
          {err("organization")}
        </div>
        <div>
          <label className={label} htmlFor="how_heard">How did you hear about Tech Con? (optional)</label>
          <select id="how_heard" name="how_heard" defaultValue={v?.how_heard ?? ""} className={input}>
            <option value="">Choose one</option>
            {HOW_HEARD.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
          </select>
          {err("how_heard")}
        </div>
      </div>
      <div>
        <label className={label} htmlFor="project">Project you&apos;re working on (optional)</label>
        <textarea id="project" name="project" rows={3} maxLength={REG_LIMITS.project} defaultValue={v?.project ?? ""} className={input} placeholder="A sentence or two, if you'd like to share." />
        <p className="mt-1 text-xs text-gray-500">This doesn&apos;t apply you to present. To present, use <Link href="/submit" className="underline">Apply to present</Link>.</p>
        {err("project")}
      </div>

      <fieldset className="space-y-3 rounded-xl border border-white/10 p-4">
        <legend className="px-1 text-sm font-semibold text-gray-200">Bringing minors? (optional)</legend>
        <p className="text-xs text-gray-400">Anyone under 18 must attend with their parent or legal guardian. Please give only each minor&apos;s first name and age range. Don&apos;t enter their email or any other contact details.</p>
        {minors.map((m, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor={`minor_first_name_${i}`}>Minor&apos;s first name</label>
              <input id={`minor_first_name_${i}`} name="minor_first_name" maxLength={REG_LIMITS.minorName} defaultValue={m.first_name} className={input} autoComplete="off" />
              {err(`minor_${i}`)}
            </div>
            <div>
              <label className={label} htmlFor={`minor_age_range_${i}`}>Age range</label>
              <select id={`minor_age_range_${i}`} name="minor_age_range" defaultValue={m.age_range} className={input}>
                <option value="">Choose one</option>
                {AGE_RANGES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
              {err(`minor_age_${i}`)}
            </div>
          </div>
        ))}
        {err("minors")}
        <div className="flex flex-wrap gap-2">
          {minorCount < MAX_MINORS && (
            <button type="button" onClick={() => setMinorCount((n) => n + 1)} className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">
              {minorCount === 0 ? "Add a minor attending with me" : "Add another minor"}
            </button>
          )}
          {minorCount > 0 && (
            <button type="button" onClick={() => setMinorCount((n) => Math.max(0, n - 1))} className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">Remove last</button>
          )}
        </div>
        {minorCount > 0 && (
          <label className="flex items-start gap-2 text-sm text-gray-300">
            <input type="checkbox" name="guardian_confirm" className="mt-1 h-4 w-4 accent-green-500" />
            <span>I confirm that I am the parent or legal guardian of each minor listed above and that I will accompany them at the event. *</span>
          </label>
        )}
        {err("guardian_confirm")}
      </fieldset>

      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm text-gray-300">
          <input type="checkbox" name="adult_18" className="mt-1 h-4 w-4 accent-green-500" />
          <span>I confirm that I am 18 years of age or older. *</span>
        </label>
        {err("adult_18")}
        <label className="flex items-start gap-2 text-sm text-gray-300">
          <input type="checkbox" name="consent" className="mt-1 h-4 w-4 accent-green-500" />
          <span>I agree that PANA may store these details to manage my registration and email me about this event (confirmation, venue and schedule updates). See the <Link href="/privacy" className="underline">Privacy Policy</Link>. *</span>
        </label>
        {err("consent")}
        <label className="flex items-start gap-2 text-sm text-gray-300">
          <input type="checkbox" name="marketing_opt_in" defaultChecked={v?.marketing_opt_in ?? false} className="mt-1 h-4 w-4 accent-green-500" />
          <span>Optional: send me occasional news about future PANA events and programs.</span>
        </label>
      </div>

      <button disabled={pending} className="rounded-xl bg-green-500 px-6 py-3 font-semibold text-black transition hover:bg-green-400 disabled:opacity-60">
        {pending ? "Registering…" : "Register free"}
      </button>
      <p className="text-xs text-gray-500">Tech Con is free. No account is needed to register.</p>
    </form>
  );
}
