import { test } from "node:test";
import assert from "node:assert/strict";
import { detectPlatform, findGoApp, resolveGo, GO_APPS } from "./go-links";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  igAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918U Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 Instagram 358.0.0.0.0 Android",
  fbIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.0.0;FBBV/600000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]",
  desktop:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("detects platforms, including Meta in-app browsers", () => {
  assert.equal(detectPlatform(UA.iphone), "ios");
  assert.equal(detectPlatform(UA.ipad), "ios");
  assert.equal(detectPlatform(UA.android), "android");
  assert.equal(detectPlatform(UA.igAndroid), "android");
  assert.equal(detectPlatform(UA.fbIphone), "ios");
  assert.equal(detectPlatform(UA.desktop), "other");
  assert.equal(detectPlatform(null), "other");
  assert.equal(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15"), "other");
});

test("finds apps case-insensitively and rejects unknown or prototype keys", () => {
  assert.equal(findGoApp("sports")?.name, "PANA Sports Connect");
  assert.equal(findGoApp("StudyHall")?.name, "PANA Study Hall");
  assert.equal(findGoApp("morpion")?.name, "PANA Morpion");
  assert.equal(findGoApp("Morpion")?.name, "PANA Morpion");
  assert.equal(findGoApp("nope"), undefined);
  assert.equal(findGoApp("__proto__"), undefined);
  assert.equal(findGoApp("constructor"), undefined);
});

test("routes each platform to the right place", () => {
  const q = new URLSearchParams();
  // The web-only Tech Con link has no store listings and is tested separately below.
  for (const app of Object.values(GO_APPS).filter((a) => a !== GO_APPS.techcon)) {
    assert.equal(resolveGo(app, UA.iphone, q).location, app.ios);
    assert.equal(resolveGo(app, UA.ipad, q).location, app.ios);
    assert.equal(resolveGo(app, UA.fbIphone, q).location, app.ios);
    assert.equal(resolveGo(app, UA.android, q).location, app.android);
    assert.equal(resolveGo(app, UA.igAndroid, q).location, app.android);
    assert.equal(resolveGo(app, UA.desktop, q).location, app.web);
  }
  assert.equal(GO_APPS.sports.web, "https://panagreen.org/apps");
  assert.equal(GO_APPS.domino.web, "https://play.panagreen.org");
  assert.equal(GO_APPS.studyhall.web, "https://studyhall.panagreen.org");
});

test("morpion: iOS to the App Store, Android to Google Play, everything else to the web app", () => {
  const m = findGoApp("morpion")!;
  const q = new URLSearchParams();
  assert.equal(m.iosLive, true);
  assert.equal(m.androidLive, true);
  assert.equal(resolveGo(m, UA.iphone, q).location, "https://apps.apple.com/us/app/pana-morpion/id6844286438");
  assert.equal(resolveGo(m, UA.ipad, q).location, "https://apps.apple.com/us/app/pana-morpion/id6844286438");
  assert.equal(resolveGo(m, UA.android, q).location, "https://play.google.com/store/apps/details?id=org.panagreen.morpion");
  assert.equal(resolveGo(m, UA.desktop, q).location, "https://morpion.panagreen.org");
  const utm = new URLSearchParams("utm_source=facebook&utm_campaign=promo%20dec&fbclid=abc");
  assert.equal(
    resolveGo(m, UA.android, utm).location,
    "https://play.google.com/store/apps/details?id=org.panagreen.morpion&referrer=utm_source%3Dfacebook%26utm_campaign%3Dpromo%2Bdec",
  );
  assert.equal(
    resolveGo(m, UA.desktop, utm).location,
    "https://morpion.panagreen.org/?utm_source=facebook&utm_campaign=promo+dec&fbclid=abc",
  );
});

test("passes query params to the web fallback and utm_* as the Play referrer", () => {
  const q = new URLSearchParams("utm_source=facebook&utm_campaign=promo%20dec&fbclid=abc");
  assert.equal(
    resolveGo(GO_APPS.domino, UA.desktop, q).location,
    "https://play.panagreen.org/?utm_source=facebook&utm_campaign=promo+dec&fbclid=abc",
  );
  const play = new URL(resolveGo(GO_APPS.sports, UA.android, q).location);
  assert.equal(play.searchParams.get("id"), "org.panagreen.sportsconnect");
  assert.equal(play.searchParams.get("referrer"), "utm_source=facebook&utm_campaign=promo+dec");
  assert.ok(resolveGo(GO_APPS.sports, UA.android, q).location.includes("referrer=utm_source%3Dfacebook%26utm_campaign%3Dpromo%2Bdec"));
  // Only fbclid, no utm: Play link stays clean.
  assert.equal(resolveGo(GO_APPS.sports, UA.android, new URLSearchParams("fbclid=abc")).location, GO_APPS.sports.android);
});

test("a platform marked not live falls back to the web version", () => {
  const app = { ...GO_APPS.studyhall, iosLive: false, androidLive: false };
  const q = new URLSearchParams("utm_source=ig");
  assert.equal(resolveGo(app, UA.iphone, q).location, "https://studyhall.panagreen.org/?utm_source=ig");
  assert.equal(resolveGo(app, UA.android, q).location, "https://studyhall.panagreen.org/?utm_source=ig");
});


test("techcon: every platform goes to the Tech Con page with no default params", () => {
  const t = findGoApp("techcon")!;
  assert.ok(t);
  assert.equal(findGoApp("TechCon"), t);
  for (const ua of [...Object.values(UA), null]) {
    const result = resolveGo(t, ua, new URLSearchParams());
    assert.equal(result.location, "https://panagreen.org/techcon");
    assert.equal(result.target, "web");
  }
});

test("techcon: every platform preserves UTM and other query params", () => {
  const t = findGoApp("techcon")!;
  const query =
    "utm_source=tiktok&utm_medium=social&utm_campaign=techcon2027&utm_content=video1&utm_term=coding+events&fbclid=abc&ref=one&ref=two";
  for (const ua of [...Object.values(UA), null]) {
    const result = resolveGo(t, ua, new URLSearchParams(query));
    assert.equal(result.location, "https://panagreen.org/techcon?" + query);
    assert.equal(result.target, "web");
    assert.equal(
      resolveGo(t, ua, new URLSearchParams("fbclid=abc")).location,
      "https://panagreen.org/techcon?fbclid=abc",
    );
  }
});
