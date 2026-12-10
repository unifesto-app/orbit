import { categories } from "@orbit/contract";
import Link from "next/link";
import { Fragment } from "react";
import s from "./week.module.css";

// The kinds line (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W4): the 10 categories in one scrolling
// Resolution line, each to Explore.
export function Kinds() {
  return (
    <section aria-labelledby="kinds" className={s.kinds}>
      <h2 id="kinds" className="sr-only">
        Browse by kind
      </h2>
      <div className={`${s.res} ${s.line}`}>
        {categories.map((c, i) => (
          <Fragment key={c.slug}>
            {i > 0 && (
              <span aria-hidden="true" className={s.star}>
                ✦
              </span>
            )}
            <Link href={`/explore?category=${c.slug}`}>{c.label}</Link>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
