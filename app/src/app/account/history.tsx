// History: bookings that are no longer tickets, latest first (GET /me/tickets' past): events that are over, and bookings
// cancelled, by you or the host (Booking doc: "cancelled as plain status text"). The upcoming half is Tickets.
// One you were let in at has Loved it's heart, red once tapped (the API takes a love from someone checked in only).
import { useState } from 'react';
import { View } from 'react-native';

import { Note, SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { toEvent, toHost } from '../../events';
import { EventRow, Failed, Waiting } from '../../rows';
import { loadTickets, useSignedIn, useTickets, useTicketsOnFocus } from '../../session';
import { space } from '../../theme';
import { statusText } from '../../tickets';

export default function History() {
  const signedIn = useSignedIn();
  const mine = useTickets();
  useTicketsOnFocus();
  const [now] = useState(Date.now);
  const list = mine.data?.past ?? [];
  return (
    <AccountPage at="/account/history" title="History">
      {!signedIn ? (
        <SignInNote>Sign in to see your history.</SignInNote>
      ) : !mine.data || !mine.fresh ? (
        mine.error ? <Failed message={mine.error.message} retry={() => void loadTickets()} /> : <Waiting />
      ) : list.length ? (
        <View style={{ marginTop: space.big }}>
          {list.map((t) => (
            <EventRow
              key={t.id}
              event={toEvent(t.event)}
              host={toHost(t.event.host)}
              past
              bare
              went={t.status === 'confirmed' && t.admitted > 0 && Date.parse(t.event.endsAt) <= now}
              now={now}
              tag={statusText(t.status)}
            />
          ))}
        </View>
      ) : (
        <Note>No past events yet.</Note>
      )}
    </AccountPage>
  );
}
