// The Fee plan sheet (Play Partner canvas, page "New look", NewFeePlan, approved 23 Dec 2026; plan NB28 PLAY9a), from
// Money's Change, for the venue's Admins: the two plans as chips, an hour of the venue's first priced kind on the one
// picked (what players pay and what the venue gets, each with its sum: src/money.ts onPrice, on the contract's feeTerms
// as the API charges a slot), and Switch, then Tap again, which sends PATCH /hosts/:id { feePlan } (Admins only,
// audited). A switch counts for new bookings; each booking keeps the plan it was made on.
// Event Partner's Money opens it too (EVENT7; no board of its own, so Play Partner's with a ticket for the hour): the host
// from the `hostId` param, and a ₹1,200 ticket on the plan picked, as the Money board's Fee plan row reads it. Play Partner's
// venue comes from Station's state, which only Play Partner has, so each app mounts its own half.
import { FEE_PLANS } from '@orbit/contract';
import { Figures, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useHostMoney } from '../hostMoney';
import { ARM_FOR, tapCancel } from '../launch/cancel';
import { TICKET } from '../launch/money';
import { onPrice, type Plan, planName, rupees } from '../money';
import { api } from '../session';
import { sampleHour } from '../station/money';
import { useVenue } from '../station/state';
import { Chip, close, Sheet, SheetSays } from '../station/ui';
import { isStation } from '../variant';

const PLANS = Object.keys(FEE_PLANS) as Plan[];

type Example = { label: ReactNode; price: number } | null;
type Words = { pay: string; done: string; picked: string };
const VENUE: Words = {
  pay: 'Players pay',
  done: 'New bookings pay this. Ones already made keep the plan they were made on.',
  picked: 'For new bookings, on every kind. Ones already made keep their plan.',
};
const EVENTS: Words = {
  pay: 'Buyers pay',
  done: 'New tickets pay this. Ones already sold keep the plan they were sold on.',
  picked: 'For new tickets, on every event. Ones already sold keep their plan.',
};

export default function FeePlan() {
  return isStation ? <VenueFeePlan /> : <HostFeePlan />;
}

/** Event Partner's: the host from the route, a ₹1,200 ticket. */
function HostFeePlan() {
  const { hostId } = useLocalSearchParams<{ hostId?: string }>();
  return hostId ? <FeePlanSheet hostId={hostId} example={{ label: <Figures show>{`A ${rupees(TICKET)} ticket`}</Figures>, price: TICKET }} words={EVENTS} /> : null;
}

/** Play Partner's: the venue's Admins, an hour of its first priced kind. */
function VenueFeePlan() {
  const { role, seat, venue } = useVenue();
  useEffect(() => {
    if (role !== 'admin') close(); // a Desk seat has no Money, nor a deep link here
  }, [role]);
  const hostId = role === 'admin' ? seat?.hostId : null;
  if (!hostId) return null;
  const hour = sampleHour(venue.types);
  return <FeePlanSheet hostId={hostId} example={hour && { label: `An hour of ${hour.name}`, price: hour.price }} words={VENUE} />;
}

function FeePlanSheet({ hostId, example, words }: { hostId: string; example: Example; words: Words }) {
  const money = useHostMoney(hostId);
  const [pick, setPick] = useState<Plan | null>(null);
  // Switch's first tap arms; the rest of a double tap does nothing, a second tap after it and within ARM_FOR switches.
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Plan | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);
  const m = money.data;
  if (!m)
    return (
      <Sheet title="Fee plan">
        {money.error ? (
          money.status === 0 ? (
            <SheetSays text="Can’t reach Orbit." answers={[{ label: 'Try again', onPress: money.reload }]} />
          ) : (
            <Failed title="Couldn’t load your fee plan" onRetry={money.reload} />
          )
        ) : (
          <Loading label="Loading your fee plan" style={st.loading}>
            <Skeleton width={220} height={36} round />
            <Skeleton width="100%" height={64} />
            <Skeleton width="100%" height={64} />
            <Skeleton width="100%" height={64} />
          </Loading>
        )}
      </Sheet>
    );
  const now = m.plan;
  const shown = done ?? pick ?? now;
  const on = example && onPrice(example.price, shown, m.feeIncluded);
  const send = async () => {
    if (sending.current) return;
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) return;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    const r = await api.authed('PATCH', `/hosts/${hostId}`, { feePlan: shown });
    sending.current = false;
    setBusy(false);
    if (r.ok) setDone(shown);
    else setSaid(r.status === 0 ? 'Can’t reach Orbit. Try again.' : r.error.message);
  };
  const says = said ?? (done ? words.done : shown !== now ? words.picked : null);

  return (
    <Sheet title={done ? 'Fee plan switched' : 'Fee plan'}>
      {!done && (
        <View style={st.chips} accessibilityRole="radiogroup">
          {PLANS.map((k) => (
            <Chip
              key={k}
              on={k === shown}
              label={<Figures>{`${planName(k)}${k === now ? ' · now' : ''}`}</Figures>}
              onPress={() => {
                setPick(k);
                setArmedAt(null);
                setSaid(null);
              }}
            />
          ))}
        </View>
      )}
      {example && on && (
        <View>
          <Row label={example.label} value={rupees(example.price)} />
          <Row label={words.pay} sum={on.paysSum} value={rupees(on.pays)} />
          <Row label="You get" sum={on.getsSum} value={rupees(on.gets)} />
        </View>
      )}
      {says && <SheetSays text={says} />}
      {done ? (
        <Wide label="Done" onPress={close} />
      ) : (
        <Wide label={shown === now ? 'Switch' : armedAt !== null ? 'Switch? Tap again' : `Switch to ${planName(shown)}`} disabled={shown === now || busy} onPress={send} />
      )}
    </Sheet>
  );
}

function Row({ label, sum, value }: { label: ReactNode; sum?: string; value: string }) {
  return (
    <View style={st.row}>
      <View style={st.grow}>
        <Text style={st.label}>{label}</Text>
        {sum && (
          <Text style={st.sum}>
            <Figures show>{sum}</Figures>
          </Text>
        )}
      </View>
      <Text style={st.value}>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  loading: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { minHeight: 64, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  sum: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  value: { ...figures, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
});
