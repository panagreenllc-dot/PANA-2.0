import Link from "next/link";
import type { Metadata } from "next";
import { CANCEL_TOKEN_RE } from "@/lib/event-registration";
import { registrationByToken } from "@/lib/event-registration-repo";
import { cancelRegistrationAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cancel registration · Treasure Coast Tech Con", robots: { index: false, follow: false } };

export default async function CancelRegistrationPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const { token } = await params;
  const { done } = await searchParams;
  const reg = CANCEL_TOKEN_RE.test(token) ? await registrationByToken(token).catch(() => null) : null;
  return (
    <main className="mx-auto max-w-xl px-6 py-20">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-green-400">Treasure Coast Tech Con</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Cancel registration</h1>
      {!reg ? (
        <p className="text-gray-300">This cancel link isn&apos;t valid. If a confirmation was re-sent, please use the link in the latest email.</p>
      ) : reg.status === "cancelled" ? (
        <p className="rounded-2xl border border-white/10 p-6 text-gray-300">
          {done === "1" ? "Your registration is cancelled. " : "This registration is already cancelled. "}
          You can <Link href="/techcon/register" className="text-green-400 underline">register again</Link> any time.
        </p>
      ) : (
        <div className="space-y-5 rounded-2xl border border-white/10 p-6">
          <p className="text-gray-300">Hi {reg.full_name}, do you want to cancel your registration for {reg.title}? Any minors you added will be cancelled too.</p>
          <form action={cancelRegistrationAction}>
            <input type="hidden" name="token" value={token} />
            <button className="rounded-xl border border-red-500/40 px-5 py-2.5 font-semibold text-red-300 hover:bg-red-500/10">Yes, cancel my registration</button>
          </form>
        </div>
      )}
      <Link href="/techcon" className="mt-8 inline-block text-sm text-gray-400 underline">Back to Tech Con</Link>
    </main>
  );
}
