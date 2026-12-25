import type { HostAgreement, HostEventMoney, HostMoney, HostPayout, HostStats, Paper } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agreementRows, agreementView, bankForm, blocks, byEvent, hero, olderWords, payouts, plans, shownVersion, signedLine, signedOf, signStep, split,
  statement, weekly, newHold,
} from "./money.ts";

// India time, as an instant. Now is Wed 23 Dec, noon.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-23T12:00");

const ev = (o: Partial<HostEventMoney>): HostEventMoney => ({
  eventId: "e1", eventTitle: "Late Night Laughs", hostId: "h1", hostName: "Punchline", salesPaise: 0, commissionPaise: 0, includedPaise: 0,
  refundedPaise: 0, earningsPaise: 0, paidOutPaise: 0, requestedPaise: 0, availablePaise: 0, endsAt: iso("2026-12-18T23:00"),
  opensAt: iso("2026-12-21T23:00"), ...o,
});
const po = (o: Partial<HostPayout>): HostPayout => ({
  id: "o1", eventId: "e1", eventTitle: "Late Night Laughs", amountPaise: 100, status: "paid", utr: "334512908761", reason: null,
  askedAt: iso("2026-11-28T10:00"), at: iso("2026-12-01T10:00"), heldPaise: 0, heldFor: [], ...o,
});
const verified = { kind: "bank" as const, bankName: "HDFC Bank", last4: "4821", holder: "Punchline Comedy LLP", state: "verified" as const, reason: null, until: null };
const money = (o: Partial<HostMoney>): HostMoney => ({
  plan: "5+0", feeIncluded: false, readyPaise: 0, venue: null, payouts: [], account: verified, events: [], ...o,
});
const signedAg: HostAgreement = { current: true, owner: true, version: 1, signed: { version: 1, signedAt: iso("2026-12-11T16:22") }, paper: null };
const paper = { id: "p1" } as Paper;

// Late Night Laughs ready, Open Mic Night opening, Roast Battle paid.
const full = money({
  readyPaise: 1_106_300,
  events: [
    ev({ salesPaise: 1_200_000, refundedPaise: 93_700, earningsPaise: 1_106_300, availablePaise: 1_106_300 }),
    ev({ eventId: "e2", eventTitle: "Open Mic Night", salesPaise: 1_000_000, commissionPaise: 20_000, earningsPaise: 980_000, availablePaise: 980_000, endsAt: iso("2026-12-23T23:00"), opensAt: iso("2026-12-26T23:00") }),
    ev({ eventId: "e3", eventTitle: "Roast Battle", salesPaise: 4_391_200, earningsPaise: 4_391_200, paidOutPaise: 4_391_200, endsAt: iso("2026-11-14T23:00"), opensAt: iso("2026-11-17T23:00") }),
  ],
  payouts: [po({ eventId: "e3", eventTitle: "Roast Battle", amountPaise: 4_391_200, at: iso("2026-11-17T10:00") })],
});

test("split: the parts sum to the earnings; a part at 0 is out; Opens after each event never below 0", () => {
  const s = split(full);
  assert.equal(s.earnings, "₹64,775");
  assert.deepEqual(s.parts.map((p) => [p.key, p.amount]), [["bank", "₹43,912"], ["ready", "₹11,063"], ["later", "₹9,800"]]);
  assert.equal(s.parts.reduce((t, p) => t + p.paise, 0), 6_477_500);
  assert.equal(s.label, "₹43,912 in your bank, ₹11,063 ready to ask, ₹9,800 opens after each event");
  const over = split(money({ readyPaise: 500, events: [ev({ earningsPaise: 300, availablePaise: 300 })] }));
  assert.deepEqual(over.parts.map((p) => p.key), ["ready"]);
});

test("split and Available: from the API's clamped numbers, so a refund after a payout isn't a debt", () => {
  // One event earned ₹1,000 and was paid ₹1,500 (a refund came after), its available clamped at 0; another has ₹2,000 ready.
  const m = money({
    readyPaise: 200_000,
    events: [
      ev({ earningsPaise: 100_000, paidOutPaise: 150_000, availablePaise: 0 }),
      ev({ eventId: "e2", earningsPaise: 200_000, availablePaise: 200_000 }),
    ],
  });
  const s = split(m);
  assert.deepEqual(s.parts.map((p) => [p.key, p.amount]), [["bank", "₹1,500"], ["ready", "₹2,000"]]);
  assert.equal(s.available, 200_000);
  const available = statement(m).find((x) => x.label === "Available")!;
  assert.deepEqual([available.value, available.note], ["₹2,000", "₹2,000 ready"]);
});

test("statement: sales less the minus rows is the earnings; earnings less paid out is available", () => {
  const l = statement(full);
  const v = (label: string) => l.find((x) => x.label === label);
  assert.deepEqual(l.map((x) => x.label), ["Ticket sales", "Commission", "Refunded", "Your earnings", "Paid out", "Available"]);
  assert.equal(v("Ticket sales")!.value, "₹65,912");
  assert.equal(v("Commission")!.value, "−₹200");
  assert.equal(v("Commission")!.note, "You’re on 5% from buyers, 0% from you");
  assert.equal(v("Refunded")!.value, "−₹937");
  assert.equal(v("Your earnings")!.value, "₹64,775"); // 65,912 − 200 − 937
  assert.equal(v("Paid out")!.note, "1 payout to HDFC Bank ••4821");
  assert.equal(v("Available")!.value, "₹20,863"); // 64,775 − 43,912
  assert.equal(v("Available")!.note, "₹11,063 ready, ₹9,800 opens after each event");
  const inc = statement(money({ feeIncluded: true }));
  assert.equal(inc.find((x) => x.label === "Buyer fee you included")!.value, "−₹0");
  assert.equal(inc.find((x) => x.label === "Paid out")!.note, undefined);
  assert.equal(inc.find((x) => x.label === "Available")!.note, undefined);
});

test("blocks: bank first, then the agreement", () => {
  const titles = (m: HostMoney, ag: HostAgreement) => blocks(m, ag, "h1").map((b) => `${b.title} / ${b.line} / ${b.act?.label ?? ""}`);
  assert.deepEqual(titles(money({ account: null }), signedAg), ["Add where you get paid / Orbit checks it within 72 hours, then you can ask. / Add bank account"]);
  assert.deepEqual(titles(money({ account: { ...verified, state: "checking", until: iso("2026-12-14T10:00") } }), signedAg), [
    "Your bank account is being checked / HDFC Bank ••4821. You can ask once it’s verified, by Mon 14 Dec. / ",
  ]);
  assert.deepEqual(titles(money({ account: { ...verified, state: "rejected", reason: "The name doesn't match." } }), signedAg), [
    "Your bank account wasn’t accepted / The name doesn't match. / Replace",
  ]);
  const unsigned = { ...signedAg, current: false, signed: null, paper };
  assert.deepEqual(titles(money({}), unsigned), ["Sign Orbit’s host agreement / Payouts wait till you do. / Read and sign"]);
  assert.deepEqual(titles(money({}), { ...unsigned, owner: false, paper: null }), ["Orbit’s host agreement isn’t signed yet / Payouts wait till the owner signs it. / Read it"]);
  assert.deepEqual(blocks(money({ account: null }), unsigned, "h1").map((b) => b.act), [{ label: "Add bank account", bank: true }, { label: "Read and sign", href: "/h1/money/agreement" }]);
  assert.deepEqual(blocks(money({}), signedAg, "h1"), []);
  // The agreement read's 409: the usual title, the API's words, no link.
  const stuck = "The owner's Orbit account is set to be deleted, so they can't sign the agreement.";
  assert.deepEqual(blocks(money({}), { stuck, owner: true }, "h1"), [{ title: "Sign Orbit’s host agreement", line: stuck, act: null }]);
  assert.deepEqual(blocks(money({ account: null }), { stuck, owner: false }, "h1").map((b) => [b.title, b.act?.label ?? null]), [
    ["Add where you get paid", "Add bank account"],
    ["Orbit’s host agreement isn’t signed yet", null],
  ]);
});

test("hero: ready, asked, nothing with and without a next opening", () => {
  const r = hero(full, false, NOW);
  assert.equal(r.amount, "₹11,063");
  assert.equal(r.line, "Ready to ask, to HDFC Bank ••4821");
  assert.deepEqual(r.ask, {
    amountPaise: 1_106_300,
    title: "Ask for ₹11,063 to HDFC Bank ••4821?",
    from: "All of Late Night Laughs, Fri 18 Dec. Orbit pays by bank transfer and sends you the UTR.",
  });
  assert.equal(hero(full, true, NOW).ask, null);
  const two = money({ readyPaise: 300, events: [ev({ availablePaise: 100 }), ev({ eventId: "e2", availablePaise: 200 })] });
  assert.equal(hero(two, false, NOW).ask!.from, "From 2 events. Orbit pays by bank transfer and sends you the UTR.");
  assert.equal(hero(money({ account: null, readyPaise: 300 }), true, NOW).line, "Ready to ask");

  const asked = (askedAt: string) =>
    hero(money({ payouts: [po({ status: "requested", amountPaise: 500, askedAt }), po({ id: "o2", status: "requested", amountPaise: 700, askedAt })] }), false, NOW);
  assert.deepEqual([asked(iso("2026-12-23T09:00")).amount, asked(iso("2026-12-23T09:00")).line], ["₹12", "Asked today, on its way to HDFC Bank ••4821"]);
  assert.equal(asked(iso("2026-12-07T09:00")).line, "Asked Mon 7 Dec, on its way to HDFC Bank ••4821");
  // A replaced account still being checked isn't named as where the money goes.
  const checking = money({ account: { ...verified, state: "checking" }, payouts: [po({ status: "requested", askedAt: iso("2026-12-23T09:00") })] });
  assert.equal(hero(checking, false, NOW).line, "Asked today, on its way");
  assert.equal(payouts(checking, NOW)[0].state, "Asked today, on its way");

  assert.deepEqual(hero(money({}), false, NOW), { amount: "₹0", line: "Nothing to ask yet", ask: null });
  const later = money({ events: [ev({ availablePaise: 100, opensAt: iso("2026-12-28T10:00") }), ev({ availablePaise: 100, opensAt: iso("2026-12-26T10:00") })] });
  assert.equal(hero(later, false, NOW).line, "Nothing to ask yet · next opens Sat 26 Dec");
});

test("byEvent: each state, in order; Show older's words", () => {
  const m = money({
    events: [
      ev({ eventId: "bank", eventTitle: "Roast Battle", earningsPaise: 4_391_200, paidOutPaise: 4_391_200 }),
      ev({ eventId: "later2", eventTitle: "Year-end Roast", earningsPaise: 100, availablePaise: 100, endsAt: iso("2026-12-26T23:00"), opensAt: iso("2026-12-29T23:00") }),
      ev({ eventId: "later1", eventTitle: "Open Mic Night", earningsPaise: 926_900, availablePaise: 926_900, endsAt: iso("2026-12-23T23:00"), opensAt: iso("2026-12-26T23:00") }),
      ev({ eventId: "asked", eventTitle: "Open Mic", earningsPaise: 100, requestedPaise: 100 }),
      ev({ eventId: "ready", earningsPaise: 1_106_300, availablePaise: 1_106_300 }),
      ev({ eventId: "none", eventTitle: "Free Jam", earningsPaise: 0, paidOutPaise: 0 }),
      ev({ eventId: "zero", eventTitle: "Refunded", earningsPaise: 0, paidOutPaise: 0, requestedPaise: 0, salesPaise: 100, refundedPaise: 100 }),
    ],
    payouts: [
      po({ eventId: "bank", at: iso("2026-12-01T10:00") }),
      po({ eventId: "asked", status: "requested", askedAt: iso("2026-12-07T10:00") }),
    ],
  });
  assert.deepEqual(byEvent(m, NOW).map((r) => `${r.title} · ${r.when} · ${r.earned} · ${r.state} · ${r.sw}`), [
    "Late Night Laughs · Fri 18 Dec · ₹11,063 · Ready to ask · ready",
    "Open Mic · Fri 18 Dec · ₹1 · Asked Mon 7 Dec · asked",
    "Open Mic Night · Tonight · ₹9,269 · Opens Sat 26 Dec · later",
    "Year-end Roast · Sat 26 Dec · ₹1 · Opens Tue 29 Dec · later",
    "Roast Battle · Fri 18 Dec · ₹43,912 · In your bank, Tue 1 Dec · bank",
  ]);
  const left = money({ events: [ev({ earningsPaise: 100, paidOutPaise: 0, availablePaise: 0, opensAt: iso("2026-12-01T10:00") })] });
  assert.deepEqual(byEvent(left, NOW).map((r) => [r.state, r.sw]), [["Nothing to pay out", null]]);
  assert.equal(olderWords([{ sw: "bank" }, { sw: "bank" }]), "Show 2 older, all paid");
  assert.equal(olderWords([{ sw: "bank" }, { sw: null }]), "Show 2 older");
  assert.equal(olderWords([]), "");
});

test("payouts: one ask's payouts are one row; each state's words", () => {
  const m = money({
    payouts: [
      po({ id: "a", eventTitle: "Roast Battle", amountPaise: 4_391_200, askedAt: iso("2026-11-15T10:00"), at: iso("2026-11-17T10:00"), utr: "331560047392" }),
      po({ id: "b", eventTitle: "Open Mic Night", amountPaise: 897_000, askedAt: iso("2026-11-15T10:00"), at: iso("2026-11-17T10:00"), utr: "331560047392" }),
      po({ id: "c", status: "requested", amountPaise: 1_106_300, askedAt: iso("2026-12-23T09:00"), utr: null }),
      po({ id: "d", status: "cancelled", amountPaise: 500, askedAt: iso("2026-11-20T10:00"), at: iso("2026-12-01T10:00"), reason: "Account closed", utr: null }),
    ],
  });
  assert.deepEqual(payouts(m, NOW).map((p) => [p.amount, p.from, p.state, p.sub, p.sw]), [
    ["₹11,063", "Late Night Laughs", "Asked today, on its way to HDFC Bank ••4821", "UTR once it’s sent", "asked"],
    ["₹5", "Late Night Laughs", "Cancelled Tue 1 Dec", "Account closed", null],
    ["₹52,882", "Roast Battle and Open Mic Night", "Sent Tue 17 Nov to HDFC Bank ••4821", "UTR 331560047392", "bank"],
  ]);
});

test("plans: worked from FEE_PLANS", () => {
  assert.deepEqual(plans("5+0"), [
    { id: "3+2", label: "3% from buyers, 2% from you", note: "On ₹1,200: buyers pay ₹1,236, you keep ₹1,176", mine: false },
    { id: "5+0", label: "5% from buyers, 0% from you", note: "On ₹1,200: buyers pay ₹1,260, you keep ₹1,200", mine: true },
  ]);
});

test("weekly: the last 8 weeks, left out when all 0", () => {
  const weeks = Array.from({ length: 12 }, (_, i) => ({ from: `2026-10-${String(i + 1).padStart(2, "0")}`, earningsPaise: i < 4 ? 0 : 100 }));
  const stats = { weeks } as HostStats;
  const w = weekly(stats)!;
  assert.equal(w.first, "Week of 5 Oct");
  assert.equal(w.mid, "9 Oct");
  assert.equal(w.label, "Earned a week over the last 8 weeks, ₹8 in all");
  assert.equal(w.bars.split("M").length - 1, 8);
  assert.equal(weekly({ weeks: weeks.map((x) => ({ ...x, earningsPaise: 0 })) } as HostStats), null);
});

test("bankForm: the first problem, then the submit pill's words", () => {
  const f = { holder: "Punchline Comedy LLP", account: "9180 2004 5671234", again: "918020045671234", ifsc: "hdfc0001234", upi: "" };
  const says = (o: Partial<typeof f>, kind: "bank" | "upi" = "bank") => bankForm(kind, { ...f, ...o }, false).says;
  // A fresh form: nothing typed is no problem yet, and the pill is off.
  const fresh = bankForm("bank", { holder: "", account: "", again: "", ifsc: "", upi: "" }, false);
  assert.deepEqual([fresh.ok, fresh.warn, fresh.label], [false, false, "Add"]);
  // Everything but the holder: no problem shown, still off.
  assert.deepEqual([bankForm("bank", { ...f, holder: "" }, false).ok, bankForm("bank", { ...f, holder: "" }, false).warn], [false, false]);
  assert.equal(says({ upi: "punchline@okaxis", holder: "P" }, "upi"), "Add the name the bank has.");
  assert.equal(bankForm("upi", { ...f, upi: "punchline@okaxis", holder: "P" }, false).ok, false);
  assert.equal(says({ holder: " P " }), "Add the name the bank has.");
  assert.equal(says({ account: "12345" }), "An account number is 9 to 18 digits.");
  assert.equal(says({ again: "918020045671235" }), "The two account numbers don’t match.");
  assert.equal(says({ ifsc: "HDFC123" }), "An IFSC is 11 characters, like HDFC0001234.");
  assert.equal(says({ upi: "punchline" }, "upi"), "A UPI ID reads like name@bank.");
  const ok = bankForm("bank", f, false);
  assert.deepEqual([ok.ok, ok.warn, ok.says, ok.bank, ok.label], [true, false, "Orbit checks it within 72 hours, and payouts wait till then. Every Admin gets an email.", "HDFC Bank", "Add HDFC ••1234"]);
  assert.deepEqual(ok.input, { holder: "Punchline Comedy LLP", account: "918020045671234", ifsc: "HDFC0001234" });
  assert.equal(bankForm("bank", f, true).label, "Replace with HDFC ••1234");
  assert.deepEqual([bankForm("bank", { ...f, again: "" }, true).ok, bankForm("bank", { ...f, again: "" }, true).label], [false, "Replace"]);
  const upi = bankForm("upi", { ...f, holder: "", upi: " punchline@okaxis " }, false);
  assert.deepEqual([upi.ok, upi.label, upi.input], [true, "Add UPI · okaxis", { upi: "punchline@okaxis" }]);
  assert.equal(bankForm("upi", { ...f, upi: "" }, false).ok, false);
});

test("the agreement: owner or not, current or not, code sent or not", () => {
  const open = { current: false, owner: true, version: 1, signed: null, paper };
  assert.equal(agreementView(open), "sign");
  assert.deepEqual(agreementRows(open, "Punchline", null), [["Signing as", "Owner, Punchline"]]);
  assert.equal(agreementView({ ...open, owner: false, paper: null }), "waiting");
  assert.deepEqual(agreementRows({ ...open, owner: false, paper: null }, "Punchline", null), []);
  assert.equal(agreementView(signedAg), "signed");
  assert.deepEqual(agreementRows(signedAg, "Punchline", "Sana Rao"), [["Signed by", "Sana Rao, Owner"], ["On", "Fri 11 Dec, 4:22 PM"]]);
  assert.deepEqual(agreementRows({ ...signedAg, owner: false }, "Punchline", null), [["On", "Fri 11 Dec, 4:22 PM"]]);
  assert.equal(signedLine(signedAg), "Signed version 1 on Fri 11 Dec.");
  assert.deepEqual(signStep("S", "", false), { label: "Get the code", ready: false });
  assert.deepEqual(signStep("Sana Rao", "", false), { label: "Get the code", ready: true });
  assert.deepEqual(signStep("Sana Rao", "48291", true), { label: "Sign", ready: false });
  assert.deepEqual(signStep("Sana Rao", "482913", true), { label: "Sign", ready: true });
  assert.deepEqual(signStep(" S ", "482913", true), { label: "Sign", ready: false });
  assert.equal(shownVersion({ ...signedAg, version: 2 }), 1);
  assert.equal(shownVersion({ ...signedAg, current: false, version: 2, paper }), 2);
});

test("signedOf: this host's signed agreement, the newest first", () => {
  const p = (o: Partial<Paper>): Paper => ({
    id: "p", slug: "host-agreement", audience: "host", title: "Host agreement", version: 1, host: { id: "h1", name: "Punchline" }, body: "",
    requestedAt: iso("2026-12-01T10:00"), signedAt: iso("2026-12-11T16:22"), typedName: "Sana Rao", ...o,
  });
  const papers = [
    p({ id: "open", version: 2, signedAt: null }),
    p({ id: "other", host: { id: "h2", name: "Kickoff" } }),
    p({ id: "nda", slug: "staff-nda", host: null }),
    p({ id: "v1" }),
    p({ id: "v0", version: 0 }),
  ];
  assert.equal(signedOf(papers, "h1")?.id, "v1");
  assert.equal(signedOf(papers, "h3"), null);
});

// ---------- Take 20: a cancel's (or a date change's) charge, B50 + EVENT17 ----------
// Sunday Jam is cancelled: its buyers got ₹3,761.10 back, and Orbit's fee on those refunds, ₹179.10, is off its earnings.
// "covered": it came off Late Night Laughs' ready money; "owes": that was asked already, so it comes off what opens next.
const jam = ev({
  eventId: "jam", eventTitle: "Sunday Jam", salesPaise: 376_110, refundedPaise: 376_110, chargePaise: 17_910, cancelledAs: "host",
  earningsPaise: -17_910, availablePaise: 0, endsAt: iso("2026-12-20T23:00"), opensAt: iso("2026-12-23T23:00"),
});
const take20 = (c: "none" | "covered" | "owes") =>
  money({
    readyPaise: c === "none" ? 1_106_300 : c === "covered" ? 1_088_390 : 0,
    ...(c === "none" ? {} : { heldPaise: c === "covered" ? 17_910 : 0, owesPaise: c === "owes" ? 17_910 : 0 }),
    events: [
      ...(c === "none" ? [] : [jam]),
      ev({
        salesPaise: 1_200_000, refundedPaise: 93_700, earningsPaise: 1_106_300, requestedPaise: c === "owes" ? 1_106_300 : 0,
        availablePaise: c === "none" ? 1_106_300 : c === "covered" ? 1_088_390 : 0,
      }),
      ev({ eventId: "e2", eventTitle: "Open Mic Night", salesPaise: 946_900, commissionPaise: 20_000, earningsPaise: 926_900, availablePaise: 926_900, endsAt: iso("2026-12-23T23:00"), opensAt: iso("2026-12-26T23:00") }),
      ev({ eventId: "e3", eventTitle: "Roast Battle", salesPaise: 4_391_200, earningsPaise: 4_391_200, paidOutPaise: 4_391_200, endsAt: iso("2026-11-14T23:00"), opensAt: iso("2026-11-17T23:00") }),
    ],
    payouts: c === "owes" ? [po({ status: "requested", amountPaise: 1_106_300, askedAt: iso("2026-12-23T09:00") })] : [],
  });
// "−₹179.10" → -17910.
const paise = (v: string) => (v.startsWith("−") ? -1 : 1) * Math.round(Number(v.replace(/[^\d.]/g, "")) * 100);

test("Take 20 statement: sales less the minus rows is the earnings, and earnings less paid out is Available, in all three", () => {
  for (const c of ["none", "covered", "owes"] as const) {
    const l = statement(take20(c));
    const v = (label: string) => paise(l.find((x) => x.label === label)?.value ?? "₹0");
    const minusRows = l.filter((x) => x.minus && x.label !== "Paid out").reduce((s, x) => s + paise(x.value), 0);
    assert.equal(v("Ticket sales") + minusRows, v("Your earnings"), c);
    assert.equal(v("Your earnings") + v("Paid out"), v("Available"), c);
    // The split's parts (less what's owed) add up to Available too.
    const s = split(take20(c));
    assert.equal(s.parts.filter((p) => p.key !== "bank" && p.key !== "owe").reduce((t, p) => t + p.paise, 0) - s.owes, v("Available"), c);
  }
  const fee = (c: "none" | "covered" | "owes") => statement(take20(c)).find((x) => x.label === "Fee on cancel or date-change refunds");
  assert.equal(fee("none"), undefined);
  assert.deepEqual([fee("covered")!.value, fee("covered")!.note], ["−₹179.10", "Sunday Jam"]);
  const labels = statement(take20("covered")).map((x) => x.label);
  assert.equal(labels.indexOf("Fee on cancel or date-change refunds"), labels.indexOf("Refunded") + 1);
  const avail = (c: "none" | "covered" | "owes") => statement(take20(c)).find((x) => x.label === "Available")!;
  assert.deepEqual([avail("none").value, avail("none").note], ["₹20,332", "₹11,063 ready, ₹9,269 opens after each event"]);
  assert.deepEqual([avail("covered").value, avail("covered").note], ["₹20,152.90", "₹10,883.90 ready, ₹9,269 opens after each event"]);
  assert.deepEqual([avail("owes").value, avail("owes").note], ["₹20,152.90", "₹11,063 asked, ₹9,269 opens after each event, less ₹179.10 you owe"]);
  // Three or more charged events are counted, not named.
  const three = money({ events: [jam, { ...jam, eventId: "j2" }, { ...jam, eventId: "j3" }] });
  assert.equal(statement(three).find((x) => x.label === "Fee on cancel or date-change refunds")!.note, "3 events");
});

test("Take 20 split: You owe Orbit is a part with the owe swatch, its amount below 0", () => {
  assert.equal(split(take20("covered")).parts.some((p) => p.key === "owe"), false);
  const s = split(take20("owes"));
  assert.deepEqual(s.parts.at(-1), { key: "owe", paise: 17_910, amount: "−₹179.10", label: "You owe Orbit" });
  assert.equal(s.label, "₹43,912 in your bank, ₹11,063 asked, on its way, ₹9,269 opens after each event, −₹179.10 you owe Orbit");
});

test("Take 20 hero: owes, covered (its line and the confirm's from), and as before with no charge", () => {
  const o = hero(take20("owes"), false, NOW);
  assert.deepEqual(o, { amount: "−₹179.10", line: "You owe Orbit · comes off what opens Sat 26 Dec", owe: true, ask: null });
  const nothingNext = money({ owesPaise: 17_910, events: [jam] });
  assert.equal(hero(nothingNext, false, NOW).line, "You owe Orbit · comes off what you earn next");
  const c = hero(take20("covered"), false, NOW);
  assert.equal(c.amount, "₹10,883.90");
  assert.equal(c.line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
  assert.equal(c.ask!.from, "Late Night Laughs, Fri 18 Dec, less ₹179.10 for Sunday Jam. Orbit pays by bank transfer and sends you the UTR.");
  assert.equal(c.owe, undefined);
  // Two charged events: "for 2 events".
  const two = take20("covered");
  two.events.push({ ...jam, eventId: "j2", eventTitle: "Jam Two" });
  two.heldPaise = 35_820;
  assert.equal(hero(two, false, NOW).line, "Ready to ask, less ₹358.20 for 2 events, to HDFC Bank ••4821");
  assert.equal(hero(take20("none"), false, NOW).line, "Ready to ask, to HDFC Bank ••4821");
});

test("Take 20 byEvent: the charged event first, the held part, less on the next to open", () => {
  const rows = (c: "none" | "covered" | "owes") => byEvent(take20(c), NOW).map((r) => `${r.title} · ${r.earned} · ${r.state} · ${r.sw}`);
  assert.deepEqual(rows("covered"), [
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Late Night Laughs · ₹11,063 · Ready, less ₹179.10 · ready",
    "Open Mic Night · ₹9,269 · Opens Sat 26 Dec · later",
    "Roast Battle · ₹43,912 · In your bank · bank",
  ]);
  assert.deepEqual(rows("owes").slice(0, 3), [
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Late Night Laughs · ₹11,063 · Asked today · asked",
    "Open Mic Night · ₹9,269 · Opens Sat 26 Dec, less ₹179.10 · later",
  ]);
  // Cancelled by Orbit staff, and a date move's refunds on an event that wasn't cancelled.
  const by = (o: Partial<HostEventMoney>) => byEvent(money({ events: [{ ...jam, ...o }] }), NOW)[0].state;
  assert.equal(by({ cancelledAs: "orbit" }), "Cancelled by Orbit · Orbit’s fee");
  assert.equal(by({ cancelledAs: null }), "Refunds after a date or place change · Orbit’s fee");
  // A date move's charge on an event still above 0 is just its money, less the charge.
  const moved = byEvent(money({ events: [ev({ chargePaise: 995, earningsPaise: 50_000, availablePaise: 50_000, opensAt: iso("2026-12-26T23:00") })] }), NOW);
  assert.deepEqual(moved.map((r) => [r.earned, r.state]), [["₹500", "Opens Sat 26 Dec"]]);
  assert.equal(statement(money({ events: [ev({ chargePaise: 995, earningsPaise: 50_000 })] })).find((x) => x.label === "Fee on cancel or date-change refunds")!.value, "−₹9.95");
});

test("Take 20 with an older API: no heldPaise or owesPaise is nothing held and nothing owed", () => {
  const old = take20("none");
  assert.equal("heldPaise" in old || "owesPaise" in old, false);
  assert.equal(hero(old, false, NOW).line, "Ready to ask, to HDFC Bank ••4821");
  assert.equal(split(old).parts.some((p) => p.key === "owe"), false);
  // An event's own refunds after nothing was held still read as before.
  const left = money({ events: [ev({ earningsPaise: 100, availablePaise: 0, opensAt: iso("2026-12-01T10:00") })] });
  assert.equal(byEvent(left, NOW)[0].state, "Nothing to pay out");
  assert.equal(statement(old).find((x) => x.label === "Available")!.note, "₹11,063 ready, ₹9,269 opens after each event");
});

// ---------- The hold is for good (the API's host.ts and booksOf, as its payments test has them) ----------
// What GET /hosts/:id/money sends for these events, worked out as the API does: a charge below 0 is owed, the money of
// due events covers it, and the hold comes off the due events, those with an ask open first, then free ones newest first.
type Raw = { id: string; title: string; earnings: number; paid?: number; asked?: number; charge?: number; ends: string };
const WAIT = 3 * 24 * 3600_000;
function fromApi(raws: Raw[], payoutsList: HostPayout[] = []): HostMoney {
  const rows = raws.map((r) => ({ ...r, paid: r.paid ?? 0, asked: r.asked ?? 0, charge: r.charge ?? 0, end: ist(r.ends), raw: r.earnings - (r.paid ?? 0) - (r.asked ?? 0) }));
  let owed = 0, cover = 0;
  for (const e of rows) if (e.raw < 0) owed += Math.min(e.charge, -e.raw); else if (e.end + WAIT <= NOW) cover += e.raw;
  let hold = Math.min(owed, cover), held = 0, ready = 0;
  const shown = new Map<string, number>();
  for (const e of rows.filter((e) => e.end + WAIT <= NOW).sort((x, y) => Number(x.asked === 0) - Number(y.asked === 0) || y.end - x.end)) {
    const take = Math.min(hold, Math.max(0, e.raw));
    hold -= take;
    if (e.asked === 0) [held, ready] = [held + take, ready + Math.max(0, e.raw) - take];
    shown.set(e.id, Math.max(0, e.raw) - take);
  }
  return money({
    readyPaise: ready, heldPaise: held, owesPaise: Math.max(0, owed - cover), payouts: payoutsList,
    events: rows.map((e) => ev({
      eventId: e.id, eventTitle: e.title, earningsPaise: e.earnings, paidOutPaise: e.paid, requestedPaise: e.asked, chargePaise: e.charge,
      cancelledAs: e.charge && e.earnings <= 0 ? "host" : null, availablePaise: shown.get(e.id) ?? Math.max(0, e.raw),
      endsAt: new Date(e.end).toISOString(), opensAt: new Date(e.end + WAIT).toISOString(),
    })),
  });
}
const sj: Raw = { id: "jam", title: "Sunday Jam", earnings: -17_910, charge: 17_910, ends: "2026-12-20T10:00" };
const lnl = (o: Partial<Raw> = {}): Raw => ({ id: "A", title: "Late Night Laughs", earnings: 1_000_000, ends: "2026-12-04T23:00", ...o });
const paidA = [po({ eventId: "A", amountPaise: 982_090, askedAt: iso("2026-12-21T09:00"), at: iso("2026-12-22T09:00") })];
const rowsOf = (m: HostMoney) => byEvent(m, NOW).map((r) => `${r.title} · ${r.earned} · ${r.state} · ${r.sw}`);

test("hold for good: after the covered ask is paid, nothing reads less and Laughs is in the bank", () => {
  const m = fromApi([sj, lnl({ paid: 982_090 })], paidA);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [0, 17_910, 0]); // as the API's test: [0, held, 0]
  assert.equal(newHold(m, NOW).paise, 0);
  assert.equal(hero(m, false, NOW).line, "Nothing to ask yet");
  // Not pinned any more: the charged event sorts by date, no swatch.
  assert.deepEqual(rowsOf(m), ["Late Night Laughs · ₹10,000 · In your bank, Tue 22 Dec · bank", "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · null"]);
});

test("hold for good: the next event to open moves the old hold onto it, and the host loses nothing new", () => {
  const m = fromApi([sj, lnl({ paid: 982_090 }), { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], paidA);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [500_000, 17_910, 0]);
  const h = hero(m, false, NOW);
  assert.equal(h.line, "Ready to ask, to HDFC Bank ••4821");
  assert.equal(h.ask!.from, "From 2 events. Orbit pays by bank transfer and sends you the UTR.");
  assert.equal(rowsOf(m).some((r) => r.includes("less")), false);
});

test("hold for good: a new hold across two ready events swallows the newer one", () => {
  const m = fromApi([sj, lnl(), { id: "B", title: "Small Gig", earnings: 10_000, ends: "2026-12-19T23:00" }]);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [992_090, 17_910, 0]);
  assert.deepEqual([...newHold(m, NOW).per], [["B", 10_000], ["A", 7_910]]);
  const h = hero(m, false, NOW);
  assert.equal(h.line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
  assert.deepEqual([h.ask!.title, h.ask!.from], [
    "Ask for ₹9,920.90 to HDFC Bank ••4821?",
    "From 2 events, less ₹179.10 for Sunday Jam. Orbit pays by bank transfer and sends you the UTR.",
  ]);
  assert.deepEqual(rowsOf(m), [
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Small Gig · ₹100 · Held for Sunday Jam · null",
    "Late Night Laughs · ₹10,000 · Ready, less ₹79.10 · ready",
  ]);
});

test("hold for good: held and owed together, the hero owes and no row reads Ready, less; owed capped at the next event's money", () => {
  // A second cancel after the paid one (the API's test: held and owes both 6,000), a small event still to open.
  const m = fromApi([sj, { ...sj, id: "j2", title: "Jam Two", ends: "2026-12-21T10:00" }, lnl({ paid: 982_090 }), { id: "N", title: "Next Up", earnings: 5_000, ends: "2026-12-24T23:00" }], paidA);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [0, 17_910, 17_910]);
  assert.deepEqual(hero(m, false, NOW), { amount: "−₹179.10", line: "You owe Orbit · comes off what opens Sun 27 Dec", owe: true, ask: null });
  assert.deepEqual(rowsOf(m), [
    // The new debt is the newer cancel's; Sunday Jam's was covered by the paid ask, so it's settled, by its date.
    "Jam Two · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Next Up · ₹50 · Opens Sun 27 Dec, less ₹50 · later",
    "Late Night Laughs · ₹10,000 · In your bank, Tue 22 Dec · bank",
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · null",
  ]);
  // A new hold that swallows a small event while still owing: Held for 2 events.
  const both = fromApi([sj, { ...sj, id: "j2", title: "Jam Two" }, { id: "S", title: "Small Gig", earnings: 10_000, ends: "2026-12-19T23:00" }]);
  assert.deepEqual([both.readyPaise, both.heldPaise, both.owesPaise], [0, 10_000, 25_820]);
  assert.equal(hero(both, false, NOW).amount, "−₹258.20");
  assert.equal(rowsOf(both).find((r) => r.startsWith("Small Gig")), "Small Gig · ₹100 · Held for 2 events · null");
});

test("hold for good: a charged event still above 0 isn't named in for …", () => {
  const m = fromApi([sj, lnl(), { id: "M", title: "Moved Gig", earnings: 50_000, charge: 995, ends: "2026-12-26T23:00" }]);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
});

// ---------- A hold already inside an earlier ask isn't said again (the reviewer's sequences) ----------
test("hold for good: a second cancel while the next event is ready says only the new one", () => {
  // Sunday Jam covered by Laughs' paid ask; Open Mic opened after that ask; then Jam Two is cancelled.
  const m = fromApi([sj, { ...sj, id: "j2", title: "Jam Two", ends: "2026-12-21T10:00" }, lnl({ paid: 982_090 }), { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], paidA);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [482_090, 35_820, 0]);
  assert.equal(newHold(m, NOW).paise, 17_910);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, less ₹179.10 for Jam Two, to HDFC Bank ••4821");
  assert.deepEqual(rowsOf(m), [
    "Jam Two · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Open Mic · ₹5,000 · Ready, less ₹179.10 · ready",
    "Late Night Laughs · ₹10,000 · Ready to ask · ready",
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · null",
  ]);
});

test("hold for good: swallowed, then the ask is paid, then the next event opens: nothing reads less", () => {
  // Small Gig was open at the ask, swallowed by the hold, so the ask paid Laughs only.
  const gig: Raw = { id: "S", title: "Small Gig", earnings: 10_000, ends: "2026-12-10T23:00" };
  const paid = fromApi([sj, lnl({ paid: 992_090 }), gig], [po({ eventId: "A", amountPaise: 992_090, askedAt: iso("2026-12-21T09:00"), at: iso("2026-12-22T09:00") })]);
  assert.deepEqual([paid.readyPaise, paid.heldPaise, paid.owesPaise], [0, 17_910, 0]);
  assert.equal(byEvent(paid, NOW).find((r) => r.title === "Small Gig")!.state, "Held for Sunday Jam");
  const m = fromApi([sj, lnl({ paid: 992_090 }), gig, { id: "C", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], paid.payouts);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [500_000, 17_910, 0]);
  assert.equal(newHold(m, NOW).paise, 0);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, to HDFC Bank ••4821");
  assert.equal(hero(m, false, NOW).ask!.from, "From 3 events. Orbit pays by bank transfer and sends you the UTR.");
  assert.equal(rowsOf(m).some((r) => r.includes("less") || r.includes("Held")), false);
});

test("hold for good: a late refund on the paid event that carried the hold is owed, then newly taken", () => {
  const owing = fromApi([sj, lnl({ earnings: 995_000, paid: 982_090 })], paidA);
  assert.deepEqual([owing.readyPaise, owing.heldPaise, owing.owesPaise], [0, 12_910, 5_000]);
  assert.equal(hero(owing, false, NOW).amount, "−₹50");
  const m = fromApi([sj, lnl({ earnings: 995_000, paid: 982_090 }), { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], paidA);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [495_000, 17_910, 0]);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, less ₹50 for Sunday Jam, to HDFC Bank ••4821");
});

test("hold for good, known: after an ask for less than ready, a new hold isn't said (the amounts stay right)", () => {
  // ponytail in newHold: ₹179.10 is newly taken here, but the half left by the partial ask looks like an old hold.
  const m = fromApi([sj, lnl({ paid: 500_000 })], [po({ eventId: "A", amountPaise: 500_000, askedAt: iso("2026-12-21T09:00"), at: iso("2026-12-22T09:00") })]);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [482_090, 17_910, 0]);
  const h = hero(m, false, NOW);
  assert.deepEqual([h.amount, h.line], ["₹4,820.90", "Ready to ask, to HDFC Bank ••4821"]);
  // Never "All of" while something is held.
  assert.equal(h.ask!.from, "Late Night Laughs, Fri 4 Dec. Orbit pays by bank transfer and sends you the UTR.");
});

test("charged events keep an open ask's or a payout's state; a date move's charge that's still owed has the owe ring", () => {
  const one = (o: Partial<HostEventMoney>, ps: HostPayout[] = []) => byEvent(money({ events: [{ ...jam, ...o }], payouts: ps }), NOW)[0].state;
  assert.equal(one({ requestedPaise: 100 }, [po({ eventId: "jam", status: "requested", askedAt: iso("2026-12-23T09:00") })]), "Asked today");
  assert.equal(one({ paidOutPaise: 100, opensAt: iso("2026-12-01T10:00") }, [po({ eventId: "jam", at: iso("2026-12-22T09:00") })]), "In your bank, Tue 22 Dec");
  // Moved Gig: paid ₹500, then the move's refunds took it to ₹480 (₹9.95 of it Orbit's fee); Open Mic opened since.
  const m = fromApi(
    [{ id: "M", title: "Moved Gig", earnings: 48_000, paid: 50_000, charge: 995, ends: "2026-12-04T23:00" }, { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }],
    [po({ eventId: "M", amountPaise: 50_000, askedAt: iso("2026-12-21T09:00"), at: iso("2026-12-22T09:00") })],
  );
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [499_005, 995, 0]);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, less ₹9.95 for Moved Gig, to HDFC Bank ••4821");
  assert.deepEqual(rowsOf(m), ["Moved Gig · ₹480 · In your bank, Tue 22 Dec · owe", "Open Mic · ₹5,000 · Ready, less ₹9.95 · ready"]);
});

// ---------- Early payouts and cancelled asks don't hide a new hold ----------
const bash = (o: Partial<Raw> = {}): Raw => ({ id: "X", title: "New Year Bash", earnings: 800_000, paid: 800_000, ends: "2027-01-01T23:00", ...o });
const early = po({ id: "x1", eventId: "X", eventTitle: "New Year Bash", amountPaise: 800_000, askedAt: iso("2026-12-22T09:00"), at: iso("2026-12-22T15:00") });

test("staff paying an event early isn't the host's ask: a new hold is still said, and the paid event is in the bank", () => {
  const m = fromApi([sj, lnl(), bash()], [early]);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [982_090, 17_910, 0]);
  assert.equal(newHold(m, NOW).paise, 17_910);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
  assert.deepEqual(rowsOf(m), [
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Late Night Laughs · ₹10,000 · Ready, less ₹179.10 · ready",
    "New Year Bash · ₹8,000 · In your bank, Tue 22 Dec · bank",
  ]);
});

test("an early-paid event then cancelled reads In your bank, not Opens", () => {
  const m = fromApi([bash({ earnings: -17_910, charge: 17_910 })], [early]);
  assert.equal(m.owesPaise, 17_910);
  assert.deepEqual(rowsOf(m), ["New Year Bash · −₹179.10 · In your bank, Tue 22 Dec · owe"]);
});

test("an ask cancelled at or after the last ask frees its event: a new hold on it is said", () => {
  // One ask took Laughs and Open Mic; Laughs' payout was cancelled (its at stays its askedAt); then Sunday Jam.
  const asked = iso("2026-12-21T09:00");
  const m = fromApi([sj, lnl(), { id: "B", title: "Open Mic", earnings: 500_000, paid: 500_000, ends: "2026-12-10T23:00" }], [
    po({ eventId: "B", eventTitle: "Open Mic", amountPaise: 500_000, askedAt: asked, at: iso("2026-12-22T09:00") }),
    po({ id: "o2", eventId: "A", amountPaise: 1_000_000, status: "cancelled", askedAt: asked, at: asked }),
  ]);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [982_090, 17_910, 0]);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
  assert.equal(byEvent(m, NOW).find((r) => r.title === "Late Night Laughs")!.state, "Ready, less ₹179.10");
});

test("an ask cancelled before the last ask doesn't count as freed: no over-report", () => {
  // Small Gig's own ask was cancelled on the 20th; the full ask on the 21st left it swallowed by the hold; Open Mic opened since.
  const gig: Raw = { id: "S", title: "Small Gig", earnings: 10_000, ends: "2026-12-10T23:00" };
  const ps = [
    po({ eventId: "A", amountPaise: 992_090, askedAt: iso("2026-12-21T09:00"), at: iso("2026-12-22T09:00") }),
    po({ id: "o2", eventId: "S", eventTitle: "Small Gig", amountPaise: 10_000, status: "cancelled", askedAt: iso("2026-12-19T09:00"), at: iso("2026-12-20T09:00") }),
  ];
  const m = fromApi([sj, lnl({ paid: 992_090 }), gig, { id: "C", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], ps);
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [500_000, 17_910, 0]);
  assert.equal(newHold(m, NOW).paise, 0);
  assert.equal(hero(m, false, NOW).line, "Ready to ask, to HDFC Bank ••4821");
});

// ---------- API29: the API says what an ask now newly holds, and each ask's payout what it held ----------
const said = (m: HostMoney, newHeldPaise: number, heldFor: string[]): HostMoney => ({ ...m, newHeldPaise, heldFor });

test("API29 hero and confirm: the API's newHeldPaise for heldFor's events; what the guess missed or misnamed; nothing new, nothing said", () => {
  const c = hero(said(take20("covered"), 17_910, ["jam"]), false, NOW);
  assert.equal(c.line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
  assert.equal(c.ask!.from, "Late Night Laughs, Fri 18 Dec, less ₹179.10 for Sunday Jam. Orbit pays by bank transfer and sends you the UTR.");
  // After an ask for less than ready, the guess (an older API) says nothing new; the API says it, and where it came off.
  const part = fromApi([sj, lnl({ paid: 500_000 })], [po({ eventId: "A", amountPaise: 500_000, askedAt: iso("2026-12-21T09:00"), at: iso("2026-12-22T09:00") })]);
  assert.equal(hero(part, false, NOW).line, "Ready to ask, to HDFC Bank ••4821");
  const h = hero(said(part, 17_910, ["jam"]), false, NOW);
  assert.deepEqual([h.amount, h.line, h.ask!.from], [
    "₹4,820.90", "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821",
    "Late Night Laughs, Fri 4 Dec, less ₹179.10 for Sunday Jam. Orbit pays by bank transfer and sends you the UTR.",
  ]);
  assert.deepEqual(rowsOf(said(part, 17_910, ["jam"])), ["Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · owe", "Late Night Laughs · ₹10,000 · Ready, less ₹179.10 · ready"]);
  // N3: Jam Two, cancelled after Sunday Jam's hold was asked, ended first. The guess names Sunday Jam (the newer end);
  // the API names Jam Two, and only it has the owe ring.
  const j2: Raw = { ...sj, id: "j2", title: "Jam Two", ends: "2026-12-10T10:00" };
  const n3 = fromApi([sj, j2, lnl({ paid: 982_090 }), { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], paidA);
  assert.equal(hero(n3, false, NOW).line, "Ready to ask, less ₹179.10 for Sunday Jam, to HDFC Bank ••4821");
  assert.equal(hero(said(n3, 17_910, ["j2"]), false, NOW).line, "Ready to ask, less ₹179.10 for Jam Two, to HDFC Bank ••4821");
  assert.deepEqual(rowsOf(said(n3, 17_910, ["j2"])), [
    "Jam Two · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Open Mic · ₹5,000 · Ready, less ₹179.10 · ready",
    "Late Night Laughs · ₹10,000 · Ready to ask · ready",
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · null",
  ]);
  // Two events: "for 2 events".
  const two = fromApi([sj, { ...sj, id: "j2", title: "Jam Two" }, lnl()]);
  assert.equal(hero(said(two, 35_820, ["jam", "j2"]), false, NOW).line, "Ready to ask, less ₹358.20 for 2 events, to HDFC Bank ••4821");
  // Nothing new though ₹179.10 stays held: no "less", never "All of".
  const kept = said(fromApi([sj, lnl({ paid: 982_090 }), { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }], paidA), 0, []);
  assert.deepEqual([hero(kept, false, NOW).line, hero(kept, false, NOW).ask!.from], ["Ready to ask, to HDFC Bank ••4821", "From 2 events. Orbit pays by bank transfer and sends you the UTR."]);
  assert.equal(rowsOf(kept).some((r) => r.includes("less")), false);
  // Newly held on an event with an ask open: none of it came off what's ready, so the words don't say it.
  const onAsked = said(fromApi([sj, lnl({ asked: 500_000 }), { id: "B", title: "Open Mic", earnings: 500_000, ends: "2026-12-19T23:00" }]), 17_910, ["jam"]);
  assert.deepEqual([onAsked.readyPaise, onAsked.heldPaise], [500_000, 0]);
  assert.deepEqual([hero(onAsked, false, NOW).line, hero(onAsked, false, NOW).ask!.from], ["Ready to ask, to HDFC Bank ••4821", "All of Open Mic, Sat 19 Dec. Orbit pays by bank transfer and sends you the UTR."]);
});

test("API29 byEvent: newHeldPaise spread over the free due events newest first, each up to what's held on it", () => {
  const m = said(fromApi([sj, lnl(), { id: "B", title: "Small Gig", earnings: 10_000, ends: "2026-12-19T23:00" }]), 17_910, ["jam"]);
  assert.deepEqual([...newHold(m, NOW).per], [["B", 10_000], ["A", 7_910]]);
  assert.deepEqual(rowsOf(m), [
    "Sunday Jam · −₹179.10 · Cancelled · Orbit’s fee · owe",
    "Small Gig · ₹100 · Held for Sunday Jam · null",
    "Late Night Laughs · ₹10,000 · Ready, less ₹79.10 · ready",
  ]);
});

test("API29 payouts: an ask that held something back says so in its row, for its event or events; asks without it as before", () => {
  const m = money({
    events: [jam, { ...jam, eventId: "j2", eventTitle: "Jam Two" }],
    payouts: [
      po({ id: "a", status: "requested", amountPaise: 1_088_390, askedAt: iso("2026-12-23T09:00"), utr: null, heldPaise: 17_910, heldFor: ["jam"] }),
      po({ id: "b", eventId: "e2", eventTitle: "Open Mic Night", status: "requested", amountPaise: 100, askedAt: iso("2026-12-23T09:00"), utr: null }),
      po({ id: "c", eventTitle: "Roast Battle", askedAt: iso("2026-12-20T10:00"), at: iso("2026-12-21T10:00"), heldPaise: 35_820, heldFor: ["jam", "j2"] }),
      po({ id: "d", eventId: null, eventTitle: null, askedAt: iso("2026-12-10T10:00"), at: iso("2026-12-11T10:00"), utr: "UTR0000001", heldPaise: 6_000, heldFor: ["jam"] }),
      po({ id: "e", askedAt: iso("2026-12-01T10:00"), at: iso("2026-12-02T10:00"), utr: "UTR0000002" }),
      po({ id: "f", status: "cancelled", askedAt: iso("2026-11-30T10:00"), at: iso("2026-12-01T10:00"), utr: null, heldPaise: 17_910, heldFor: ["jam"] }),
    ],
  });
  assert.deepEqual(payouts(m, NOW).map((p) => [p.amount, p.from]), [
    ["₹10,884.90", "Late Night Laughs and Open Mic Night, less ₹179.10 for Sunday Jam"],
    ["₹1", "Roast Battle, less ₹358.20 for 2 events"],
    ["₹1", "Less ₹60 for Sunday Jam"],
    ["₹1", "Late Night Laughs"],
    ["₹1", "Late Night Laughs"], // cancelled: it held nothing back
  ]);
  // An older API's payout, with neither field: as before.
  const old = { ...po({}), heldPaise: undefined, heldFor: undefined } as unknown as HostPayout;
  assert.equal(payouts(money({ events: [jam], payouts: [old] }), NOW)[0].from, "Late Night Laughs");
});
