import assert from "node:assert/strict";
import { test } from "node:test";
import { ticketsSold } from "./sold.ts";

test("tickets sold over every type, of how many when each has a limit", () => {
  assert.equal(ticketsSold([{ sold: 30, quantity: 30 }, { sold: 46, quantity: 90 }]), "76 of 120");
  assert.equal(ticketsSold([{ sold: 1200, quantity: 150000 }]), "1,200 of 1,50,000");
  assert.equal(ticketsSold([{ sold: 30, quantity: 30 }, { sold: 16, quantity: null }]), "46");
  assert.equal(ticketsSold([{ sold: 0, quantity: 0 }]), "0 of 0");
  assert.equal(ticketsSold([]), null);
});
