import { Fragment } from "react";

/** Orbit's own words with each figure ("30", "7:30", "₹1,200", "3%", "18+") in .num and the words in the line's face
 * (plan F54 I3, call 10). Not for what hosts or people write. */
export const Figures = ({ text }: { text: string }) =>
  text.split(/(₹?\d[\d,.:]*[%+]?)/).map((p, i) => (i % 2 ? <span key={i} className="num">{p}</span> : <Fragment key={i}>{p}</Fragment>));
