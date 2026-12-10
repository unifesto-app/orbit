"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { CityPicker, useKeptCity } from "../city";
import { Icon } from "../icons";
import s from "./bar.module.css";
import { cityNamed } from "./explore/params";

// The site's glass tab bar (heyorbit.in redesign, 7 Dec 2026: every full-frame artboard): Home, Search, and the city
// picker (city.tsx). On /explore the URL's `in` says the city; elsewhere, the one kept in this browser. Sticky at the
// top centre, pinned to the bottom on phones.

// The URL (path and params) isn't known while a page is prerendered, so until it is the bar draws with no tab lit.
export function TabBar() {
  return (
    <Suspense fallback={<Bar path={null} params={null} />}>
      <WithParams />
    </Suspense>
  );
}

function WithParams() {
  return <Bar path={usePathname()} params={useSearchParams()} />;
}

function Bar({ path, params }: { path: string | null; params: URLSearchParams | null }) {
  const router = useRouter();
  const kept = useKeptCity();
  const onExplore = path === "/explore";
  const city = onExplore ? cityNamed(params?.get("in")) : (kept ?? undefined);
  // On Explore the rest of the search stays; anywhere else it opens Explore in that city.
  const pick = (name: string | undefined) => {
    const next = new URLSearchParams(onExplore ? (params ?? undefined) : undefined);
    if (name) next.set("in", name);
    else next.delete("in");
    const qs = next.toString();
    router.push(qs ? `/explore?${qs}` : "/explore");
  };

  return (
    <nav className={s.bar} aria-label="Main">
      <div className={s.cap}>
        <Link href="/" className={path === "/" ? `${s.tab} ${s.on}` : s.tab} aria-current={path === "/" ? "page" : undefined}>
          <Icon name="home" />
          Home
        </Link>
        <Link
          href={kept ? `/explore?${new URLSearchParams({ in: kept })}` : "/explore"}
          className={onExplore ? `${s.tab} ${s.on}` : s.tab}
          aria-current={onExplore ? "page" : undefined}
        >
          <Icon name="search" filled />
          Search
        </Link>
      </div>
      {/* The bar outlives the page (it's in the layout), so going Back or anywhere else shuts the sheet. */}
      <CityPicker shutOn={`${path}?${params}`} city={city} onPick={pick} className={s.loc}>
        <Icon name="pin" filled />
        <span className={s.locl}>{city ?? "Any city"}</span>
      </CityPicker>
    </nav>
  );
}
