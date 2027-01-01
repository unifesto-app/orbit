import { Fragment } from "react";
import { tall } from "../_home/rules";
import s from "./came.module.css";
import { shown } from "./data";
import type { Shown } from "./rules";

/** What they came for, or one event on tonight: its picture, lifted, and its words beside it. Nothing when there's
 * nothing to show. It only says what it is: a link here would leave signing in half done. */
export async function Came({ next }: { next: string }) {
  const x: Shown | null = await shown(next);
  if (!x) return null;
  return (
    <div className={s.came}>
      {x.picture && (
        <span aria-hidden="true" className={s.picture} data-poster={x.poster || undefined}>
          {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={x.picture} alt="" />
        </span>
      )}
      <div className={s.words}>
        <h2 {...tall(x.name)}>
          {/* "year-end" stays on one line */}
          {x.name.split(/(\S+-\S+)/).map((w, i) => (i % 2 && w.length < 16 ? <span key={i}>{w}</span> : <Fragment key={i}>{w}</Fragment>))}
        </h2>
        <p>{x.line}</p>
      </div>
    </div>
  );
}

/** Where it will stand, while it's read. */
export const Coming = () => <span aria-hidden="true" className={s.coming} />;
