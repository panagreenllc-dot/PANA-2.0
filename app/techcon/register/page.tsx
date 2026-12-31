import Link from "next/link";
import type { Metadata } from "next";
import { getViewer } from "@/lib/members";
import { formatEventRange } from "@/lib/datetime";
import { registrationCounts, registrationSettings, techconEvent } from "@/lib/event-registration-repo";
import RegistrationForm from "./RegistrationForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Register · Treasure Coast Tech Con", robots: { index: false } };

export default async function TechConRegisterPage() {
  const ev = await techconEvent().catch(() => null);
  const settings = ev ? await registrationSettings(ev.id).catch(() => null) : null;
  const open = !!ev && settings?.is_open === true;
  let full = false;
  if (open && settings?.capacity != null) {
    const c = await registrationCounts(ev!.id).catch(() => ({ adults: 0, minors: 0 }));
    full = c.adults + c.minors >= settings.capacity;
  }
  const viewer = await getViewer().catch(() => null);
  const u = viewer?.user ?? null;
  const prefill = u ? {
    full_name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || "",
    email: u.primaryEmailAddress?.emailAddress ?? u.emailAddresses[0]?.emailAddress ?? "",
  } : null;
  const when = ev?.starts_at ? formatEventRange(ev.starts_at as string, ev.ends_at as string | null) : null;

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-green-400">
        <Link href="/techcon" className="hover:text-green-300">Treasure Coast Tech Con</Link> · Registration
      </p>
      <h1 className="mb-3 text-4xl font-bold tracking-tight">Register for Tech Con</h1>
      <p className="mb-8 text-gray-400">
        {when ? `${when.day}, ${when.time}. ` : ""}Free admission. No account needed.
        {prefill ? " You're signed in, so we filled in your name and email." : ""}
      </p>
      {!open ? (
        <div className="rounded-2xl border border-white/10 p-8 text-gray-300">
          Registration isn&apos;t open right now. <Link href="/techcon" className="text-green-400 underline">Back to Tech Con</Link>
        </div>
      ) : full ? (
        <div className="rounded-2xl border border-white/10 p-8 text-gray-300">
          Tech Con registration is full right now. <Link href="/techcon" className="text-green-400 underline">Back to Tech Con</Link>
        </div>
      ) : (
        <RegistrationForm prefill={prefill} />
      )}
    </main>
  );
}
