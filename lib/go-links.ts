/**
 * Smart app links for ads: /go/<app> sends phones to the right store and everyone else to the web version.
 * Pure functions only (no Next/Clerk imports) so the rules are easy to unit test. See app/go/[app]/route.ts.
 */

export type Platform = "ios" | "android" | "other";

export interface GoApp {
  name: string;
  /** Public App Store listing, or null if the app has no iOS listing. */
  ios: string | null;
  /** Flip to false to send iPhone/iPad to the web fallback instead (e.g. while the listing is not public). */
  iosLive: boolean;
  /** Public Google Play listing, or null if the app has no Android listing. */
  android: string | null;
  /** Flip to false to send Android to the web fallback instead (e.g. while the app is internal testing only). */
  androidLive: boolean;
  web: string;
}

// Store URLs were checked on 2026-12-14: Apple via https://itunes.apple.com/lookup (trackViewUrl), Google Play
// via the public listing returning 200 with an Install button. To switch a platform to the web fallback, set its
// *Live flag to false.
export const GO_APPS: Record<string, GoApp> = {
  sports: {
    name: "PANA Sports Connect",
    ios: "https://apps.apple.com/us/app/pana-sports-connect/id6838974184",
    iosLive: true,
    android: "https://play.google.com/store/apps/details?id=org.panagreen.sportsconnect",
    androidLive: true,
    // Requested fallback. The live web app is https://sports.panagreen.org (swap it in here if John prefers).
    web: "https://panagreen.org/apps",
  },
  domino: {
    name: "PANA Domino Royale",
    ios: "https://apps.apple.com/us/app/pana-domino-royale/id6838623072",
    iosLive: true,
    android: "https://play.google.com/store/apps/details?id=org.panagreen.dominoroyale",
    androidLive: true,
    web: "https://play.panagreen.org",
  },
  studyhall: {
    name: "PANA Study Hall",
    ios: "https://apps.apple.com/us/app/pana-study-hall/id6842316789",
    iosLive: true,
    android: "https://play.google.com/store/apps/details?id=org.panagreen.studyhall",
    androidLive: true,
    web: "https://studyhall.panagreen.org",
  },
  morpion: {
    name: "PANA Morpion",
    ios: "https://apps.apple.com/us/app/pana-morpion/id6844286438",
    iosLive: true,
    android: "https://play.google.com/store/apps/details?id=org.panagreen.morpion",
    androidLive: true,
    web: "https://morpion.panagreen.org",
  },
  techcon: {
    name: "Treasure Coast Tech Con",
    ios: null,
    iosLive: false,
    android: null,
    androidLive: false,
    web: "https://panagreen.org/techcon",
  },
};

/** Finds the app for a /go/<app> segment (case-insensitive). */
export function findGoApp(slug: string): GoApp | undefined {
  const key = slug.toLowerCase();
  return Object.prototype.hasOwnProperty.call(GO_APPS, key) ? GO_APPS[key] : undefined;
}

/**
 * Device detection from the User-Agent. Works for Meta in-app browsers too: Facebook (FBAN/FBIOS, FB_IAB) and
 * Instagram keep the normal iPhone/iPad/Android tokens in the UA.
 * Known limit: iPadOS 13+ Safari in its default "desktop" mode sends a Mac UA (Macintosh ... Mac OS X), which the
 * server cannot tell apart from a real Mac, so those iPads get the web fallback.
 */
export function detectPlatform(userAgent: string | null | undefined): Platform {
  const ua = userAgent ?? "";
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  // Facebook / Instagram on iOS always include the device model, e.g. FBDV/iPhone15,2 or FBDV/iPad13,4.
  if (/FBAN|FBAV|FB_IAB|Instagram/i.test(ua) && /FBDV\/(iphone|ipad|ipod)/i.test(ua)) return "ios";
  return "other";
}

/** Query string of only the utm_* params, in their original order ("" if none). */
function utmQuery(params: URLSearchParams): string {
  const utm = new URLSearchParams();
  for (const [k, v] of params) if (/^utm_/i.test(k)) utm.append(k, v);
  return utm.toString();
}

/** Web fallback with every incoming query parameter passed along (utm_*, fbclid, ...). */
export function webTarget(app: GoApp, params: URLSearchParams): string {
  const extra = params.toString();
  if (!extra) return app.web;
  // Keep the configured URL as written (no surprise trailing slash); add "/" only for a bare origin.
  const base = /^https?:\/\/[^/?#]+$/.test(app.web) ? app.web + "/" : app.web;
  return base + (base.includes("?") ? "&" : "?") + extra;
}

/** Google Play listing, with the utm_* params passed as the install referrer (URL-encoded) when present. */
export function playTarget(playUrl: string, params: URLSearchParams): string {
  const utm = utmQuery(params);
  if (!utm) return playUrl;
  const url = new URL(playUrl);
  url.searchParams.set("referrer", utm);
  return url.toString();
}

export interface GoResult {
  location: string;
  platform: Platform;
  target: "app-store" | "google-play" | "web";
}

export function resolveGo(app: GoApp, userAgent: string | null | undefined, params: URLSearchParams): GoResult {
  const platform = detectPlatform(userAgent);
  if (platform === "ios" && app.ios && app.iosLive) return { location: app.ios, platform, target: "app-store" };
  if (platform === "android" && app.android && app.androidLive) {
    return { location: playTarget(app.android, params), platform, target: "google-play" };
  }
  return { location: webTarget(app, params), platform, target: "web" };
}
