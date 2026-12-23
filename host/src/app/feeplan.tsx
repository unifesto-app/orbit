// The Fee plan sheet (Play Partner canvas, page "New look", NewFeePlan, approved 23 Dec 2026; plan NB28 PLAY9a), from
// Money's Change, for the venue's Admins: the two plans as chips, an hour of the venue's first priced kind on the one
// picked (what players pay and what the venue gets, each with its sum: src/money.ts onPrice, on the contract's feeTerms
// as the API charges a slot), and Switch, then Tap again, which sends PATCH /hosts/:id { feePlan } (Admins only,
// audited). A switch counts for new bookings; each booking keeps the plan it was made on.
import { FEE_PLANS } from '@orbit/contract';
import { Figures, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useHostMoney } from '../hostMoney';
import { ARM_FOR, tapCancel } from '../launch/cancel';
import { onPrice, type Plan, planName, rupees } from '../money';
import { api } from '../session';
import { sampleHour } from '../station/money';
import { useVenue } from '../station/state';
import { Chip, close, Sheet, SheetSays } from '../station/ui';

const PLANS = Object.keys(FEE_PLANS) as Plan[];

export default function FeePlan() {
  const { role, seat, venue } = useVenue();
  const hostId = role === 'admin' ? seat?.hostId : null;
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
  useEffect(() => {
    if (role !== 'admin') close(); // a Desk seat has no Money, nor a deep link here
  }, [role]);
  if (!hostId) return null;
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
  const hour = sampleHour(venue.types);
  const on = hour && onPrice(hour.price, shown, m.feeIncluded);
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
  const says = said ?? (done ? 'New bookings pay this. Ones already made keep the plan they were made on.' : shown !== now ? 'For new bookings, on every kind. Ones already made keep their plan.' : null);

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
      {hour && on && (
        <View>
          <Row label={`An hour of ${hour.name}`} value={rupees(hour.price)} />
          <Row label="Players pay" sum={on.paysSum} value={rupees(on.pays)} />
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

function Row({ label, sum, value }: { label: string; sum?: string; value: string }) {
  return (
    <View style={st.row}>
      <View style={st.grow}>
        <Text style={st.label}>{label}</Text>
        {sum && (
          <Text style={st.sum}>
            <Figures>{sum}</Figures>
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
