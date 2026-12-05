import assert from "node:assert/strict";
import { test } from "node:test";

import { FEST_TYPES } from "./events.ts";
import { NewEventRequest } from "./requests.ts";
import { HOST_KINDS } from "./roles.ts";

// The 1.0 store builds send these and the API checks them with strict enums: the lists may only grow (F37).
test("host kinds and fest types only grow", () => {
  const kinds = ["college-club", "comedy-group", "jam-circle", "cafe-meetup", "startup-community", "company", "housing-society", "venue", "performer", "other"];
  for (const k of kinds) assert.ok(k in HOST_KINDS, k);
  const fests = ["College cultural fest", "College tech fest", "Music festival", "Food festival", "Sports fest", "Community fest"];
  for (const f of fests) assert.ok((FEST_TYPES as readonly string[]).includes(f), f);
});

test("only Venues and Performers may ask without an event; a College still needs one", () => {
  const host = (kind: string) => ({ host: { name: "Test", kind, city: "Hyderabad" }, event: null });
  assert.equal(NewEventRequest.safeParse(host("college")).success, false);
  assert.equal(NewEventRequest.safeParse(host("workshop-studio")).success, false);
  assert.equal(NewEventRequest.safeParse(host("venue")).success, true);
});
