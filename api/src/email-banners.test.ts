import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { KINDS, type NoticeKind } from "@orbit/contract";
import { bannerFor, emailFor, samplesOf } from "./notification-emails.ts";

const banner = (kind: string) => emailFor(kind, samplesOf(kind)).html.match(/\/email\/(\w+)\.jpg/)?.[1] ?? null;

test("every kind's banner is a picture the web app serves", () => {
  for (const kind of Object.keys(KINDS) as NoticeKind[]) {
    const b = bannerFor(kind);
    assert.equal(banner(kind), b, kind);
    if (b) assert.ok(existsSync(new URL(`../../web/public/email/${b}.jpg`, import.meta.url)), `${kind}: ${b}.jpg`);
  }
});

test("each type gets its own banner; bad news, staff alerts and unknown kinds get the logo alone", () => {
  assert.equal(banner("welcome"), "more");
  assert.equal(banner("bookingConfirmed"), "tickets");
  assert.equal(banner("eventTomorrow"), "plans");
  assert.equal(banner("slotConfirmed"), "play");
  assert.equal(banner("refundSent"), "money");
  assert.equal(banner("hostVerified"), "hosts");
  assert.equal(banner("signInMethodChanged"), "account");
  for (const kind of ["eventCancelled", "accountSuspended", "refundDeclined", "staffRefundFailed", "noSuchKind"]) assert.equal(banner(kind), null, kind);
});
