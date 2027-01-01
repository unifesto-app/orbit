"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { keepCity, keptCity } from "../../city";
import { exploreHref, type Params, query } from "./params";

/** A city picked on Home, or on an earlier visit, is picked here too, unless the address names one (the owner's answer, 2
 * Jan 2027). It's kept in the browser, so the page comes first and then narrows. */
export function Kept({ p }: { p: Params }) {
  const router = useRouter();
  const to = p.in ? null : query(p);
  useEffect(() => {
    if (to === null) return;
    const city = keptCity();
    if (city) router.replace(exploreHref(p, { in: city, venues: p.venues }), { scroll: false });
  }, [to]); // eslint-disable-line react-hooks/exhaustive-deps -- the address, not the object it was read into
  return null;
}

/** Every city: the one kept goes too, or it would come straight back. */
export const LetGo = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <Link href="/explore" scroll={false} className={className} onClick={() => keepCity(undefined)}>
    {children}
  </Link>
);
