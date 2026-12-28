// Tickets: the viewer's upcoming bookings, soonest first (Booking doc, The ticket: "Upcoming and Past"; the past half
// is History), from GET /me/tickets, with the slots booked at places to play among them (GET /me/slots, APP42); with no
// signal, the ones kept on the phone (Try again only when none are). Each row opens its ticket (src/app/ticket/[id].tsx,
// src/app/slot-ticket/[id].tsx). Signed out, a line and Sign in.
import { router } from 'expo-router';
import { View } from 'react-native';

import { Empty, GhostTicket } from '../../account/empty';
import { SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { toEvent, toHost } from '../../events';
import { EventRow, Failed, SlotRow, Waiting } from '../../rows';
import { loadTickets, useSlots, useTickets, useSignedIn, useTicketsOnFocus } from '../../session';
import { goingTo, listState } from '../../slots';
import { space } from '../../theme';

export default function Tickets() {
  const signedIn = useSignedIn();
  const mine = useTickets();
  useTicketsOnFocus();
  const slots = useSlots();
  const now = Date.now();
  const list = goingTo(mine.data?.upcoming ?? [], (t) => t.event.startsAt, slots.data, now);
  const state = listState(mine, slots, list.length);
  return (
    <AccountPage at="/account/tickets" title="Tickets">
      {!signedIn ? (
        <SignInNote>Sign in to see your tickets.</SignInNote>
      ) : (
        <>
          {list.length > 0 && (
            <View style={{ marginTop: space.big }}>
              {list.map(({ id, event: t, slot }) =>
                slot ? (
                  <SlotRow key={id} slot={slot} />
                ) : (
                  <EventRow key={id} event={toEvent(t.event)} host={toHost(t.event.host)} past now={now} onPress={() => router.push(`/ticket/${id}`)} />
                ),
              )}
            </View>
          )}
          {state.is === 'failed' && <Failed message={state.message} retry={() => void loadTickets()} />}
          {state.is === 'wait' && <Waiting />}
          {state.is === 'empty' && <Empty art={<GhostTicket />} title="No tickets yet" aside="see you soon" />}
        </>
      )}
    </AccountPage>
  );
}
