"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useId, useSyncExternalStore, ViewTransition } from "react";
import { flushSync } from "react-dom";

// A photo opens into its event (docs/design/website/explore/explore-motion.html): the card's photo moves and grows into the
// event's own. The event's page is still being read then, so the same photo stands in its place
// until the page is here. A browser without view transitions, or someone who asks for less motion, just gets the page.

type Pressed = { card: string; slug: string; src: string };
let pressed: Pressed | null = null;
const told = new Set<() => void>();
const press = (p: Pressed) => {
  pressed = p;
  for (const f of told) f();
};
const subscribe = (f: () => void) => {
  told.add(f);
  return () => void told.delete(f);
};
const usePressed = () =>
  useSyncExternalStore(
    subscribe,
    () => pressed,
    () => null,
  );

const MOVE = `::view-transition-group(.opening){animation-duration:380ms;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
::view-transition-old(.opening),::view-transition-new(.opening){height:100%;object-fit:cover;animation-duration:380ms}
@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}`;

/** One photo in two places. Only the pressed one is named, so no other photo moves. */
const Same = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <ViewTransition name={on ? "opening" : undefined} share="opening" default="none">
    {children}
  </ViewTransition>
);

/** A card's photo, as a link to its event. */
export function Opens({ slug, src, children, ...link }: { slug: string; src: string | null } & Omit<React.ComponentProps<typeof Link>, "href">) {
  const card = useId();
  const on = usePressed()?.card === card;
  return (
    <Link
      {...link}
      href={`/event/${slug}`}
      onClick={(e) => {
        if (src && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) flushSync(() => press({ card, slug, src }));
      }}
    >
      <style href="opening" precedence="default">{MOVE}</style>
      <Same on={on}>{children}</Same>
    </Link>
  );
}

/** The event's own photo, which it opens into. */
export const Opened = ({ slug, children }: { slug: string; children: React.ReactNode }) => <Same on={usePressed()?.slug === slug}>{children}</Same>;

/** Where that photo will be, while the event is being read: the pressed one, or the page's grey. */
export const Opening = ({ className }: { className: string }) => (
  // The address isn't known while the page is made ahead
  <Suspense fallback={<i className={className} />}>
    <Here className={className} />
  </Suspense>
);

function Here({ className }: { className: string }) {
  const { slug } = useParams();
  const photo = usePressed();
  if (!photo || photo.slug !== slug) return <i className={className} />;
  return (
    <Same on>
      <div className={className}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt="" />
      </div>
    </Same>
  );
}
