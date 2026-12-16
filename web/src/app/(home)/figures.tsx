import { Fragment } from "react";
import { figureParts } from "./figures-re";

/** A line with each date, time and figure in .num ("Sat 20 Dec", "7:30 pm", "₹1,200", "3%", "18+") and the words in the
 * line's face (plan F54 I3, call 10; the runs in figures-re.ts). For Orbit's own lines and a host's dates; never names. */
export const Figures = ({ text }: { text: string }) =>
  figureParts(text).map((p, i) => (i % 2 ? <span key={i} className="num">{p}</span> : <Fragment key={i}>{p}</Fragment>));
