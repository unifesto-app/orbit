import assert from "node:assert/strict";
import { test } from "node:test";
import { latest } from "./app/(home)/explore-next/latest.ts";

test("a late answer never replaces a newer one, and drop() keeps it out", async () => {
  const shown: (string | undefined)[] = [];
  const answers: Record<string, (v: string) => void> = {};
  const l = latest((k: string) => new Promise<string>((done) => (answers[k] = done)), (a) => shown.push(a));
  l.run("A");
  l.run("B");
  answers.B!("B");
  answers.A!("A");
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(shown, ["B"]);

  l.run("C");
  l.drop();
  answers.C!("C");
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(shown, ["B"]);
});
