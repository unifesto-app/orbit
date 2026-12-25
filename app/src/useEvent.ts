// One event for a screen, from GET /public/events/:slug (an old slug too).
// `screen` is what to draw while there's no event: the empty ground, Not found, or the failure with Try again; `loading` while the first answer is on its way,
// for a page that draws its own.
import { createElement, type ReactNode } from 'react';

import { type Event, eventsApi, type Host, toEvent, toHost } from './events';
import { useLoad } from './load';
import { Failed, NotFound, Waiting } from './rows';
import { api } from './session';

type Found = { e: Event; host: Host; now: number; loading?: undefined; screen?: undefined };
type Missing = { e?: undefined; host?: undefined; now?: undefined; loading: boolean; screen: ReactNode };

export function useEvent(slug: string): (Found | Missing) & { slug: string } {
  const page = useLoad(`event|${slug}`, () => eventsApi(api).event(slug));
  if (page.data) return { slug: page.data.slug, e: toEvent(page.data), host: toHost(page.data.host), now: Date.now() };
  const screen = page.status === 404 ? createElement(NotFound, { what: 'event' }) : page.error ? createElement(Failed, { message: page.error.message, retry: page.reload }) : createElement(Waiting);
  return { slug, loading: !page.error, screen };
}
