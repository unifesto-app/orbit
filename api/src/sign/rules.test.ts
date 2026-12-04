import { test } from "node:test";
import assert from "node:assert/strict";
import { askIssue, fill, isCurrent, istDay, notWinAnsi, publishIssue, stamp, WIN_ANSI } from "./rules.ts";

test("notWinAnsi names the first character a signed copy can't hold", () => {
  const cases: [string, string | null][] = [
    ["Plain text, digits 123 and (punctuation)!", null],
    ["Lines\nand\ttabs", null],
    ["Café, naïve, £5, ©, ß, ÿ, nbsp here", null],
    ["Fee ₹500", `"₹" (U+20B9)`],
    ["It’s ‘quoted’, “twice” – or — not… • €5 ™ ‰ † ‡ ‚ „ ‹ › ˆ ˜ ƒ Š š Œ œ Ž ž Ÿ", null], // Google Docs' punctuation
    ["Fee ₹500", `"₹" (U+20B9)`],
    ["Minus − sign", `"−" (U+2212)`], // not the en dash
    ["Arrow →", `"→" (U+2192)`],
    ["తెలుగు", `"త" (U+0C24)`],
    ["Smile 😀", `"😀" (U+1F600)`],
    ["Carriage\rreturn", "U+000D"],
    ["Bell\u0007", "U+0007"],
    ["C1 \u0085 control", "U+0085"],
    ["Delete \u007f", "U+007F"],
  ];
  for (const [s, want] of cases) assert.equal(notWinAnsi(s), want, s);
  // Windows-1252's 27 printable characters in 0x80 to 0x9F, each at its own byte, none of the five it leaves unused.
  const map = Object.entries(WIN_ANSI);
  assert.equal(map.length, 27);
  for (const [ch, byte] of map) assert.equal(new TextDecoder("windows-1252").decode(Uint8Array.of(byte)), ch, ch);
  assert.ok(!map.some(([, b]) => [0x81, 0x8d, 0x8f, 0x90, 0x9d].includes(b)));
});

test("publishIssue: WinAnsi only, known blanks, {{host}} on host papers only, whole braces", () => {
  const staff = (body: string, title = "NDA") => publishIssue({ title, body, audience: "staff" });
  const host = (body: string) => publishIssue({ title: "Host agreement", body, audience: "host" });
  assert.equal(staff("I, {{name}}, agree on {{date}} as {{ role }}."), null);
  assert.equal(host("{{host}} agrees, signed by {{name}} on {{date}}."), null);
  assert.equal(staff("No blanks at all."), null);
  assert.match(staff("Fee ₹500")!, /^The text has "₹" \(U\+20B9\)/);
  assert.match(staff("Fine", "NDA ₹ 2026")!, /^The title has "₹" \(U\+20B9\)/);
  assert.equal(staff("It’s “agreed” — by {{name}}…", "NDA — 2026"), null);
  assert.match(staff("Hello {{email}}")!, /\{\{email\}\} isn't a blank Orbit can fill\. Use \{\{name\}\}, \{\{date\}\}, \{\{role\}\}, \{\{host\}\}\./);
  assert.match(staff("Hello {{Name}}")!, /\{\{Name\}\} isn't a blank/);
  assert.match(staff("Hello {{}}")!, /\{\{\}\} isn't a blank/);
  assert.equal(staff("For {{host}}"), "{{host}} is for host documents only.");
  assert.match(staff("Hello {{name}")!, /missing a brace/);
  assert.match(staff("Hello name}}")!, /missing a brace/);
  assert.match(staff("Hello {{name}} {{")!, /missing a brace/);
  assert.equal(staff("Fine", "NDA for {{name}}"), "Blanks go in the text, not the title.");
  // The title is one line; the text keeps its line breaks and tabs.
  for (const t of ["NDA\nTyped name: Someone", "NDA\tv2", "NDA\r"]) assert.match(staff("Fine", t)!, /title is one line/, JSON.stringify(t));
  assert.equal(staff("Line one\n\tLine two"), null);
});

test("fill: every blank filled in one pass, or the ones missing", () => {
  assert.deepEqual(fill("I, {{name}}, on {{ date }}, as {{role}}. {{name}}", { name: "Riya", date: "4 December 2026", role: "Intern" }), {
    body: "I, Riya, on 4 December 2026, as Intern. Riya",
  });
  assert.deepEqual(fill("{{name}} as {{role}} for {{host}}", { name: "Riya" }), { missing: ["role", "host"] });
  assert.deepEqual(fill("{{role}}", { role: "{{name}}" }), { body: "{{name}}" }); // a value is never filled again
  assert.deepEqual(fill("No blanks", {}), { body: "No blanks" });
  // Every value on one line: a name with line breaks never writes a clause of its own.
  assert.deepEqual(fill("Signed by {{name}}\nfor {{host}}", { name: "Riya\n\n2. Orbit pays\t", host: " Jam\r\nCircle" }), { body: "Signed by Riya 2. Orbit pays\nfor Jam Circle" });
});

test("askIssue: staff papers without a host; host papers from the host's owner only", () => {
  const owner = { ownerId: "u1" };
  const cases: [Parameters<typeof askIssue>, string | null][] = [
    [["staff", "u1", undefined, null], null],
    [["staff", "u1", "h1", owner], "Staff documents aren't signed for a host. Leave the host out."],
    [["host", "u1", "h1", owner], null],
    [["host", "u2", "h1", owner], "Only the host's owner signs for it."],
    [["host", "u1", undefined, null], "Host documents are signed for a host. Give the host's id from its page."],
    [["host", "u1", "h9", null], "Host documents are signed for a host. Give the host's id from its page."],
  ];
  for (const [args, want] of cases) assert.equal(askIssue(...args), want, JSON.stringify(args));
});

test("isCurrent: signed at or after the latest version published with resign", () => {
  const v = (...rs: boolean[]) => rs.map((resign, i) => ({ version: i + 1, resign }));
  const cases: [ReturnType<typeof v>, number[], boolean][] = [
    [v(false), [], false], // asked, never signed
    [v(false), [1], true],
    [v(true), [1], true], // resign on version 1 changes nothing
    [v(false, false), [1], true], // a wording fix keeps version 1 signers current
    [v(false, true), [1], false], // resign: version 1 isn't enough
    [v(false, true), [2], true],
    [v(false, true, false), [2], true], // a later wording fix keeps version 2 current
    [v(false, true, false), [1], false],
    [v(false, true, false), [3], true],
    [v(false, true, true), [2], false],
    [v(false, true, true), [1, 2, 3], true],
    [[], [], false],
  ];
  for (const [published, signed, want] of cases) assert.equal(isCurrent(published, signed), want, JSON.stringify([published, signed]));
});

test("istDay and stamp read the clock in India's time", () => {
  const t = Date.UTC(2026, 11, 3, 19, 0, 5); // 3 Dec 19:00:05 UTC is 4 Dec 00:30:05 in India
  assert.equal(istDay(t), "4 December 2026");
  assert.equal(stamp(t), "2026-12-04 00:30:05");
  assert.equal(stamp(t, 0), "2026-12-03 19:00:05");
});
