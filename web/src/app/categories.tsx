import { categories, type CategorySlug } from "@orbit/contract";
import Link from "next/link";
import { deepType, Defs } from "./brand";
import s from "./shell.module.css";

// "explore" in the script, then the categories in 3D type with a pearl between each (heyorbit.in redesign, 7 Dec 2026):
// Explore's h1, Home's h2. Each word is a link; `on` is the one picked. The page's section around it sets the spacing and,
// as --cat and --cat-phone, the words' size.
export function Categories({ as: H, href, on }: { as: "h1" | "h2"; href: (slug: CategorySlug) => string; on?: CategorySlug }) {
  return (
    <>
      <Defs />
      <H className={s.script}>explore</H>
      <nav aria-label="Categories" className={s.cats}>
        {categories.map((c, i) => (
          <span key={c.slug} className={s.catItem}>
            <Link href={href(c.slug)} aria-current={on === c.slug ? "true" : undefined} className={s.cat} style={{ backgroundImage: deepType }}>
              {c.label}
            </Link>
            {i < categories.length - 1 && <span aria-hidden="true" className={s.pearl} />}
          </span>
        ))}
      </nav>
    </>
  );
}
