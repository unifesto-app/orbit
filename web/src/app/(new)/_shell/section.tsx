import s from "./section.module.css";

/** What the navbar is drawn in while a section is behind it, left half then right: w is white, k is black. */
export type Tone = "ww" | "kk" | "kw" | "wk";

/** One section of a page: its ground, its room, and the navbar's look over it (Skin). Nothing here may make a stacking
 * context (isolation, transform, filter), or the skin falls behind the section after it. */
export function Section({ tone, ground = "charcoal", className, children, ...rest }: { tone: Tone; ground?: "charcoal" | "pearl" } & React.ComponentProps<"section">) {
  return (
    <section {...rest} className={[s.section, ground === "pearl" && s.pearl, className].filter(Boolean).join(" ")}>
      <Skin tone={tone} />
      {children}
    </section>
  );
}

/** The navbar painted in one tone, showing only where its section is. S4 draws it. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Skin(props: { tone: Tone }) {
  return null;
}
