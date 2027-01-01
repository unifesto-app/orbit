import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (f: string) => readFileSync(new URL(`./app/(home)/${f}`, import.meta.url), "utf8").replaceAll("\r\n", "\n"); // a Windows checkout's lines

// Home's scroll scene is switched on in four files. If one drifts, some window gets the week, the kinds or the ticket
// twice, or not at all.
test("the scroll scene runs under one condition everywhere", () => {
  const scene = /const SCENE = "([^"]+)"/.exec(read("live.tsx"))?.[1];
  assert.ok(scene);
  const phone = /const PHONE = "([^"]+)"/.exec(read("live.tsx"))?.[1];
  assert.ok(phone);
  const on = (f: string, when: string) => assert.ok(read(f).includes(`@supports (animation-timeline: scroll()) {\n  @media ${when} {`), `${f}: ${when}`);
  for (const f of ["hero.module.css", "week.module.css", "ticket.module.css"]) on(f, scene);
  for (const f of ["hero.module.css", "ticket.module.css"]) on(f, phone);
});

// While the scene runs, /#app is an unseen section placed one window above .lit's top (.moved, ticket.module.css), so it
// has to be in .lit, and .lit right under the section where the Duo shuts (the second Blank).
test("/#app lands on the section where the Duo shuts", () => {
  const page = read("page.tsx").replace(/\s+/g, " ");
  assert.match(page, /<Blank backdrop \/> <Blank> <Words \/> <\/Blank> <div className=\{s\.lit\}>.*<Ticket moved \/>.*<\/div> <\/>/);
  assert.equal(read("ticket.module.css").match(/\.moved \{\s*position: absolute;\s*top: -100svh;/g)?.length, 2);
});
