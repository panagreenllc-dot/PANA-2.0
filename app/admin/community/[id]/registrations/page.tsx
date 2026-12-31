import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import AdminNotice from "@/components/AdminNotice";
import ConfirmButton from "@/components/ConfirmButton";
import { adminPost } from "@/lib/community-repo";
import { formatDateTime } from "@/lib/datetime";
import { parseUuid } from "@/lib/incubator";
import { ageLabel, heardLabel, roleLabel } from "@/lib/event-registration";
import { adminRegSummary, adminRegistrations, registrationSettings } from "@/lib/event-registration-repo";
import { deleteRegistrationAction, registrationSettingsAction, resendConfirmationAction, resendPendingAction } from "./actions";

export const dynamic = "force-dynamic";

const NOTICE: Record<string, string> = { settings: "Registration settings saved.", resent: "Confirmation email sent.", deleted: "Registration deleted." };

export default async function AdminRegistrationsPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; notice?: string; sent?: string; tried?: string }>;
}) {
  await requireAdmin();
  const id = parseUuid((await params).id);
  if (!id) notFound();
  const post = await adminPost(id);
  if (!post || post.kind !== "event") notFound();
  const sp = await searchParams;
  const [settings, summary, rows] = await Promise.all([registrationSettings(id), adminRegSummary(id), adminRegistrations(id)]);
  const attendees = summary.active + summary.minors;
  const btn = "rounded-lg border px-3 py-1.5 text-xs font-semibold";
  const stat = "rounded-xl border border-white/10 px-4 py-3";
  const notice = sp.notice === "pending" ? `Re-sent ${Number(sp.sent ?? 0)} of ${Number(sp.tried ?? 0)} pending confirmation email(s).` : sp.notice ? NOTICE[sp.notice] : null;

  return (
    <section>
      <Link href={`/admin/community/${id}`} className="mb-4 inline-block text-sm text-gray-400 hover:text-white">← {post.title}</Link>
      <h2 className="mb-1 text-xl font-semibold">Registrations · {post.title}</h2>
      <p className="mb-6 text-xs text-gray-500">Emails are hidden here. Use the contact export only when you need to email registrants. There is no public attendee list.</p>
      {notice && <p role="status" className="mb-4 rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-300">{notice}</p>}
      <AdminNotice error={sp.error} />

      <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className={stat}><p className="text-xs text-gray-500">Total attendees</p><p className="text-2xl font-semibold">{attendees}</p><p className="text-xs text-gray-500">{summary.active} adults + {summary.minors} minors</p></div>
        <div className={stat}><p className="text-xs text-gray-500">Builder / exhibitor</p><p className="text-2xl font-semibold">{summary.builder}</p></div>
        <div className={stat}><p className="text-xs text-gray-500">Investor</p><p className="text-2xl font-semibold">{summary.investor}</p></div>
        <div className={stat}><p className="text-xs text-gray-500">Student</p><p className="text-2xl font-semibold">{summary.student}</p></div>
        <div className={stat}><p className="text-xs text-gray-500">Community</p><p className="text-2xl font-semibold">{summary.community}</p></div>
        <div className={stat}><p className="text-xs text-gray-500">Cancelled</p><p className="text-2xl font-semibold">{summary.cancelled}</p></div>
      </div>

      <form action={registrationSettingsAction} className="mb-6 flex flex-wrap items-end gap-4 rounded-2xl border border-white/10 p-5">
        <input type="hidden" name="post_id" value={id} />
        <label className="text-sm text-gray-300">Registration
          <select name="is_open" defaultValue={settings?.is_open ? "open" : "closed"} className="mt-1 block rounded-lg border border-white/10 bg-black px-3 py-2">
            <option value="open">Open</option><option value="closed">Closed</option>
          </select>
        </label>
        <label className="text-sm text-gray-300">Capacity <span className="text-gray-500">(blank = no cap)</span>
          <input name="capacity" inputMode="numeric" defaultValue={settings?.capacity ?? ""} className="mt-1 block w-32 rounded-lg border border-white/10 bg-black px-3 py-2" />
        </label>
        <button className={`${btn} border-green-500/40 text-green-300 hover:bg-green-500/10`}>Save</button>
        <p className="text-xs text-gray-500">
          {settings ? `Currently ${settings.is_open ? "open" : "closed"}${settings.capacity != null ? `, cap ${settings.capacity} attendees` : ", no cap"}.` : "Not set up yet (closed)."}
          {settings?.capacity != null ? ` ${Math.max(0, settings.capacity - attendees)} spot(s) left.` : ""}
        </p>
      </form>

      <div className="mb-6 flex flex-wrap gap-2">
        <a href={`/admin/community/${id}/registrations/export`} className={`${btn} border-white/20 hover:bg-white/10`}>Download CSV (names, no emails)</a>
        <a href={`/admin/community/${id}/registrations/export?contact=1`} className={`${btn} border-amber-500/40 text-amber-300 hover:bg-amber-500/10`}>Download contact CSV (includes emails)</a>
        {summary.email_pending > 0 && (
          <form action={resendPendingAction}><input type="hidden" name="post_id" value={id} />
            <button className={`${btn} border-white/20 hover:bg-white/10`}>Re-send {summary.email_pending} pending confirmation(s)</button>
          </form>
        )}
        <span className="self-center text-xs text-gray-500">Marketing opt-ins: {summary.marketing}</span>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/5 text-xs uppercase tracking-wider text-gray-500">
            <tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Organization</th><th className="px-3 py-2">Minors</th><th className="px-3 py-2">How heard</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Confirmation</th><th className="px-3 py-2">Registered</th><th className="px-3 py-2"></th></tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {rows.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-gray-500">No registrations yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={r.status === "cancelled" ? "text-gray-500" : ""}>
                <td className="px-3 py-2 font-medium">{r.full_name}{r.member && <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-gray-400">member</span>}
                  {r.project && <p className="mt-1 max-w-xs text-xs font-normal text-gray-500">{r.project}</p>}</td>
                <td className="px-3 py-2">{roleLabel(r.role)}</td>
                <td className="px-3 py-2">{r.organization ?? "—"}</td>
                <td className="px-3 py-2">{r.minors.length ? r.minors.map((m) => `${m.first_name} (${ageLabel(m.age_range)})`).join(", ") : "—"}</td>
                <td className="px-3 py-2">{heardLabel(r.how_heard) || "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2">{r.email_status}</td>
                <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(r.created_at)}</td>
                <td className="px-3 py-2">
                  <div className="flex gap-2">
                    {r.status === "registered" && (
                      <form action={resendConfirmationAction}><input type="hidden" name="id" value={r.id} />
                        <button className={`${btn} border-white/20 hover:bg-white/10`}>Re-send</button></form>
                    )}
                    <form action={deleteRegistrationAction}><input type="hidden" name="id" value={r.id} />
                      <ConfirmButton message="Delete this registration and its minors for good?" className={`${btn} border-red-500/40 text-red-300 hover:bg-red-500/10`}>Delete</ConfirmButton></form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
