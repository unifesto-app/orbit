import assert from "node:assert/strict";
import { test } from "node:test";
import { appLinkFor, STORES } from "./app/site.ts";

// heyorbit.in/app, the link in Home's QR: an iPhone to the App Store, Android to the app or Google Play, a computer to
// the page (null).
test("appLinkFor sends each phone to the app or its store", () => {
  const [appStore, googlePlay] = [STORES[0][2], STORES[1][2]];
  const intent = `intent:///#Intent;scheme=heyorbit;package=in.heyorbit.app;S.browser_fallback_url=${encodeURIComponent(googlePlay)};end`;
  const cases: [string | null, string | null][] = [
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", appStore],
    ["Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", appStore],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", intent],
    // Instagram's in-app browser, an Android WebView
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 350.0", googlePlay],
    ["Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", null],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15A372 Safari/604.1 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)", null],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", null],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", null],
    [null, null],
  ];
  for (const [ua, want] of cases) assert.equal(appLinkFor(ua), want, String(ua));
  // Chrome reads the fallback as one value: none of the Play link's ; or = may reach the intent unescaped.
  assert.doesNotMatch(intent.split("S.browser_fallback_url=")[1]!.replace(/;end$/, ""), /[;=]/);
});
