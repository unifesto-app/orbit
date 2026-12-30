import type { Slide } from "@orbit/contract";

// A closed slide's title: what its image says, or the link it opens. A pick's `label`, left over from when it was an
// image slide, is never sent, so it isn't its title.
export const slideTitle = (s: Slide) => (s.kind === "image" && s.label?.trim()) || s.href?.trim() || "New slide";
