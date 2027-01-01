/** Only the newest answer shows: each run() takes a number, and its answer (undefined when it fails) reaches `show` only
 * if no newer run() or drop() came after it. Typing's suggestions use it, as late answers can arrive out of order. Pure,
 * so typing.test.ts runs it on Node. */
export function latest<A extends unknown[], T>(call: (...args: A) => Promise<T>, show: (answer: T | undefined) => void) {
  let n = 0;
  return {
    run(...args: A) {
      const mine = ++n;
      call(...args).then(
        (answer) => mine === n && show(answer),
        () => mine === n && show(undefined),
      );
    },
    drop() {
      n++;
    },
  };
}
