// Every move in the redrawn app, as its *-motion drawings time them: none over 400 ms, all on one easing. With less motion
// asked for, a thing is simply where it ends up. Pure, so motion.test.ts runs it on Node; useMove (../useLayout) plays them.
export const EASE = [0.32, 0.72, 0, 1] as const;

export const time = {
  land: 180, // a digit lands in its place
  tick: 200, // Save turns to Saved, a switch turns on
  change: 240, // one thing takes another's place where it stands
  step: 280, // the next one comes forward; the bar comes up
  shake: 300, // a wrong code
  move: 320, // a thing goes to another place; the bar grows to ask
  turn: 360, // a stub turns over
  open: 380, // a page, a panel or the pocket opens
  longest: 400,
} as const;

/** How long a move takes: nothing at all when less motion is asked for. */
export const lasts = (ms: number, still: boolean) => (still ? 0 : ms);
