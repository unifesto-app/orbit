import { CONTACT } from "@orbit/contract";
import { channels, palette, radius } from "@orbit/tokens";

// The frame every Orbit email shares (owner, 18 Nov 2026: "Design the email using brand tokens", first for the waitlist's
// welcome, since removed): the logo and a banner (its line in Resolution) as pictures, since email can't load the font or draw the SVG filters, and the footer
// every list email needs. Colours come from @orbit/tokens; email clients don't all take rgba, so the Stone tints are
// mixed onto Charcoal here. Tables and inline styles, for Outlook.
// System fonts, as the sign-in code emails (plan F55 Q4): no font is loaded into anyone's inbox. Replies go to the
// contact address, not the no-reply sender.
// Dark always, in the mail app's light and dark modes alike (owner, 18 Nov 2026: "keep it dark always"): it says it
// is dark-only (Apple Mail obeys); every background is also a one-colour image, which Gmail's apps don't invert; light
// type is wrapped in Gmail's blend fix; and Outlook's recoloured marks get the original colours back.

const SITE = "https://heyorbit.in";

// `a` of `top` over `under`, as #rrggbb.
const mix = (top: string, under: string, a: number) =>
  `#${channels(top)
    .map((c, i) => Math.round(c * a + channels(under)[i]! * (1 - a)))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;

const ground = palette.charcoal;
const text = palette.stone;
const text2 = mix(palette.stone, ground, 0.64);
const hairline = mix(palette.stone, ground, 0.12);
const glassBorder = mix(palette.stone, ground, 0.22);
const glassFill = mix(palette.stone, ground, 0.06);
const font = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// A background Gmail's dark mode can't flip: the colour, and the same colour as an image.
const bg = (c: string) => `background-color:${c};background-image:linear-gradient(${c},${c})`;
// Light type through Gmail's dark mode: its apps invert text colours, and these two blends turn them back (the
// classes only apply in Gmail, under the u + .body selector below). Wrapped in inline spans, each line of text showed a
// thin light line in Gmail on iPhone (18 Nov 2026); blocks, and inline-blocks for pills and the button, don't. The
// heading, paragraphs and footer links stay the innermost elements, so screen readers still hear a heading and
// paragraphs.
const keep = (html: string) => `<div class="gs"><div class="gd">${html}</div></div>`;
const keepInline = (html: string) =>
  `<span class="gs" style="display:inline-block"><span class="gd" style="display:inline-block">${html}</span></span>`;

// Everything a person typed goes into the HTML escaped.
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The greeting uses the first name only when it looks like a name (letters, with . ' ’ -), so a "name" that is a link
// or a sentence can't ride our email to an address nobody proved.
export const NAME = /^[\p{L}\p{M}][\p{L}\p{M}.'’-]{0,39}$/u;

// The banner over the message, by type of email: its picture (web/public/email/<name>.jpg) and the line drawn on it, which
// shows when pictures are blocked. Drawn by docs/context/artifacts/orbit-icons/email_pictures.py.
const BANNERS = {
  more: "There’s more to life beyond the usual.",
  tickets: "Your ticket.",
  plans: "Your plans.",
  play: "Game time.",
  money: "Your money.",
  hosts: "For hosts.",
  account: "Your account.",
  careers: "Work at Orbit.",
} as const;
export type Banner = keyof typeof BANNERS;

// Invisible filler after the preview: mail apps top up a short one with whatever text comes next, typed names included.
const PAD = "&#847;&zwnj;&nbsp;".repeat(100);

// The inbox preview (hidden: the line, or the heading when there is none or `plainPreview`), the wordmark, the banner (none
// for bad news and staff), a heading, a line, anything in between, one button, then why they got it and the footer (notification-emails.ts, careers-email.ts). `lead` and `middle` are HTML
// the caller has made safe; the rest is escaped here.
export function frame(
  p: { banner?: Banner | null; plainPreview?: boolean; subject: string; heading: string; lead: string; middle?: string; button?: { href: string; label: string }; why: string },
  site = SITE,
) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(p.subject)}</title>
<style>
:root{color-scheme:dark;supported-color-schemes:dark}
body{margin:0;padding:0;${bg(ground)}}
a{color:${text}}
u + .body .gs{background:#000;mix-blend-mode:screen}
u + .body .gd{background:#000;mix-blend-mode:difference}
[data-ogsc] .t1,.t1[data-ogsc]{color:${text}!important}
[data-ogsc] .t2,.t2[data-ogsc]{color:${text2}!important}
[data-ogsb] .b0,.b0[data-ogsb]{background-color:${ground}!important}
[data-ogsb] .b1,.b1[data-ogsb]{background-color:${glassFill}!important}
@media (max-width:620px){.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:28px!important}}
</style>
</head>
<body class="body b0" style="margin:0;padding:0;${bg(ground)}" bgcolor="${ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${ground}">${(!p.plainPreview && p.lead) || esc(p.heading)}</div>
<div style="display:none;max-height:0;overflow:hidden">${PAD}</div>
<table role="presentation" class="b0" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${ground}" style="${bg(ground)}">
<tr><td class="b0" align="center" bgcolor="${ground}" style="padding:32px 12px 40px;${bg(ground)}">
<table role="presentation" class="b0" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${ground}" style="max-width:560px;${bg(ground)}">
<tr><td class="px" style="padding:0 32px"><img src="${site}/email/wordmark.png" width="120" alt="Orbit" style="display:block;width:120px;height:auto;border:0"></td></tr>
${p.banner ? `<tr><td style="padding:28px 16px 0"><img src="${site}/email/${p.banner}.jpg" width="528" alt="${BANNERS[p.banner]}" style="display:block;width:100%;max-width:528px;height:auto;border:0;color:${text};font:600 20px/1.4 ${font}"></td></tr>` : ""}
<tr><td class="px" style="padding:28px 32px 0">${keep(`<h1 class="h1 t1" style="margin:0;color:${text};font:800 34px/1.3 ${font};letter-spacing:-0.03em">${esc(p.heading)}</h1>`)}</td></tr>
<tr><td class="px" style="padding:14px 32px 0">${keep(`<p class="t2" style="margin:0;color:${text2};font:400 16px/1.6 ${font}">${p.lead}</p>`)}</td></tr>
${p.middle ?? ""}
${p.button ? `<tr><td class="px" style="padding:28px 32px 0">
<a class="t1 b1" href="${esc(p.button.href)}" style="display:inline-block;padding:12px 22px;border:1px solid ${glassBorder};border-radius:${radius.pill}px;${bg(glassFill)};color:${text};font:600 15px/1.2 ${font};text-decoration:none">${keepInline(esc(p.button.label))}</a>
</td></tr>` : ""}
<tr><td class="px" style="padding:40px 32px 0"><div style="height:1px;line-height:1px;font-size:0;${bg(hairline)}">&nbsp;</div></td></tr>
<tr><td class="px" style="padding:20px 32px 0">${keep(`<p class="t2" style="margin:0;color:${text2};font:400 12px/1.6 ${font}">
${esc(p.why).replace(CONTACT, `<a class="t2" href="mailto:${CONTACT}" style="color:${text2}">${CONTACT}</a>`)}<br>
<a class="t2" href="${site}/terms" style="color:${text2}">Terms</a> &middot; <a class="t2" href="${site}/privacy" style="color:${text2}">Privacy</a><br>
© 2027 Unusual Studios Private Limited
</p>`)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
