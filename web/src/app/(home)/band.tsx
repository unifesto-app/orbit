import b from "./band.module.css";

// The page top Explore and the other pages share (plan F48 W19; Take 3 top(), WEB61): the h1, an optional lead, then
// whatever the page puts under them; `above` is for what sits over the h1 (an opening's "All openings" link). className
// goes on the wrapper; a page reaches the inner parts with descendant selectors (`.mine > section`, `.mine h1`), which
// outrank band's single classes.
export function Band({ title, lead, above, className, children }: { title: React.ReactNode; lead?: React.ReactNode; above?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  return (
    <div className={className ? `${b.band} ${className}` : b.band}>
      <section className={b.head}>
        {above}
        <h1 className={b.title}>{title}</h1>
        {lead && <p className={b.lead}>{lead}</p>}
        {children}
      </section>
    </div>
  );
}

const TONE = { charcoal: "dark", ink: "dark", indigo: "dark", pearl: "light" } as const;

/** One band of a page on its ground (Take 3 sec()), full bleed, its content in the page's column. Its muted words and
 * hairline are --mute and --rule, for the parts in it. data-tone turns the navbar light over Pearl (bar.tsx). */
export function Plane({ ground, children }: { ground: keyof typeof TONE; children: React.ReactNode }) {
  return (
    <section className={`${b.plane} ${b[ground]}`} data-tone={TONE[ground]}>
      <div className={b.column}>{children}</div>
    </section>
  );
}
