// Gathers what the widgets and the icon's menu show (widgets.ts) whenever the session, the tickets, the inbox or Home's
// near list change, and when the app comes to the front; and opens a menu line's screen. Mounted once at the root, with
// the screens (src/app/_layout.tsx).
import type { EventCard, SlotTicket } from '@orbit/contract';
import * as QuickActions from 'expo-quick-actions';
import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { eventsApi } from '../events';
import { onInbox, seatsFreed } from '../inboxStore';
import { ENV } from '../push';
import { api, loadTickets, onSession, signInNow, ticketsAskedAt, widgetsNow } from '../session';
import { slotLive, slotOn, slotsApi } from '../slots';
import { eventStatus, statusEvent } from '../status';
import { type Hold, type Input, loadDue } from './plan';
import { teller } from './tell';
import { drawWidgets, liveList, whenLiveToken } from './widgets';

let near: readonly EventCard[] | null = null;
/** Home's events near you, as it shows them. */
export function nearIs(list: readonly EventCard[]) {
  near = list;
  soon();
}

let hold: Hold | null = null;
/** The priced slot the Book a slot sheet holds; null once it's paid, let go, or the sheet has closed. It's drawn later,
 * on a timer, so nothing here can reach the hold or its payment. */
export function holdIs(h: Hold | null) {
  hold = h;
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
  // One its own page read as gone, still in the list from before.
  for (const x of s.slots) if (!slotOn(x) && !s.slotChanged(x.id) && !mine.gone.some((y) => y.id === x.id)) mine.gone.push(x);
  mine.had = s.slots.filter(slotOn);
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

// The API moves the running card on, and ends it, while the app is closed.
const tell = teller({ who: signInNow, list: liveList, put: (running) => api.authed('PUT', '/me/live-activities', { app: 'orbit', env: ENV, running }) });
whenLiveToken(() => void tell());

let front = false; // just come to the front
let timer: ReturnType<typeof setTimeout> | undefined;
let later: ReturnType<typeof setTimeout> | undefined; // the Live Activity's next change, while the app is open
// Once for a burst of changes.
function soon() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = Date.now();
    const s = widgetsNow();
    if (s === undefined) return; // can't tell: what's up stays
    const again = drawWidgets(s && { tickets: s.tickets, slots: s.slots.filter(slotOn), gone: goneSlots(s, now), saved: s.saved, free: freeSeats(now) }, near, hold);
    void tell(front);
    front = false;
    clearTimeout(later);
    if (again !== null) later = setTimeout(soon, Math.min(again - Date.now(), 86_400_000)); // a longer one overflows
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
    const app = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      front = true;
      soon(); // the Live Activity only if what's known changed: the API may have moved it on since
      // Cancelled, moved or passed on since: read again, and drawn again once it's in.
      if (loadDue(ticketsAskedAt(), Date.now())) void loadTickets();
    });
    return () => {
      menu.remove();
      app.remove();
      offs.forEach((off) => off());
    };
  }, []);
  return null;
}
