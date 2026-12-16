import { NextResponse, type NextRequest } from "next/server";
import { findGoApp, resolveGo } from "@/lib/go-links";

// /go/sports, /go/domino, /go/studyhall, /go/morpion: server-side 302 to the App Store (iPhone/iPad), Google Play (Android)
// or the app's web version (everything else). Used by the Facebook/Instagram ad "Learn More" buttons.
export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "User-Agent",
  "X-Robots-Tag": "noindex",
};

type Ctx = { params: Promise<{ app: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { app: slug } = await ctx.params;
  const app = findGoApp(slug);
  if (!app) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  const result = resolveGo(app, req.headers.get("user-agent"), req.nextUrl.searchParams);
  return NextResponse.redirect(result.location, { status: 302, headers: NO_STORE });
}

export const HEAD = GET;
