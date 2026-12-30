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
  assert.equal(banner("venueAsked"), "hosts");
  const bare = [
    ...["accountSuspended", "accountDeleted", "inRoomCardRemoved", "inRoomBarred", "refundDeclined", "bookingCancelled", "seatTakenBack"],
    ...["slotReleased", "slotCancelledByVenue", "eventCancelled", "orbitNotice", "teamRemoved", "hostUnverified", "hostVerifyDeclined", "hostSuspended", "hostOwnerAsked", "hostOwnerClosed", "ownerChange"],
    ...["eventTakenDown", "loveRemoved", "venueDeclined", "showUpdate", "actLeft", "noSuchKind"],
    ...Object.keys(KINDS).filter((k) => KINDS[k as NoticeKind].group === "staff"),
  ];
  for (const kind of bare) assert.equal(banner(kind), null, kind);
  assert.equal(bannerFor("toString"), null);
});

test("the inbox preview is the email's own line, escaped, or its heading when it has none", () => {
  const preview = (kind: string, data = samplesOf(kind)) => emailFor(kind, data).html.match(/<div style="display:none[^>]*>(.*?)<\/div>/)?.[1];
  assert.match(preview("refundSent")!, /^₹499 is on its way back to you\./);
  assert.match(preview("hostVerified")!, /is verified$/);
  assert.match(preview("hostAnnouncement", { title: "Jam", text: "<b>Hi</b>" })!, /^&#60;b&#62;Hi/);
  assert.equal(preview("teamInvite", { hostName: "Win a prize" }), "You’re invited to a team on Orbit");
  // Filler right after it, or the inbox list runs on into the body.
  assert.match(emailFor("teamInvite", { hostName: "Win a prize" }).html, /on Orbit<\/div>\n<div style="display:none[^>]*>(&#847;&zwnj;&nbsp;){100}<\/div>/);
});
