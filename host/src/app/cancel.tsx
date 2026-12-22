// Cancel an event, the sheet from Cancel event in its page's menu (EVENT5, plan NB31; boards CancelFee, CancelFeeKept and
// CancelFeeDone in docs/context/artifacts/event-partner-canvas, approved 23 Dec 2026): what buyers get back (the ticket
// prices and the buyer fee, every ticket in full, from GET /events/:id/stats's `paid`), Why (every ticket holder reads
// it), and Cancel in two taps: POST /events/:id/cancel {reason}. Then the cancelled state, whose Done opens Money.
// ponytail: "Your earnings from it" waits on API2 (launch/cancel.ts).
import type { EventStats } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Wide } from '@orbit/mobile/parts';
import { Failed, FailedLine } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { buyersGroup, cancelLabel, canSend, doneGroup, type Group } from '../launch/cancel';
import { api } from '../session';
import { Sheet } from '../station/ui';

export default function Cancel() {
  const { id, title = '' } = useLocalSearchParams<{ id: string; title?: string }>();
  const stats = useLoad<EventStats>(id ? `eventStats|${id}` : null, () => api.authed<EventStats>('GET', `/events/${id}/stats`));
  const [why, setWhy] = useState('');
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false); // a quick third tap doesn't post twice
  const paid = stats.data?.paid;

  if (!paid)
    return <Sheet title={`Cancel ${title}`}>{stats.error && <Failed title="Couldn’t load what goes back" onRetry={stats.reload} />}</Sheet>;

  if (done)
    return (
      <Sheet title={`${title} is cancelled`}>
        <Statement group={doneGroup(paid)} />
        <Wide label="Done" onPress={() => router.navigate('/earnings')} />
      </Sheet>
    );

  const ok = canSend(why);
  const go = async () => {
    if (!ok || sending.current) return;
    if (!armed) return setArmed(true);
    sending.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed('POST', `/events/${id}/cancel`, { reason: why.trim() });
    setBusy(false);
    sending.current = false;
    setArmed(false);
    if (r.ok) setDone(true);
    else setError(r.error.message);
  };
  return (
    <Sheet title={`Cancel ${title}`}>
      <Statement group={buyersGroup(paid)} />
      <View style={s.why}>
        <Text style={s.label}>Why</Text>
        <TextInput
          value={why}
          onChangeText={(t) => {
            setWhy(t);
            setArmed(false);
          }}
          placeholder="Every ticket holder reads this"
          placeholderTextColor={stoneAt(0.4)}
          selectionColor={color.accent}
          multiline
          maxLength={500}
          accessibilityLabel="Why"
          style={s.input}
        />
      </View>
      {error && <FailedLine>{error}</FailedLine>}
      <Wide label={busy ? 'Cancelling…' : cancelLabel(armed, buyersGroup(paid).sumPaise)} onPress={() => void go()} disabled={!ok || busy} />
    </Sheet>
  );
}

// Rows between hairlines, then the total under a brighter line (CancelFee's group).
function Statement({ group }: { group: Group }) {
  return (
    <View>
      {group.rows.map((r, i) => (
        <View key={r.label} style={[s.row, i > 0 && s.line]} accessible accessibilityLabel={`${r.label}, ${r.note}, ${r.amount}`}>
          <View style={s.words}>
            <Text style={s.label}>{r.label}</Text>
            <Text style={s.note}>
              <Figures>{r.note}</Figures>
            </Text>
          </View>
          <Text style={s.amount}>{r.amount}</Text>
        </View>
      ))}
      <View style={s.total} accessible accessibilityLabel={`${group.total.label}, ${group.total.note}, ${group.total.amount}`}>
        <View style={s.words}>
          <Text style={s.totalLabel}>{group.total.label}</Text>
          <Text style={s.note}>{group.total.note}</Text>
        </View>
        <Text style={s.sum}>{group.total.amount}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  words: { flexShrink: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  amount: { ...figures, flexShrink: 0, fontSize: 16, lineHeight: 22, color: color.text },
  total: { marginTop: 2, paddingTop: 14, borderTopWidth: 1, borderTopColor: stoneAt(0.24), flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 },
  totalLabel: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  sum: { ...figures, flexShrink: 0, fontSize: 18, lineHeight: 22, color: color.text },
  why: { paddingVertical: 14, gap: space.small, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.12) },
  input: { minHeight: 44, padding: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, textAlignVertical: 'top' },
});
