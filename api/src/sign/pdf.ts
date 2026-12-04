import { notWinAnsi, stamp, WIN_ANSI } from "./rules.ts";

// A signed copy as a PDF, written by hand: A4 pages of Courier (one of the 14 fonts every PDF reader has, so nothing
// is embedded), the text wrapped by character count, and a signature block at the end. Every page's foot names the
// signature, so a page can't be passed off as part of another copy.
// ponytail: Windows-1252 only (Courier with WinAnsiEncoding: Latin-1, plus curly quotes, dashes, the bullet, ellipsis,
// € and ™), so publishing refuses anything else (rules.ts, publishIssue): no ₹, Indic scripts or emoji. Move to pdf-lib
// with an embedded font when uploaded PDFs or other scripts are needed.

export type Signed = {
  id: string; // the signature's
  title: string;
  slug: string;
  version: number;
  body: string; // as shown, blanks filled
  sha256: string; // of `body`
  typedName: string;
  phone: string;
  ip: string;
  at: Date;
};

const W = 595, H = 842; // A4, in points
const MARGIN = 56;
const SIZE = 10, LEAD = 13; // Courier is 0.6 em wide: 6 points a character
export const COLS = Math.floor((W - 2 * MARGIN) / (SIZE * 0.6)); // 80
const ROWS = Math.floor((H - 2 * MARGIN - SIZE) / LEAD); // 51, with the page's foot below them

// Lines of at most `cols` characters: broken at the last space that fits, or mid-word when none does. Blank lines and
// indents are kept; a tab is four spaces.
export function wrap(text: string, cols = COLS): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").replaceAll("\t", "    ").split("\n")) {
    let line = raw.trimEnd();
    while (line.length > cols) {
      const space = line.lastIndexOf(" ", cols);
      const cut = space > 0 && line.slice(0, space).trim() ? space : cols;
      out.push(line.slice(0, cut).trimEnd());
      line = line.slice(cut).replace(/^ +/, "");
    }
    out.push(line);
  }
  return out;
}

// A PDF string: backslash and both parentheses escaped. Its characters go as WinAnsi bytes (bytes, below).
const str = (s: string) => `(${s.replace(/[\\()]/g, "\\$&")})`;

// Text as WinAnsi bytes: one byte a character, Latin-1's own or WIN_ANSI's. Only checked text gets here.
const bytes = (text: string) => Buffer.from(Array.from(text, (ch) => WIN_ANSI[ch] ?? ch.charCodeAt(0)));

// A one-line value kept to one line, whatever got past the checks: a line break in a name must never write a line of
// its own into the signature block.
const oneLine = (v: string) => v.replace(/[\s\p{Cc}]+/gu, " ").trim();

export function signedPdf(signed: Signed): Uint8Array {
  const s = { ...signed, title: oneLine(signed.title), typedName: oneLine(signed.typedName), phone: oneLine(signed.phone), ip: oneLine(signed.ip) };
  // Checked before it gets here (publish, ask, sign); a slip would write the wrong letters into a legal record.
  if ([s.title, s.body, s.typedName, s.phone, s.ip, s.slug].some(notWinAnsi)) throw new Error("signedPdf: text outside WinAnsi");
  const ms = s.at.getTime();
  const block = wrap(
    [
      "-".repeat(COLS),
      "Signed electronically with a typed name and a one-time code sent to the phone.",
      "",
      `Typed name:    ${s.typedName}`,
      `Phone:         ${s.phone}`,
      `Signed at:     ${stamp(ms)} IST (UTC+05:30)`,
      `               ${stamp(ms, 0)} UTC`,
      `IP address:    ${s.ip}`,
      `Document:      ${s.title}`,
      `Version:       ${s.version} (${s.slug})`,
      `Text SHA-256:  ${s.sha256}`, // of the text as shown, in UTF-8, without the title and version lines
      `Signature id:  ${s.id}`,
    ].join("\n"),
  );
  const head = [...wrap(s.title), `Version ${s.version}`, ""];
  const lines = [...head, ...wrap(s.body), ""];
  // The block stays on one page: it starts a new one when it wouldn't fit on this one.
  const left = ROWS - (lines.length % ROWS || ROWS);
  if (block.length > left) lines.push(...Array<string>(left).fill(""));
  lines.push(...block);
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += ROWS) pages.push(lines.slice(i, i + ROWS));

  const parts: Buffer[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (text: string) => {
    const b = bytes(text);
    parts.push(b);
    size += b.length;
  };
  const obj = (n: number, body: string) => {
    offsets[n] = size;
    put(`${n} 0 obj\n${body}\nendobj\n`);
  };

  put("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"); // the second line's high bytes tell tools the file is binary
  const pageIds = pages.map((_, i) => 4 + 2 * i);
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
  pages.forEach((rows, i) => {
    const foot = `Signature ${s.id} - page ${i + 1} of ${pages.length}`;
    const text = [
      `BT /F1 ${SIZE} Tf ${LEAD} TL ${MARGIN} ${H - MARGIN - SIZE} Td`,
      ...rows.map((r) => `${str(r)} Tj T*`),
      "ET",
      `BT /F1 8 Tf ${MARGIN} ${MARGIN / 2} Td ${str(foot)} Tj ET`,
    ].join("\n");
    obj(pageIds[i]!, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i]! + 1} 0 R >>`);
    obj(pageIds[i]! + 1, `<< /Length ${bytes(text).length} >>\nstream\n${text}\nendstream`);
  });

  const xref = size;
  const count = offsets.length; // object 0 and every one written
  put(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(parts));
}
