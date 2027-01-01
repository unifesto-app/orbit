import { LANGUAGES } from "@orbit/contract";
import Link from "next/link";
import glass from "../_shell/glass.module.css";
import type { WeekDay } from "../_home/rules";
import c from "./colours.module.css";
import { Days } from "./days";
import { Find } from "./find";
import { Menu } from "./menu";
import m from "./menu.module.css";
import { exploreHref, kindLabel, languageLabel, type Params } from "./params";
import s from "./top.module.css";
import { dayHref, type kindMenu } from "./view";

const ANY_KIND = "Any kind";
const ANY_LANGUAGE = "Any language";

export type Kinds = { all: ReturnType<typeof kindMenu>; young: ReturnType<typeof kindMenu> };

/** What the page is asked: the field, the three filters, and the days with how many are on. `lit`: the picked day's date,
 * null for the week, undefined when none of them is. */
export function Top({ p, now, days, lit, kinds, children }: { p: Params; now: number; days: WeekDay[]; lit: string | null | undefined; kinds: Kinds; children: React.ReactNode }) {
  return (
    <div className={s.top}>
      <Find p={p} />
      <div role="group" aria-label="Filters" className={s.filters}>
        <Menu id="kinds" label={p.category ? kindLabel(p.category) : ANY_KIND} title="What kind?" widest="Hackathons" lit={!!p.category}>
          <ul className={m.list}>
            {p.category && <Every href={exploreHref(p, { category: undefined })}>{ANY_KIND}</Every>}
            {kinds.all.map(({ kind, n }) => {
              const young = kinds.young.find((k) => k.kind === kind)!.n;
              const on = p.category === kind;
              return (
                <li key={kind}>
                  <Link href={exploreHref(p, { category: on ? undefined : kind })} scroll={false} prefetch={false} aria-current={on ? "true" : undefined}>
                    <span className={`${m.n} ${c.kind}`} data-kind={kind}>
                      {n === young ? n : <><span data-21="">{n}</span><span data-under21="">{young}</span></>}
                    </span>
                    {kindLabel(kind)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Menu>
        <Menu id="languages" label={p.language ? languageLabel(p.language) : ANY_LANGUAGE} title="Which language?" widest={ANY_LANGUAGE} lit={!!p.language}>
          <ul className={`${m.list} ${m.short}`}>
            {p.language && <Every href={exploreHref(p, { language: undefined })}>{ANY_LANGUAGE}</Every>}
            {LANGUAGES.map((l) => (
              <li key={l.slug}>
                <Link href={exploreHref(p, { language: p.language === l.slug ? undefined : l.slug })} scroll={false} prefetch={false} aria-current={p.language === l.slug ? "true" : undefined}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </Menu>
        <Link href={exploreHref(p, { free: p.free ? undefined : true })} scroll={false} aria-current={p.free ? "true" : undefined} className={`${glass.btn} ${p.free ? glass.bright : glass.clear}`}>
          Free
        </Link>
      </div>
      <Days lit={lit === null ? "week" : (lit ?? null)} days={[...days.map((d) => ({ key: d.date, label: d.label, href: dayHref(p, d.date, now) })), { key: "week", label: "All week", href: dayHref(p, null, now) }]}>
        {children}
      </Days>
    </div>
  );
}

const Every = ({ href, children }: { href: string; children: string }) => (
  <li className={m.every}>
    <Link href={href} scroll={false} prefetch={false}>
      {children}
    </Link>
  </li>
);

/** "41 on", at the days' right; heard and not seen on a phone. */
export const Count = ({ children }: { children: React.ReactNode }) => <p className={s.count}>{children}</p>;
