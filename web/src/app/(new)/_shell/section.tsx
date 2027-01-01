import s from "./section.module.css";
import { Skin, type Tone } from "./skin";

/** One section of a page: its ground, its room, and the navbar's look over it. `tone` is null only when its parts bring
 * their own Skin (Saturday's bands). Nothing here may make a stacking context (isolation, transform, filter), or the
 * skin falls behind the section after it. */
export function Section({ tone, ground = "charcoal", className, children, ...rest }: { tone: Tone | null; ground?: "charcoal" | "pearl" } & React.ComponentProps<"section">) {
  return (
    <section {...rest} className={[s.section, ground === "pearl" && s.pearl, className].filter(Boolean).join(" ")}>
      {children}
      {tone && <Skin tone={tone} />}
    </section>
  );
}
