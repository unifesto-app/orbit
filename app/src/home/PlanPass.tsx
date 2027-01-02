// Today's ticket or slot at the front of Home's stack (APP54 S17): how long till it starts, and the way there.
import { type Href, router } from 'expo-router';

import { Pass } from '../look/Pass';
import type { Picture } from '../look/Photo';
import { hourOf } from '../look/sizes';
import { openLink } from '../openLink';
import { mapsUrl } from '../pearl';
import { slotOf } from '../slots';
import { checkInLine } from '../tickets';
import type { Plan } from './plans';
import { inWords, kmWords, placeWords, whenWords } from './words';

export function PlanPass({ plan: p, picture, km, now, width, height }: { plan: Plan; picture: Picture; km?: number; now: number; width: number; height: number }) {
  const when = whenWords(p.start, p.end, now);
  const at = p.slot ? { venue: p.slot.venue.name, address: p.slot.address } : p.event.place;
  const inside = p.ticket && checkInLine({ ...p.ticket, checkedInAt: null });
  const open = { label: p.slot ? 'Open slot' : 'Open ticket', says: `Open your ticket, ${p.title}`, onPress: () => router.push(p.href as Href) };
  return (
    <Pass
      picture={picture}
      on={hourOf(p.start)}
      width={width}
      height={height}
      name={p.title}
      start={when.start}
      until={when.until}
      place={p.slot ? [slotOf(p.slot), p.slot.area].join(', ') : p.event.place ? placeWords({ venue: p.event.place.venue, area: p.event.place.area }, false) : 'Online'}
      km={kmWords(km)}
      by={p.event && { name: p.event.host.name, onPress: () => router.push(`/host/${p.event.host.slug}`) }}
      note={inside ?? inWords(p.start, now) ?? 'On now'}
      acts={at ? [{ label: 'Directions', says: `Directions to ${at.venue}`, onPress: () => openLink(mapsUrl(`${at.venue}, ${at.address}`)) }] : [open]}
      onOpen={() => router.push((p.slot ? p.href : `/event/${p.event.slug}`) as Href)}
    />
  );
}
