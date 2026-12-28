// A slot you booked at a place to play (APP42; boards A10, owner-approved 29 Dec 2026): the event ticket's Pearl face
// (src/pearl.tsx) with the slot's facts. Its QR and code for the counter, what's booked, the venue on the stub, which
// opens its page; then what was paid and until when it can be cancelled, which its sheet does (src/app/slot-cancel/[id].tsx).
// Opened from Tickets, Home, the Booked push, and the Book a slot sheet once it's booked.
// It's the API's (GET /me/slots/:id), with the phone's copy (src/session.ts keepSlot) drawn while it loads or with no
// signal. Cancelled, or released by the venue, it says so where the QR was. The screen is at full brightness while the QR
// shows and the slot isn't over.
import { formatPrice, type SlotTicket } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Page, Pill, SignInNote } from '../../account/kit';
import { cabLink, calendarLink } from '../../account/rules';
import { useBright } from '../../bright';
import { toHost } from '../../events';
import { FactCard } from '../../fact';
import { useLoad } from '../../load';
import { openLink } from '../../openLink';
import { Detail, LastPill, mapsUrl, TicketPage, useActions } from '../../pearl';
import { Failed, Monogram, NotFound, Waiting } from '../../rows';
import { api, keepSlot, keptSlot, real, useChangedSlot, useSession, useSignedIn } from '../../session';
import { cancelLine, latestSlot, slotCan, slotLabel, slotLive, slotOf, slotOn, slotsApi, slotStatus } from '../../slots';
import { checkInLine } from '../../tickets';

export default function SlotTicketPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSignedIn();
  if (!signedIn)
    return (
      <Page title="Ticket">
        <SignInNote>Sign in to see this ticket.</SignInNote>
      </Page>
    );
  return real(id) ? <Live id={id} /> : <NotFound what="ticket" />;
}

function Live({ id }: { id: string }) {
  const me = useSession()?.me.id ?? '';
  const page = useLoad(`slot-ticket|${me}|${id}`, () => slotsApi(api).one(id));
  const changed = useChangedSlot(id); // cancelled on the sheet over this page
  const read = latestSlot(page.data, changed);
  useEffect(() => {
    if (read) keepSlot(read);
  }, [read]);
  const s = read ?? (page.status === 404 ? null : keptSlot(id)); // the phone's copy until the answer comes
  if (!s) return page.status === 404 ? <NotFound what="ticket" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
  return <Shown s={s} />;
}

function Shown({ s }: { s: SlotTicket }) {
  const { size, row } = useActions();
  const holder = useSession()?.me.name;
  // The clock moves on while it's open at the counter: the cut-off passes, and it ends.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const live = slotLive(s, now);
  useBright(live);
  const { name, slug } = s.venue;
  const what = slotOf(s);
  const when = slotLabel(s, now);
  const place = [name, s.address, s.area].filter(Boolean).join(', ');
  const cancel = cancelLine(s, now);
  const checkIn = checkInLine({ quantity: s.count, admitted: s.admitted, checkedInAt: s.checkedInAt });

  return (
    <TicketPage
      face={{
        qr: s.qr, code: s.code, gives: what, checkIn, status: slotStatus(s),
        picture: <Monogram mark={toHost(s.venue)} size={60} />, title: name, when, area: s.area,
        soon: live && !checkIn && Date.parse(s.start) > now,
        label: `${name}, ${when}, ${s.area}`, hint: 'Opens the venue', onPress: () => router.push(`/host/${slug}`),
      }}>
      <FactCard flush>
        {!!holder && <Detail label="Holder" value={holder} />}
        <Detail label="Where" value={s.address} />
        <Detail label="Paid" value={s.paid ? formatPrice(s.paid.amountPaise) : 'Free'} />
        {cancel && <Detail label="Cancel" value={cancel} />}
        {!slotOn(s) && s.refundPaise > 0 && <Detail label="Refund" value={formatPrice(s.refundPaise)} />}
      </FactCard>

      {live && (
        <View style={row}>
          <Pill label="Add to calendar" size={size} onPress={() => openLink(calendarLink({ title: `${what} at ${name}`, startsAt: s.start, endsAt: s.end, place }))} />
          <Pill label="Directions" size={size} onPress={() => openLink(mapsUrl(place))} />
          <Pill label="Book a cab" size={size} onPress={() => openLink(cabLink({ name, address: s.address, lat: s.lat, lng: s.lng }))} />
        </View>
      )}

      {slotCan(s, now) && (
        <LastPill>
          <Pill label="Cancel booking" size="wide" onPress={() => router.push(`/slot-cancel/${s.id}`)} />
        </LastPill>
      )}
    </TicketPage>
  );
}
