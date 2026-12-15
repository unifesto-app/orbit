"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { CityPicker, useKeptCity } from "../city";
import { Icon } from "../icons";
import s from "./bar.module.css";

// The site's glass tab bar (heyorbit.in redesign, 7 Dec 2026: every full-frame artboard): Home, Search, and the city
// picker (city.tsx), showing the city kept in this browser; a pick opens Explore there. Sticky at the top centre, pinned
// to the bottom on phones. Explore itself is in Home's shell (plan F48 W18), so no tab here is ever the page you're on.

// The URL (path and params) isn't known while a page is prerendered; the city sheet, which shuts when it changes, waits
// for it.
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
  const city = kept ?? undefined;
  const explore = (name: string | null | undefined) => (name ? `/explore?${new URLSearchParams({ in: name })}` : "/explore");

  return (
    <nav className={s.bar} aria-label="Main">
      <div className={s.cap}>
        <Link href="/" className={s.tab}>
          <Icon name="home" />
          Home
        </Link>
        <Link href={explore(kept)} className={s.tab}>
          <Icon name="search" filled />
          Search
        </Link>
      </div>
      {/* The bar outlives the page (it's in the layout), so going Back or anywhere else shuts the sheet. */}
      <CityPicker shutOn={`${path}?${params}`} city={city} onPick={(name) => router.push(explore(name))} className={s.loc}>
        <Icon name="pin" filled />
        <span className={s.locl}>{city ?? "Any city"}</span>
      </CityPicker>
    </nav>
  );
}
