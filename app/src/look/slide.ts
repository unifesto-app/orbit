// Which of `count` things down a slider a finger is on, `size` being how tall each is drawn: the first stands at its top and
// the last at its foot, the rest evenly between. Past either end it's that end's.
export const slideAt = (y: number, height: number, count: number, size: number) =>
  Math.max(0, Math.min(count - 1, Math.round(((y - size / 2) / Math.max(1, height - size)) * (count - 1))));
