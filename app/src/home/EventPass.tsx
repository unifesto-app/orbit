// An event on Home's stack (APP54 S14): which words and buttons its pass has. What it looks like is src/look/Pass.tsx.
import { formatPrice } from '@orbit/contract';
import { router } from 'expo-router';

import { ageTag, type Event, type Host } from '../events';
import { passNote } from '../labels';
import { Pass, type PassAct } from '../look/Pass';
import type { Picture } from '../look/Photo';
import { hourOf } from '../look/sizes';
import { needsAccount, tapSave, useSaved } from '../session';
import { bookAction, eventStatus, isNews, seatsLine } from '../status';
import { kmWords, placeWords, whenWords } from './words';

/** An event's picture: its 4:3 one, else its poster whole, else its host's initials. */
export const pictureOf = (e: Pick<Event, 'wide' | 'poster'>, host: Pick<Host, 'initials'>): Picture => {
  const poster = e.poster.source as { uri?: string };
  return e.wide ? { source: e.wide.source, shape: 'wide', initials: host.initials } : { source: poster.uri ? e.poster.source : null, shape: 'tall', initials: host.initials };
};
/** What sign-in shows of an event they were about to do something with. */
export const tappedOf = (e: Event) => ({ name: e.title, photo: ((e.wide?.source ?? e.poster.source) as { uri?: string }).uri || undefined });

// At this width the buttons stand beside the words and there's room for the venue alone (home-tablet-wide).
const brief = (width: number) => width >= 600 && width < 630;

/** `ticket`: the id of theirs for it. `offline`: it's from the phone's own copy, which can't sell anything.
 * `quiet`: the page's one bright button is somewhere else. */
export function EventPass({ event: e, host, now, width, height, city, ticket, promoted = false, offline = false, quiet = false }: { event: Event; host: Host; now: number; width: number; height: number; city: boolean; ticket?: string; promoted?: boolean; offline?: boolean; quiet?: boolean }) {
  const saved = useSaved(e.id);
  const status = eventStatus(e, now);
  const start = Date.parse(e.startsAt);
  const when = whenWords(start, e.endsAt ? Date.parse(e.endsAt) : undefined, now);
  const book = bookAction(status, !e.pricePaise);
  const label = status.kind === 'waitlist' ? book.label : e.pricePaise ? `Book ${formatPrice(e.pricePaise)}` : 'Register';
  // With a ticket there's nothing to book or to keep for later: the ticket is what it opens.
  const acts: PassAct[] = ticket !== undefined ? [{ label: 'Open ticket', says: `Open your ticket, ${e.title}`, main: true, onPress: () => router.push(`/ticket/${ticket}`) }] : [
    ...(book.can ? [{ label, says: `${label}, ${e.title}`, main: !quiet, disabled: offline, onPress: () => needsAccount(() => router.push(`/book/${e.slug}`), { verb: 'book', ...tappedOf(e) }) }] : []),
    { label: saved ? 'Saved' : 'Save', says: saved ? `Saved, ${e.title}` : `Save ${e.title}`, onPress: () => tapSave(e.id, !saved, false, tappedOf(e)) },
  ];
  return (
    <Pass
      picture={pictureOf(e, host)}
      on={hourOf(start)}
      width={width}
      height={height}
      name={e.title}
      start={when.start}
      until={when.until}
      place={placeWords({ venue: e.venue.name, area: brief(width) ? '' : e.area, city: e.city }, city)}
      km={kmWords(e.km)}
      by={{ name: host.name, onPress: () => router.push(`/host/${host.slug}`) }}
      note={passNote({ going: ticket !== undefined, promoted, age: ageTag(e), seats: seatsLine(e, status), status: isNews(status) ? status.short : undefined })}
      acts={acts}
      onOpen={() => router.push(`/event/${e.slug}`)}
    />
  );
}
