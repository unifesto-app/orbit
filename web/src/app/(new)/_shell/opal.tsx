import blackL from "./opal-black-l.svg";
import blackS from "./opal-black-s.svg";
import whiteL from "./opal-white-l.svg";
import whiteS from "./opal-white-s.svg";

const FILES: Record<"white" | "black", Record<"s" | "l", { src: string; width: number; height: number }>> = {
  white: { s: whiteS, l: whiteL },
  black: { s: blackS, l: blackL },
};

/** The opal wordmark, sized by what holds it: white on a dark ground, black on a light one; `l` is drawn for big
 * sizes. Its link or its heading names it, so it has no words of its own. */
export function Opal({ tone, size, lazy }: { tone: "white" | "black"; size: "s" | "l"; lazy?: boolean }) {
  const { src, width, height } = FILES[tone][size];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={width} height={height} alt="" loading={lazy ? "lazy" : undefined} />;
}
