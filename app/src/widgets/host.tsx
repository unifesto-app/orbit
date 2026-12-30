// Gathers what the widgets and the icon's menu show (widgets.ts) whenever the session, the tickets, the inbox or Home's
// near list change, and when the app comes to the front; and opens a menu line's screen. Mounted once at the root, with
// the screens (src/app/_layout.tsx).
import type { EventCard, SlotTicket } from '@orbit/contract';
import * as QuickActions from 'expo-quick-actions';
import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, PixelRatio, Platform, StyleSheet, View } from 'react-native';
import Svg, { Image } from 'react-native-svg';

import { eventsApi } from '../events';
import { onInbox, seatsFreed } from '../inboxStore';
import { api, onSession, widgetsNow } from '../session';
import { slotLive, slotOn, slotsApi } from '../slots';
import { eventStatus, statusEvent } from '../status';
import type { Input, Photo } from './plan';
import { drawWidgets } from './widgets';

let near: readonly EventCard[] | null = null;
/** Home's events near you, as it shows them. */
export function nearIs(list: readonly EventCard[]) {
  near = list;
  soon();
}

// A slot that left the list before its end was released or cancelled by the venue: read once, for which.
let slots: { who: string; had: readonly SlotTicket[]; gone: SlotTicket[] } = { who: '', had: [], gone: [] };
function goneSlots(s: NonNullable<ReturnType<typeof widgetsNow>>, now: number) {
  if (slots.who !== s.who) slots = { who: s.who, had: [], gone: [] };
  const mine = slots;
  if (s.slotsRead)
    for (const x of mine.had) {
      if (s.slots.some((y) => y.id === x.id) || !slotLive(x, now) || s.slotChanged(x.id)) continue; // cancelled here, they know
      void slotsApi(api).one(x.id).then((r) => {
        if (slots !== mine || !r.ok || slotOn(r.data)) return;
        mine.gone.push(r.data);
        soon();
      });
    }
  mine.had = s.slots;
  return mine.gone;
}

// Seats that freed up on an event they wait for, told in the last 2 hours: the event is read once, for whether they still are.
const freed = new Map<string, EventCard | null>();
function freeSeats(now: number): Input['free'] {
  return seatsFreed().flatMap((f) => {
    if (now - f.at > 2 * 3_600_000) return [];
    if (!freed.has(f.id)) {
      freed.set(f.id, null);
      void eventsApi(api).event(f.event).then((r) => {
        if (!r.ok || !['open', 'justAnnounced', 'fillingFast', 'almostFull'].includes(eventStatus(statusEvent(r.data), Date.now()).kind) || r.data.waitlist) return;
        freed.set(f.id, r.data);
        soon();
      });
    }
    const event = freed.get(f.id);
    return event ? [{ event, at: f.at }] : [];
  });
}

let shrink: (p: Photo) => Promise<string | null> = async () => null;
let timer: ReturnType<typeof setTimeout> | undefined;
// Once for a burst of changes.
function soon() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = Date.now();
    const s = widgetsNow();
    drawWidgets(s && { tickets: s.tickets, slots: s.slots, gone: goneSlots(s, now), saved: s.saved, free: freeSeats(now) }, near, shrink);
  }, 100);
}

// A menu line names its screen; nothing it opens acts.
function open(a: QuickActions.Action) {
  const href = a.params?.href;
  if (typeof href === 'string' && href.startsWith('/')) router.navigate(href as Href);
}

export function WidgetHost() {
  useEffect(() => {
    soon();
    if (QuickActions.initial) open(QuickActions.initial);
    const menu = QuickActions.addListener(open);
    const offs = [onSession(soon), onInbox(soon)];
    const app = AppState.addEventListener('change', (s) => s === 'active' && soon());
    return () => {
      menu.remove();
      app.remove();
      offs.forEach((off) => off());
    };
  }, []);
  return <Shrinker />;
}

// Makes a poster's small copy: drawn at 400 px under the screens, then read back as a PNG by react-native-svg, as the app
// has nothing else that resizes a picture.
const LONG = 400;
const SLOW = 15_000;
function Shrinker() {
  const [job, setJob] = useState<(Photo & { done: (png: string | null) => void }) | null>(null);
  const svg = useRef<Svg>(null);
  useEffect(() => {
    shrink = (p) =>
      new Promise((resolve) => {
        const slow = setTimeout(() => done(null), SLOW);
        const done = (png: string | null) => {
          clearTimeout(slow);
          setJob((j) => (j?.done === done ? null : j));
          resolve(png || null);
        };
        setJob({ ...p, done });
      });
    soon();
    return () => {
      shrink = async () => null;
    };
  }, []);
  if (!job) return null;
  const px = job.wide ? { width: LONG, height: LONG * 0.75 } : { width: LONG * 0.75, height: LONG };
  const dp = { width: px.width / PixelRatio.get(), height: px.height / PixelRatio.get() };
  // iOS draws it at the screen's scale, Android pixel for pixel.
  const out = Platform.OS === 'ios' ? { width: Math.floor(dp.width), height: Math.floor(dp.height) } : px;
  return (
    <View style={styles.under} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg key={job.url} ref={svg} {...dp}>
        <Image href={{ uri: job.url }} {...dp} preserveAspectRatio="xMidYMid slice" onLoad={() => setTimeout(() => (svg.current ? svg.current.toDataURL(job.done, out) : job.done(null)), 50)} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ under: { position: 'absolute', top: 0, left: 0, zIndex: -1 } });
