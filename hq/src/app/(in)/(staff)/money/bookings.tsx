// Bookings (Bookings3; Galaxy's /money/bookings): the newest bookings, or found by event, or by person (Users holders
// only, money.ts's findsPeople). GET /galaxy/bookings[?person=|event=], audited, so it reads on opening, on Return, on a
// pull, and on a chip only while something is searched. A confirmed booking's tap opens Cancel (POST
// /galaxy/bookings/:id/cancel {reason}); the row then shows the cancel as the API made it, without a second search.
// Any other row with a payment opens it, for holders of Payments.
import type { StaffBooking } from '@orbit/contract';
import { router } from 'expo-router';
import { useState } from 'react';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { alreadyCancelled, bookingChips, bookingRow, bookingSearch, bookingsPath, bookingTap, cancelled, cancelLine, cancelWrite, shownBooking } from '../../../../money';
import { openPage, Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Bookings() {
  const staff = useSession()?.me.staff ?? null;
  const [done, setDone] = useState<Record<string, StaffBooking>>({}); // cancelled here, by id (never cleared: shownBooking)
  const [asking, setAsking] = useState<StaffBooking | null>(null); // the last row Cancel opened for, kept so a dismiss keeps its reason
  const [open, setOpen] = useState(false);
  return (
    <Page web="/money/bookings" title="Bookings">
      <PagedList<StaffBooking>
        title="Bookings"
        onBack={back}
        search={bookingSearch}
        chipSearchOnly
        chips={bookingChips(staff)}
        read={async ({ chip, q }) => {
          const r = await api.authed<StaffBooking[]>('GET', bookingsPath(chip, q, staff));
          return r.ok ? { ok: true, data: { items: r.data } } : r;
        }}
        row={(found) => {
          const b = shownBooking(found, done);
          const x = bookingRow(b);
          const tap = bookingTap(b, staff);
          return (
            <ListRow
              lead={<Face initials={x.face} />}
              title={x.title}
              sub={x.sub}
              figure={{ value: x.amount }}
              tag={x.tag}
              side={x.side}
              onPress={
                tap === 'cancel'
                  ? () => {
                      setAsking(b);
                      setOpen(true);
                    }
                  : tap
                    ? () => openPage(tap.open)
                    : undefined
              }
            />
          );
        }}
        empty="No bookings match."
        failed="Couldn’t load bookings."
      />
      {asking && (
        <ReasonSheet
          key={asking.id}
          open={open}
          onClose={() => setOpen(false)}
          title={`Cancel ${asking.userName ?? 'this booking'}`}
          line={cancelLine(asking)}
          placeholder="Reason"
          confirm="Cancel booking"
          bad
          onConfirm={async (reason) => {
            const w = cancelWrite(asking.id, reason);
            const r = await api.authed<{ ok: true; refunded: boolean }>(w.method, w.path, w.body);
            if (!r.ok && !alreadyCancelled(r.error)) return r.error;
            setDone((d) => ({ ...d, [asking.id]: cancelled(asking) }));
            return null;
          }}
        />
      )}
    </Page>
  );
}
