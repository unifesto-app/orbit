import { test } from "node:test";
import assert from "node:assert/strict";
import { COLS, signedPdf, type Signed, wrap } from "./pdf.ts";

const signed: Signed = {
  id: "3f2a1c7e-0b6d-4e1a-9c55-6d2f0e8b9a10",
  title: "Non-disclosure agreement",
  slug: "nda",
  version: 2,
  body: "I, Riya Kapoor, agree (in full) to keep Orbit’s work “private” — Café rules\\apply…",
  sha256: "a".repeat(64),
  typedName: "Riya Kapoor",
  phone: "+919000000101",
  ip: "203.0.113.7",
  at: new Date(Date.UTC(2026, 11, 4, 9, 34, 5)),
};
const latin1 = (b: Uint8Array) => Buffer.from(b).toString("latin1");

// Every in-use xref entry must point at the first byte of "<n> 0 obj", and startxref at "xref".
function checkXref(pdf: string) {
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)![1]);
  assert.equal(pdf.slice(start, start + 5), "xref\n");
  const [, first, n] = /^xref\n(\d+) (\d+)\n/.exec(pdf.slice(start))!;
  assert.equal(first, "0");
  const table = pdf.slice(start).split("\n").slice(2, 2 + Number(n));
  assert.equal(table[0], "0000000000 65535 f ");
  for (let i = 1; i < table.length; i++) {
    assert.match(table[i]!, /^\d{10} 00000 n $/);
    const at = Number(table[i]!.slice(0, 10));
    assert.equal(pdf.slice(at, at + `${i} 0 obj`.length), `${i} 0 obj`, `object ${i}`);
  }
  assert.match(pdf, new RegExp(`trailer\\n<< /Size ${n} /Root 1 0 R >>`));
  return Number(n);
}

test("a signed PDF: header, typed name, version, the block, escapes and a true xref", () => {
  const pdf = latin1(signedPdf(signed));
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.ok(pdf.includes("(Typed name:    Riya Kapoor) Tj"));
  assert.ok(pdf.includes("(Version 2) Tj"));
  assert.ok(pdf.includes("(Version:       2 \\(nda\\)) Tj"));
  assert.ok(pdf.includes("Signed at:     2026-12-04 15:04:05 IST \\(UTC+05:30\\)"));
  assert.ok(pdf.includes("2026-12-04 09:34:05 UTC"));
  assert.ok(pdf.includes("IP address:    203.0.113.7"));
  assert.ok(pdf.includes(`Signature id:  ${signed.id}`));
  assert.ok(pdf.includes(signed.sha256));
  assert.ok(pdf.includes("agree \\(in full\\)") && pdf.includes("rules\\\\apply"), "parentheses and backslash escaped");
  // Each character one byte, at its WinAnsi (Windows-1252) code: é as Latin-1's, the quotes, dash and ellipsis at 0x85-0x97.
  const bytes = Buffer.from(signedPdf(signed));
  for (const [text, want] of [["Café", [0x43, 0x61, 0x66, 0xe9]], ["Orbit’s", [0x4f, 0x72, 0x62, 0x69, 0x74, 0x92, 0x73]], ["“private”", [0x93, ...Buffer.from("private"), 0x94]], ["—", [0x20, 0x97, 0x20]], ["…", [0x79, 0x85, 0x29]]] as const)
    assert.ok(bytes.includes(Buffer.from(want)), text);
  assert.ok(!bytes.includes(Buffer.from("’")) && !bytes.includes(Buffer.from("—")), "never as UTF-8");
  assert.equal(checkXref(pdf), 6); // object 0, catalog, pages, font, one page and its content
  assert.ok(pdf.includes(`(Signature ${signed.id} - page 1 of 1) Tj`));
  // Each stream's Length is its bytes.
  for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const from = m.index! + m[0].length;
    assert.equal(pdf.slice(from + Number(m[1]), from + Number(m[1]) + 10), "\nendstream");
  }
});

test("a long text runs to more pages, the signature block kept whole on the last", () => {
  const body = Array.from({ length: 140 }, (_, i) => `Clause ${i + 1}. ${"word ".repeat(30).trim()}`).join("\n\n");
  const pdf = latin1(signedPdf({ ...signed, body }));
  const pages = Number(/\/Count (\d+)/.exec(pdf)![1]);
  assert.ok(pages > 3, `${pages} pages`);
  assert.equal(checkXref(pdf), 4 + 2 * pages);
  assert.ok(pdf.includes(`page ${pages} of ${pages}) Tj`));
  const streams = [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]!);
  assert.equal(streams.length, pages);
  const last = streams.at(-1)!;
  for (const line of ["Signed electronically", "Typed name:", "Signature id:"]) assert.ok(last.includes(line), line);
  assert.ok(!streams.slice(0, -1).some((s) => s.includes("Typed name:")));
});

test("a line break in a one-line field never makes a line of its own in the block", () => {
  const pdf = latin1(signedPdf({ ...signed, typedName: "Riya\nPhone:         +910000000000", title: "NDA\r\n\tVersion: 9", ip: "203.0.113.7\n" }));
  assert.ok(pdf.includes("(Typed name:    Riya Phone: +910000000000) Tj"));
  assert.ok(!pdf.includes("(Phone:         +910000000000) Tj"));
  assert.ok(pdf.includes("(Document:      NDA Version: 9) Tj"));
  assert.ok(pdf.includes("(NDA Version: 9) Tj")); // the heading too
  assert.ok(pdf.includes("(IP address:    203.0.113.7) Tj"));
  assert.equal((pdf.match(/\(Phone: /g) ?? []).length, 1);
});

test("refuses text outside WinAnsi rather than write the wrong letters", () => {
  assert.throws(() => signedPdf({ ...signed, typedName: "రియా" }), /WinAnsi/);
  assert.throws(() => signedPdf({ ...signed, body: "Fee ₹500" }), /WinAnsi/);
  assert.throws(() => signedPdf({ ...signed, body: "Smile 😀" }), /WinAnsi/);
});

test("wrap: by character count, at spaces where it can, mid-word where it can't", () => {
  assert.equal(COLS, 80);
  assert.deepEqual(wrap("one two three", 7), ["one two", "three"]);
  assert.deepEqual(wrap("abcdefghij", 4), ["abcd", "efgh", "ij"]);
  assert.deepEqual(wrap("a\n\n  indented\tx", 20), ["a", "", "  indented    x"]);
  assert.deepEqual(wrap("a\r\nb", 5), ["a", "b"]);
  for (const line of wrap("x ".repeat(500) + "y".repeat(300))) assert.ok(line.length <= COLS);
});
