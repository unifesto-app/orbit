// A walk-in or a block on one kind of station, from Today's + and Block time (Play, At the desk; boards NewWalkIn,
// NewBlock): it starts at the current half hour or hour and runs whole hours, refused while a booking needs the station
// ("Only 1 free until 7:00 PM") or the venue is shut. A walk-in pays cash at the counter (the money stays off Orbit), the
// amount the API's (GET …/walk-ins/price); a block says why.
// Opened with no kind, from the long-press menu (src/linkHost.tsx), it asks which one first; with one kind it goes straight on.
// ponytail: cash only; the Pay now QR comes back with Pay now's API.
import { useLoad } from '@orbit/mobile/load';
import { Loading, Skeleton } from '@orbit/mobile/states';
import { color, font } from '@orbit/mobile/theme';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { HOUR, timeLabel, walkIn, walkInStart } from '../station/day';
import { addLabel, blockLabel, cash, span, upTo } from '../station/counter';
import { useToday } from '../station/state';
import { Chip, close, figs, Pill, Round, Sheet, SheetSays, Stepper, styles } from '../station/ui';
import { whyNot } from '../station/venue';
import { Line, Lines } from './request';

const WHY = ['Maintenance', 'Private party', 'Closed'];
const HOURS = [1, 2, 3];

export default function WalkIn() {
  const { type, mode } = useLocalSearchParams<{ type?: string; mode?: string }>();
  const { venue: v, claims, now, hours: h, place, price, busy, today, load, seat, seats } = useToday(); // the API's stations and claims
  const block = mode === 'block';
  const venue = seats.length > 1 ? seat?.name : undefined; // several: say which this goes to
  const [hours, setHours] = useState(block ? 2 : 1);
  const [count, setCount] = useState(1);
  const [why, setWhy] = useState(WHY[0]);
  const [picked, setKind] = useState(type); // Block time picks the kind here; a walk-in comes from its kind's +
  const kind = picked ?? (v.types.length === 1 ? v.types[0]!.id : undefined);
  // The API's line when it won't place it: gone when what's asked changes, or when the day comes back new
  // after the fetch the refusal itself set off (`skip`), as the sheet's own check then reads the fresh day.
  const [refused, setRefused] = useState<{ line: string; skip: number } | null>(null);
  useEffect(() => setRefused(null), [hours, count, why, kind]);
  useEffect(() => setRefused((r) => r && (r.skip > 0 ? { ...r, skip: r.skip - 1 } : null)), [load.data]);
  const up = useRef(true); // closed mid-send: a refusal goes to Today
  useEffect(() => () => void (up.current = false), []);
  const done = useRef(false); // a second tap while the sheet closes adds nothing
  const t = v.types.find((x) => x.id === kind);
  const start = t ? walkInStart(t, now) : 0;
  // A walk-in's cash, read again for each ask and each step (off-peak and closing move it), and with each new day.
  const ask = { stationId: kind ?? '', hours, count };
  const cost = useLoad(!block && seat && t && h.state === 'open' ? `price|${seat.hostId}|${kind}|${hours}|${count}|${start}` : null, () => price(ask));
  const day = useRef(load.data);
  useEffect(() => {
    if (day.current !== load.data) (day.current = load.data), cost.reload();
  }, [load.data, cost.reload]);
  if (!today || !t) {
    if (type) return null; // a seat switch while the sheet is up: no day yet
    const none = today ? (h.opens === h.closes ? 'Closed today. Nothing to run at the counter.' : 'No stations set up yet. An Admin adds them in Venue.') : load.error && (whyNot(load) ?? 'Can’t reach Orbit. Try again.');
    return (
      <Sheet title={block ? 'Block time' : 'Walk-in'} note={venue}>
        {today && v.types.length > 0 ? (
          <Lines flush>
            <Line label="What" block>
              <View style={styles.chips}>
                {v.types.map((x) => (
                  <Chip key={x.id} label={x.name} on={false} onPress={() => setKind(x.id)} />
                ))}
              </View>
            </Line>
          </Lines>
        ) : none ? (
          <SheetSays text={none} />
        ) : (
          <Loading label="Loading today">
            <Skeleton width={160} height={36} round />
          </Loading>
        )}
      </Sheet>
    );
  }
  const sending = busy.has('sheet');
  const tried = walkIn(claims, v, t, now, hours, count);
  // A walk-in ends where the API says it will be stored; until the price comes, the sheet's own reckoning.
  const end = cost.data ? Date.parse(cost.data.end) : Math.min(start + hours * HOUR, h.closes);
  const paise = cost.data?.pricePaise;
  const retry = !block && !!cost.error && paise === undefined; // the price read failed and Today's poll is under the sheet
  const says = refused?.line ?? (!tried.ok ? tried.line : !block && cost.error ? cost.error.message : null);
  const label = block ? blockLabel(count, t.unit) : addLabel(count);
  return (
    <Sheet title={block ? 'Block time' : `Walk-in · ${t.name}`} note={venue}>
      <Lines flush>
        {block && v.types.length > 1 && (
          <Line label="What" block>
            <View style={styles.chips}>
              {v.types.map((x) => (
                <Chip key={x.id} label={x.name} on={x.id === t.id} onPress={() => (setKind(x.id), setCount(1))} />
              ))}
            </View>
          </Line>
        )}
        {block && (
          <Line label="For" block>
            <View style={styles.chips}>
              {HOURS.map((n) => (
                <Chip key={n} label={figs(n === 1 ? '1 hour' : `${n} hours`)} on={hours === n} onPress={() => setHours(n)} />
              ))}
            </View>
          </Line>
        )}
        {block && (
          <Line label="Why" block>
            <View style={styles.chips}>
              {WHY.map((w) => (
                <Chip key={w} label={w} on={why === w} onPress={() => setWhy(w)} />
              ))}
            </View>
          </Line>
        )}
        {t.count > 1 && (
          <Line label={`How many ${t.unit[1]}`}>
            <Stepper n={count} min={1} max={upTo(claims, t, now)} onChange={setCount} label={t.unit[1]} />
          </Line>
        )}
        {!block && (
          <Line label="For">
            <View style={styles.stepper}>
              <Round glyph="−" label="An hour less" disabled={hours <= HOURS[0]!} onPress={() => setHours(hours - 1)} />
              <Text style={[styles.count, { minWidth: 44 }]}>{`${hours} hr`}</Text>
              <Round glyph="+" label="An hour more" disabled={hours >= HOURS[HOURS.length - 1]!} onPress={() => setHours(hours + 1)} />
            </View>
          </Line>
        )}
        {h.state === 'open' && (
          <Line label="Time">
            <Text style={s.value}>{figs(span(timeLabel(start), timeLabel(end)))}</Text>
          </Line>
        )}
        {/* Cash is the only way for now: said, not a choice. */}
        {!block && h.state === 'open' && (
          <Line label="They pay">
            <Text style={s.value}>{paise === undefined ? '…' : figs(cash(paise), true)}</Text>
          </Line>
        )}
      </Lines>
      {says && <SheetSays text={says} />}
      <Pill
        wide
        label={retry ? 'Try again' : sending ? 'Sending…' : figs(label)}
        spoken={retry ? 'Try again' : sending ? 'Sending' : label}
        disabled={retry ? false : !tried.ok || sending || (!block && paise === undefined)}
        onPress={async () => {
          if (retry) return cost.reload();
          if (!tried.ok || done.current) return;
          done.current = true;
          // The API places it from the current step (the day is fetched again either way); a refusal stays in the sheet.
          const sent = await place({ stationId: t.id, hours, count, ...(block ? { why } : { pricePaise: paise }) }, () => !up.current);
          if ('dropped' in sent) return void (done.current = false); // another send is still on its way: nothing went
          if (!sent.line) return up.current ? close() : undefined; // swiped away mid-send: nothing left to close
          done.current = false;
          setRefused({ line: sent.line, skip: 1 });
          if (!block) cost.reload(); // a changed price loads even if the day's fetch fails
        }}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  value: { flexShrink: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
});
