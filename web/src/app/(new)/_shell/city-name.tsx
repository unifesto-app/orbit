"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { cityNamed, exploreHref, readParams } from "../../(home)/explore/params";
import { CityPicker, useKeptCity } from "../../city";
import { DownIcon } from "./icons";
import s from "./navbar.module.css";

const Name = ({ city }: { city: string | null | undefined }) => (
  <>
    <span className={s.name}>{city ?? "Any city"}</span>
    <DownIcon className={s.down} />
  </>
);

// On Explore the city is the address's, as that's what is listed there. Everywhere else it's the one they chose, kept in
// this browser. It reads the address, which a cached page doesn't know, so each has its own boundary, the kept city till
// then.

/** The city as the navbar says it; the painted copies draw it too. */
export function CityName() {
  return (
    <Suspense fallback={<Kept />}>
      <Here />
    </Suspense>
  );
}

const Kept = () => <Name city={useKeptCity()} />;

function Here() {
  const kept = useKeptCity();
  const named = cityNamed(useSearchParams().get("in"));
  return <Name city={usePathname() === "/explore" ? named : kept} />;
}

/** The navbar's city and its sheet. A pick is kept and shown, and on Explore it narrows the page; while Home lists one
 * city's worth it filters nothing there (the owner's second answer). */
export function City() {
  return (
    <Suspense fallback={<Pick city={null} onPick={() => {}} />}>
      <PickHere />
    </Suspense>
  );
}

function PickHere() {
  const router = useRouter();
  const kept = useKeptCity();
  const query = useSearchParams();
  const explore = usePathname() === "/explore";
  const p = readParams(Object.fromEntries(query));
  return <Pick city={explore ? p.in : kept} shutOn={explore ? query.toString() : undefined} onPick={(name) => explore && router.push(exploreHref(p, { in: name }))} />;
}

const Pick = ({ city, shutOn, onPick }: { city: string | null | undefined; shutOn?: string; onPick: (name: string | undefined) => void }) => (
  <CityPicker city={city ?? undefined} shutOn={shutOn} onPick={onPick} className={s.city}>
    <Name city={city} />
  </CityPicker>
);
