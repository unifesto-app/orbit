import assert from "node:assert/strict";
import { test } from "node:test";
import { appStoreFor, STORES } from "./app/site.ts";

// heyorbit.in/app, the link in Home's QR: each phone to its own store, anything else to Orbit's homepage.
test("appStoreFor sends each phone to its store", () => {
  const [appStore, googlePlay] = [STORES[0][2], STORES[1][2]];
  const cases: [string | null, string][] = [
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", appStore],
    ["Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", appStore],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", googlePlay],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", "/"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "/"],
    [null, "/"],
  ];
  for (const [ua, want] of cases) assert.equal(appStoreFor(ua), want, String(ua));
});
