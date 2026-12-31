// Admin-only CSV export of event registrations. Default: names without emails. ?contact=1: includes emails.
// The path has no ".csv" extension on purpose: proxy.ts skips paths ending in .csv, so this route always runs behind Clerk,
// and requireAdmin() is checked here as well. Every export is audited.
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseUuid } from "@/lib/incubator";
import { registrationsCsv } from "@/lib/event-registration";
import { adminExportRows } from "@/lib/event-registration-repo";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const id = parseUuid((await params).id);
  if (!id) return new Response("Not found", { status: 404 });
  const emails = new URL(req.url).searchParams.get("contact") === "1";
  const rows = await adminExportRows(id, emails);
  await audit(admin.id, emails ? "event_registration_export_contact" : "event_registration_export", "community_post", id, `${rows.length} rows`);
  const name = emails ? "techcon-registrations-contact" : "techcon-registrations";
  return new Response(registrationsCsv(rows, { emails }), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
