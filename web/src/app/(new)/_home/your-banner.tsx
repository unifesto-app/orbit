"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useKeptCity } from "../../city";
import glass from "../_shell/glass.module.css";
import { useKnown, useMe } from "../_shell/who";
import s from "./banner.module.css";
import type { Said } from "./banners";
import cityTall from "./city-tall.webp";
import cityWide from "./city-wide.webp";
import { forYou } from "./for-you";

/** Over the brand line, for whoever has no ticket today (ticket-banner.tsx goes first): a host they follow, a kind they
 * picked, or the city they chose. It lies in the line's own box, so nothing under it moves. It waits until it's known who
 * is looking, so one never gives way to another. `young`: each city's as someone under 21 has it, where that differs, null with nothing left. */
export function YourBanner({ cities, young }: { cities: Record<string, Said>; young: Record<string, Said | null> }) {
  const mine = useMe();
  const known = useKnown();
  const city = useKeptCity();
  const [answer, setAnswer] = useState<{ city: string | null; said: Said | null }>();
  const yours = answer?.city === city ? answer?.said : undefined; // undefined until it's answered, for the city chosen now
  const asks = mine !== null && mine.ticket !== undefined && !mine.ticket; // signed in, and no ticket today
  const at = mine?.at;
  useEffect(() => {
    if (!asks) return;
    let live = true;
    const hear = (x: Said | null | undefined) =>
      live && setAnswer((was) => (x !== undefined ? { city, said: x } : was?.city === city ? was : { city, said: null })); // not read: as it was
    forYou(city).then(hear, () => hear(undefined));
    return () => {
      live = false;
    };
  }, [asks, at, city]);
  // Signed out, or someone else: nothing of the last one's stays
  const who = mine ? (mine.initials ?? "") + (mine.first ?? "") : null;
  const [whose, setWhose] = useState(who);
  if (who !== whose) {
    setWhose(who);
    setAnswer(undefined);
  }

  if (!known || mine?.ticket || (asks && yours === undefined)) return null;
  const under = mine !== null && mine.young !== false; // or their age couldn't be read
  const here = city ? (under && city in young ? young[city] : cities[city]) : undefined;
  const said = (asks && yours) || here;
  if (!said) return null;
  return (
    <div key={said.href} className={s.yours}>
      {said === here ? (
        <picture>
          <source media="(width >= 1080px)" srcSet={cityWide.src} />
          <img src={cityTall.src} alt="" />
        </picture>
      ) : (
        said.pic && (
          <div className={s.pic}>
            {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={said.pic} alt="" />
          </div>
        )
      )}
      <div className={s.words}>
        {/* Over about 34 letters it's three lines on a phone, and leaves the line under it two */}
        <h2 data-long={said.title.length > 44 ? "" : undefined} data-three={said.title.length > 34 ? "" : undefined}>
          {said.title}
        </h2>
        <p>{said.line}</p>
      </div>
      <Link href={said.href} className={`${glass.btn} ${glass.clear}`}>
        {said.button}
      </Link>
    </div>
  );
}
