import { Liquid } from "./liquid";
import b from "./band.module.css";

// The page top Explore and the five pages share (plan F48 W19, boards Take 1, 11 Dec 2026): the hero's glass as a short
// band, the h1, an optional lead, then whatever the page puts under them; `above` is for what sits over the h1 (an
// opening's "All openings" link). className goes on the wrapper; a page reaches the inner parts with descendant
// selectors (`.mine > section`, `.mine h1`), which outrank band's single classes.
export function Band({ title, lead, above, className, children }: { title: React.ReactNode; lead?: React.ReactNode; above?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  return (
    <div className={className ? `${b.band} ${className}` : b.band}>
      <Liquid className={b.liquid} />
      <section className={b.head}>
        {above}
        <h1 className={b.title}>{title}</h1>
        {lead && <p className={b.lead}>{lead}</p>}
        {children}
      </section>
    </div>
  );
}
