import assert from "node:assert/strict";
import { test } from "node:test";
import { slideTitle } from "./app/(console)/app-content/rows.ts";

test("a closed slide's title: what its image says, or its link, or that it's new", () => {
  assert.equal(slideTitle({ kind: "image", label: " Build Weekend ", href: "/event/build-weekend" }), "Build Weekend");
  assert.equal(slideTitle({ kind: "image", label: " ", href: "/search" }), "/search");
  assert.equal(slideTitle({ kind: "pick", label: "Was an image", href: "/event/open-mic-night" }), "/event/open-mic-night");
  assert.equal(slideTitle({ kind: "pick", href: "" }), "New slide");
});
