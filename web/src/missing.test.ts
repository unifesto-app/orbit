import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventCard } from "@orbit/contract";
import { nextOn, nextUnder21 } from "./app/(new)/_missing/rules.ts";
import type { WeekDay } from "./app/(new)/_home/rules.ts";

const ev = (id: string, minAge: number | null = null) => ({ id, minAge }) as EventCard;
const day = (long: string, ...events: EventCard[]) => ({ date: long, label: long, long, weekday: long, events, count: events.length, whole: true }) as WeekDay;

test("not found lists tonight, else the next day with anything, and never more than three", () => {
  const three = nextOn([day("tonight", ev("a"), ev("b"), ev("c"), ev("d")), day("tomorrow", ev("e"))])!;
  assert.deepEqual([three.label, three.near, three.events.map((e) => e.id)], ["tonight", true, ["a", "b", "c"]]);
  const next = nextOn([day("tonight"), day("tomorrow", ev("e"), ev("f"))])!;
  assert.deepEqual([next.label, next.near, next.events.length], ["tomorrow", true, 2]);
  const later = nextOn([day("tonight"), day("tomorrow"), day("Saturday", ev("g"))])!;
  assert.deepEqual([later.label, later.near], ["Saturday", false]); // not one of Resolution's three words
  assert.equal(nextOn([day("tonight"), day("tomorrow")]), null);
  assert.equal(nextOn([]), null);
});

test("someone under 21 has their own three, or their own day", () => {
  assert.equal(nextUnder21([day("tonight", ev("a"), ev("b"))]), "same");
  assert.equal(nextUnder21([day("tonight", ev("a"), ev("b"), ev("c"), ev("d", 21))]), "same"); // the 21+ one wasn't shown
  const others = nextUnder21([day("tonight", ev("a"), ev("b", 21), ev("c"), ev("d"))]);
  assert.deepEqual(others !== "same" && others!.events.map((e) => e.id), ["a", "c", "d"]);
  const tomorrow = nextUnder21([day("tonight", ev("a", 21)), day("tomorrow", ev("b"))]);
  assert.equal(tomorrow !== "same" && tomorrow!.label, "tomorrow");
  assert.equal(nextUnder21([day("tonight", ev("a", 21))]), null);
  assert.equal(nextUnder21([]), "same");
});
