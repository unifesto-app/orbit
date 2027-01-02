// The morning after, at the front of Home's stack (APP54 S18): thanks for coming, with no colour left in its photo. They say
// they loved it, or not now; a love can say what was good, or be taken back. A meetup has its room to go back to instead.
import type { EventCard } from '@orbit/contract';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { Pass, type PassAct } from '../look/Pass';
import type { Picture } from '../look/Photo';
import { offerFollow, sayWhy } from '../rows';
import { setLoved, useLoved } from '../session';
import { answer, shown } from './thanked';

/** What a screen reader hears as it comes to the front. */
export const afterTitle = (e: Pick<EventCard, 'title'>) => `Thanks for coming to ${e.title}`;

export function AfterPass({ event: e, who, picture, now, width, height }: { event: EventCard; who: string; picture: Picture; now: number; width: number; height: number }) {
  const loved = useLoved(e.id);
  useEffect(() => shown(who, e.id, now), [e.id, now, who]);
  const love = (on: boolean) => {
    setLoved(e.id, on);
    answer(who, e.id, now, true);
    if (on) void offerFollow(e); // whoever was on it, if they don't follow them yet
  };
  const acts: PassAct[] = e.inRoom
    ? [{
        label: 'See who was there', main: true,
        onPress: () => {
          answer(who, e.id, now, true); // it's still there when they come back from the room
          router.push(`/room/${e.id}`);
        },
      }]
    : loved
      ? [{ label: 'What was good?', main: true, onPress: () => sayWhy(e.id) }, { label: 'Take it back', says: `Take back that you loved ${e.title}`, onPress: () => love(false) }]
      : [{ label: 'Loved it', says: `I loved ${e.title}`, main: true, onPress: () => love(true) }, { label: 'Not now', onPress: () => answer(who, e.id, now) }];
  return (
    <Pass
      picture={picture}
      on="over"
      width={width}
      height={height}
      name={loved && !e.inRoom ? `You loved ${e.title}` : afterTitle(e)}
      line={e.inRoom ? 'Its room stays open for a week.' : loved ? `Counted for ${e.host.name}.` : `Your answer counts for ${e.host.name}.`}
      acts={acts}
      onOpen={() => router.push(`/event/${e.slug}`)}
    />
  );
}
