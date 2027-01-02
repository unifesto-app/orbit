import assert from "node:assert/strict";
import { test } from "node:test";
import { Apply, applyFields, type OpeningCard, RESUME_MAX_BYTES } from "@orbit/contract";
import { byCity, factsLine, jumps, long, paragraphs, roleLine, titleIn } from "./app/(new)/_careers/rules.ts";
import { AWAY, BLANKS, type Blank, firstWrong, MAX_BYTES, PHONE, refused, SAYS, TOO_BIG } from "./app/(new)/_careers/says.ts";

const role = (title: string, place: string, x: Partial<OpeningCard> = {}): OpeningCard => ({ slug: title, title, team: "Community", place, kind: "intern", ...x });

test("roles are by city, A to Z both ways, and two spellings of a city are one", () => {
  const cities = byCity([role("B", "Pune"), role("Z", "Hyderabad, out in the city"), role("A", "pune, mostly from home"), role("C", "Remote in India"), role("D", "…")]);
  assert.deepEqual(cities.map((c) => [c.city, c.roles.map((r) => r.title)]), [["…", ["D"]], ["Hyderabad", ["Z"]], ["Pune", ["A", "B"]], ["Remote in India", ["C"]]]);
  assert.deepEqual(cities.map((c) => c.id), ["city-1", "hyderabad", "pune", "remote-in-india"]);
  assert.equal(jumps(cities.slice(0, 3)), false);
  assert.equal(jumps(cities), true);
});

test("a city said beside a role isn't said again", () => {
  assert.equal(titleIn("Venue Partnerships, Hyderabad", "Hyderabad"), "Venue Partnerships");
  assert.equal(titleIn("Venue Partnerships, Hyderabad", "Pune"), "Venue Partnerships, Hyderabad");
  assert.equal(titleIn(", Pune", "Pune"), ", Pune"); // nothing would be left
  assert.equal(roleLine(role("x", "Hyderabad, mostly from home"), "Hyderabad"), "Community, mostly from home. Internship");
  assert.equal(roleLine(role("x", "Pune", { kind: "part" }), "Pune"), "Community. Part-time");
  // A kind from a newer API than this page knows
  assert.equal(roleLine(role("x", "Pune", { kind: "new" as "part" }), "Pune"), "Community");
});

test("what it pays is said only when it's told", () => {
  assert.equal(factsLine({ team: "Partnerships", kind: "full", pay: "₹6 to 8 lakh a year" }), "Partnerships, Full-time. ₹6 to 8 lakh a year");
  assert.equal(factsLine({ team: "Partnerships", kind: "full" }), "Partnerships, Full-time");
});

test("staff's text is cut at its blank lines, and a long title is drawn smaller", () => {
  assert.deepEqual(paragraphs("One.\nStill one.\n\n \nTwo.\n\n"), ["One.\nStill one.", "Two."]);
  assert.equal(long("Venue Partnerships"), false);
  assert.equal(long("Venue Partnerships and Community Programmes Lead"), true);
  assert.equal(long("Telecommunications"), true); // too wide for a phone
});

test("the letter says the first wrong blank, in its own order", () => {
  const say = (bad: Partial<Record<Blank, boolean>>, size?: number) => firstWrong((b) => ({ ok: !bad[b], size: b === "resume" ? size : undefined }));
  assert.equal(say({}), undefined);
  assert.deepEqual(say({ agree: true, phone: true }), { blank: "phone" });
  assert.deepEqual(say({ agree: true }, MAX_BYTES + 1), { blank: "resume", says: TOO_BIG });
  assert.equal(say({}, MAX_BYTES), undefined);
  for (const b of BLANKS) assert.ok(SAYS[b].under.endsWith(".") && SAYS[b].send.endsWith("."), b);
});

// The letter keeps the contract's schemas off the browser, so what it checks by itself is held to them here.
test("the browser's own checks are the API's", () => {
  assert.equal(MAX_BYTES, RESUME_MAX_BYTES);
  const page = new RegExp(`^(?:${PHONE})$`, "v");
  for (const phone of ["+91 98765 43210", "9876543210", "98765-43210", "98765 ask Ishaan", "12345", "+", "1".repeat(20), "(040) 2345"])
    assert.equal(page.test(phone), Apply.safeParse({ name: "A", email: "a@b.co", phone }).success, phone);
});

// Each code is one that api/src/careers.ts answers with.
test("each refusal of the API's is said where it belongs", () => {
  assert.deepEqual(refused({ code: "notFound", error: "There's nothing here." }), { closed: true });
  assert.deepEqual(refused({ code: "notPdf", error: "x" }), { bad: { blank: "resume" } });
  assert.deepEqual(refused({ code: "tooBig", error: "x" }), { bad: { blank: "resume", says: TOO_BIG } });
  assert.deepEqual(refused({ code: "tooMany", error: "Too many applications from here. Try again in an hour." }), { why: "Too many applications from here. Try again in an hour." });
  assert.deepEqual(refused({ code: "unproven", error: "We couldn't check you’re a person. Try again." }), { why: "We couldn’t check you’re a person. Try again." });
  // call.ts's own two: no answer, and one that isn't ours
  assert.deepEqual(refused({ error: "Can't reach Orbit right now. Try again in a minute." }), { why: AWAY });
  assert.equal(refused({ error: "Something went wrong on our side. Try again in a minute." }).why, "Something went wrong on our side. Try again in a minute. What you typed is still here.");
});

test("a line break in the note counts once, as on the page", () => {
  const note = Array.from({ length: 20 }, () => "x".repeat(99)).join("\r\n"); // 1,980 letters and 19 breaks, each sent as two
  const fields = applyFields((k) => ({ name: "A", email: "a@b.co", note })[k]);
  assert.equal((fields.note as string).length, 1999);
  assert.equal(Apply.safeParse({ ...fields, note: `${fields.note}\nx` }).success, false);
  assert.equal(Apply.safeParse(fields).success, true);
});
