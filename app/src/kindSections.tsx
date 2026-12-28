// The event page's own sections for each kind of event (owner, 19 Nov 2026: detail screens for Standup Comedy, Musical
// Jams, Hackathons, Meetups and Fests; the flow-doc decisions behind it are in src/kinds.ts). Each is a
// heading and an outlined text card of facts: text only, no icons in cards. Loved it, after the show, is for every kind
// (owner, same day: "Loved it for all"), so nothing here gates it.
import { router } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Fact, FactCard } from './fact';
import { festDays, hackathonOf, languageOf, runtime, withActs } from './kinds';
import type { Event } from './events';
import { Block } from './rows';
import { color, font } from './theme';

// "with [act]" under "by [host]" (Discover 23): up to three names, each opening the act's page, then "+N".
export function WithActs({ event: { acts: list = [] } }: { event: Pick<Event, 'acts'> }) {
  if (list.length === 0) return null;
  const { names, more } = withActs(list);
  return (
    <Text style={styles.with}>
      with{' '}
      {names.map((h, i) => (
        <Fragment key={h.id}>
          {i > 0 && ', '}
          <Text style={styles.act} onPress={() => router.push(`/host/${h.slug}`)} accessibilityRole="link">
            {h.name}
          </Text>
        </Fragment>
      ))}
      {more > 0 && ` +${more}`}
    </Text>
  );
}

// Its sections in order, for the page to lay out: one under another on the phone, in columns on a tablet (owner, 24 Dec
// 2026). Its data is its `details` (each kind's own keys), on the full read only. Its language
// and age, outside comedy's card, get their own.
export function kindSections(e: Event, past: boolean): ReactNode[] {
  const language = languageOf(e);
  return [
    ...kindFacts(e, past),
    (!!e.minAge || !!language) && e.category !== 'comedy' && (
      <Facts key="know" title="Good to know">
        {!!language && <LanguageFact language={language} />}
        {!!e.minAge && <AgeFact age={`${e.minAge}+`} />}
      </Facts>
    ),
  ].filter(Boolean);
}

function kindFacts(e: Event, past: boolean): ReactNode[] {
  switch (e.category) {
    case 'comedy':
      return showFacts(e);
    case 'jams':
      return jamFacts(e);
    case 'hackathons':
      return hackathonFacts(e, past);
    case 'meetups':
      return meetupFacts(e);
    case 'fests':
      return festFacts(e);
    default:
      return [];
  }
}

// A heading over a card of facts.
export const Facts = ({ title, children }: { title: string; children: ReactNode }) => (
  <Block title={title}>
    <FactCard flush>{children}</FactCard>
  </Block>
);

const AgeFact = ({ age }: { age: string }) => <Fact label="Age" value={`${age} only`} note="Bring a photo ID" />;
const LanguageFact = ({ language }: { language: string }) => <Fact label="Language" value={language} />;

function showFacts(e: Event): ReactNode[] {
  const d = e.details;
  if (!d) return [];
  const language = languageOf(e);
  return [
    <Facts key="The show" title="The show">
      <Fact label="Runs" value={runtime(e.startsAt, e.endsAt!)} />
      {!!language && <LanguageFact language={language} />}
      {!!e.minAge && <AgeFact age={`${e.minAge}+`} />}
      {d.seating && <Fact label="Seats" value={d.seating} />}
    </Facts>,
  ];
}

function jamFacts(e: Event): ReactNode[] {
  const d = e.details;
  if (!d) return [];
  return [
    <Facts key="The jam" title="The jam">
      {d.style && <Fact label="Playing" value={d.style} />}
      {d.bring && <Fact label="Bring" value={d.bring} />}
      {d.onSite && <Fact label="There already" value={d.onSite} />}
      <Fact label="Runs" value={runtime(e.startsAt, e.endsAt!)} />
    </Facts>,
  ];
}

// Before it: how teams and rounds work, the tracks, the prizes and how it's judged, with how many teams are in but never
// who (Running hackathons 4, 5). The event's judges and mentors show in its
// people list (owner, 19 Nov 2026: "Keep them shown", over Running hackathons 11, which named judges to the host only).
// Only the cards it has something for, and no winners yet (13; not built).
function hackathonFacts(e: Event, past: boolean): ReactNode[] {
  if (!e.details) return [];
  const h = hackathonOf(e.details, e.teams ?? null);
  const count = h.teams === null ? undefined : past ? `${h.teams} teams took part` : `${h.teams} teams in so far`;
  const size = h.team && (h.team[0] === h.team[1] ? `${h.team[0]} people` : `${h.team[0]} to ${h.team[1]} people`);
  return [
    (size || count || h.rounds.length > 0) && (
      <Facts key="How it works" title="How it works">
        {(size || count) && <Fact label="Teams" value={size ?? count!} note={size ? count : undefined} />}
        {h.rounds.map((r, i) => (
          <Fact key={`${i}-${r.name}`} label={`Round ${i + 1}`} value={r.name} note={r.when} />
        ))}
      </Facts>
    ),
    h.tracks.length > 0 && (
      <Facts key="Tracks" title="Tracks">
        {h.tracks.map((t, i) => (
          <Fact key={`${i}-${t.name}`} value={t.name} note={t.brief} />
        ))}
      </Facts>
    ),
    h.prizes.length > 0 && (
      <Facts key="Prizes" title="Prizes">
        {h.prizes.map((p, i) => (
          <Fact key={`${i}-${p.place}`} label={p.place} value={p.prize} />
        ))}
      </Facts>
    ),
    h.criteria.length > 0 && (
      <Facts key="Judged on" title="Judged on">
        {h.criteria.map((c, i) => (
          <Fact key={`${i}-${c.name}`} label={`${c.weight}%`} value={c.name} />
        ))}
      </Facts>
    ),
  ].filter(Boolean);
}

// One line about the room (inRoom 15): no names or counts here. Once you were let in, the room opens from Orbit's Thanks
// for coming, on Home and on the event page (inRoom 3: you tap to join; nobody's in it till they do); its Open the room
// pill here moved into that bubble with the event page's Take 1 (19 Nov 2026).
function meetupFacts(e: Event): ReactNode[] {
  if (!e.inRoom) return [];
  return [
    <Facts key="Meet people here" title="Meet people here">
      <Fact
        label="inRoom"
        value="See who’s here once you’re checked in"
        note="Join the room once you’re in and swap ways to reach each other. It stays open for a week after."
      />
    </Facts>,
  ];
}

// A fest is one event on Home and Search: its kind, its days and what's on. Its kind and highlights are its details, its
// days from its start and end; its insides draw on the event page (X14), and one-tap group booking isn't built yet.
function festFacts(e: Event): ReactNode[] {
  const d = e.details;
  if (!d) return [];
  return [
    <Facts key="The fest" title="The fest">
      {d.festType && <Fact label="Kind of fest" value={d.festType} />}
      <Fact label="When" value={festDays(e.startsAt, e.endsAt!)} />
      {!!d.highlights?.length && <Fact label="What’s on" value={d.highlights.join('\n')} />}
    </Facts>,
  ];
}

const styles = StyleSheet.create({
  // Under the title, left like the page's head since its Take 1 (19 Nov 2026).
  with: { marginTop: 4, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.secondary },
  act: { color: color.text },
});
