// Bookings (Bookings3; Galaxy's /money/bookings): the newest bookings, or found by event, or by person (Users holders
// only, money.ts's findsPeople). GET /galaxy/bookings[?person=|event=], audited, so it reads on opening, on Return, on a
// chip and on a pull only. A confirmed booking's tap opens Cancel (POST /galaxy/bookings/:id/cancel {reason}); the row
// then shows the cancel as the API made it, without a second search.
import type { StaffBooking } from '@orbit/contract';
import { router } from 'expo-router';
import { useState } from 'react';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { bookingChips, bookingRow, bookingSearch, bookingsPath, canCancel, cancelled, cancelLine, cancelWrite } from '../../../../money';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Bookings() {
  const staff = useSession()?.me.staff ?? null;
  const [done, setDone] = useState<Record<string, StaffBooking>>({}); // cancelled here, by id
  const [asking, setAsking] = useState<StaffBooking | null>(null);
  return (
    <Page web="/money/bookings" title="Bookings">
      <PagedList<StaffBooking>
        title="Bookings"
        onBack={back}
        search={bookingSearch}
        chips={bookingChips(staff)}
        read={async ({ chip, q }) => {
          const r = await api.authed<StaffBooking[]>('GET', bookingsPath(chip, q, staff));
          if (r.ok) setDone({}); // a fresh read is the truth
          return r.ok ? { ok: true, data: { items: r.data } } : r;
        }}
        row={(found) => {
          const b = done[found.id] ?? found;
          const x = bookingRow(b);
          return (
            <ListRow
              lead={<Face initials={x.face} />}
              title={x.title}
              sub={x.sub}
              figure={{ value: x.amount }}
              tag={x.tag}
              side={x.side}
              onPress={canCancel(b) ? () => setAsking(b) : undefined}
            />
          );
        }}
        empty="No bookings match."
        failed="Couldn’t load bookings."
      />
      {asking && (
        <ReasonSheet
          key={asking.id}
          open
          onClose={() => setAsking(null)}
          title={`Cancel ${asking.userName ?? 'this booking'}`}
          line={cancelLine(asking)}
          placeholder="Reason"
          confirm="Cancel booking"
          bad
          onConfirm={async (reason) => {
            const w = cancelWrite(asking.id, reason);
            const r = await api.authed<{ ok: true; refunded: boolean }>(w.method, w.path, w.body);
            if (!r.ok) return r.error;
            setDone((d) => ({ ...d, [asking.id]: cancelled(asking) }));
            return null;
          }}
        />
      )}
    </Page>
  );
}
