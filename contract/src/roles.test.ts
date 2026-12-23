import { test } from "node:test";
import assert from "node:assert/strict";
import { Roles } from "./roles.ts";

const team = { hostId: "h", kind: "venue", name: "Pixel Lounge", owner: true, admin: true, desk: false, events: {} };
const status = (t: object) => Roles.parse({ teams: [t], staff: null }).teams[0]!.status;

test("a team's status: missing (an older API) and unknown (a newer one) read as live", () => {
  assert.equal(status(team), "live");
  assert.equal(status({ ...team, status: "closed" }), "live");
  for (const s of ["live", "paused", "archived"] as const) assert.equal(status({ ...team, status: s }), s);
});
