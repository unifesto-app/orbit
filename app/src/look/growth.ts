// Where a growing panel stands (Grow.tsx), pure so growth.test.ts runs it on Node.

/** Something's place on the screen. */
export type Box = { left: number; top: number; width: number; height: number };
/** The screen a panel stands in, and how near its top, its foot and its sides it may come. */
export type Room = { width: number; height: number; top: number; bottom: number; side: number };

const between = (n: number, least: number, most: number) => Math.max(least, Math.min(most, n));

/** The open panel, `width` by `height`, over what was tapped: `lift` above its top and `out` to its left, and never off the
 * screen. A `height` that doesn't fit is cut to what does. With nothing to grow from it stands at the top. */
export function overSpot(spot: Box | null, size: { width: number; height: number }, lift: number, out: number, room: Room): Box {
  const width = Math.min(size.width, room.width - 2 * room.side);
  const left = between((spot?.left ?? 0) - out, room.side, room.width - room.side - width);
  const foot = room.height - room.bottom;
  const wanted = spot ? spot.top - lift : room.top;
  // It goes up before it gets shorter.
  const top = Math.max(room.top, Math.min(wanted, foot - size.height));
  return { left, top, width, height: Math.min(size.height, foot - top) };
}

/** Part of the way from one place to another, 0 to 1. */
export const partWay = (a: Box, b: Box, t: number): Box => ({
  left: a.left + (b.left - a.left) * t,
  top: a.top + (b.top - a.top) * t,
  width: a.width + (b.width - a.width) * t,
  height: a.height + (b.height - a.height) * t,
});

export const sameBox = (a: Box, b: Box) => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
