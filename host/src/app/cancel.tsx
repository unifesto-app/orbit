// Cancel an event, the sheet from Cancel event in its page's menu (EVENT5, plan NB31; boards CancelFee, CancelFeeKept and
// CancelFeeDone in docs/context/artifacts/event-partner-canvas, approved 23 Dec 2026): what buyers get back (the ticket
// prices and the buyer fee, every ticket in full, from GET /events/:id/stats's `paid`), Why (every ticket holder reads
// it), and Cancel in two taps: POST /events/:id/cancel {reason}. Then the cancelled state, whose Done opens Money.
// Then "Your earnings from it" (EVENT5b, CancelFeeKept), on both, once the API sends it (API2; launch/cancel.ts).
import type { EventStats, TeamEvent } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Wide } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, TextInput, View } from 'react-native';

import { ARM_FOR, buyersGroup, cancelLabel, canSend, doneGroup, earningsGroup, type Group, sameNumbers, soldOf, tapCancel } from '../launch/cancel';
import { api } from '../session';
import { Sheet } from '../station/ui';

export default function Cancel() {
  const { id, title = '' } = useLocalSearchParams<{ id: string; title?: string }>();
  const stats = useLoad<EventStats>(id ? `eventStats|${id}` : null, () => api.authed<EventStats>('GET', `/events/${id}/stats`));
  const [why, setWhy] = useState('');
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false); // a quick third tap doesn't post twice
  // Armed for ARM_FOR, then back to what it refunds; VoiceOver hears it's armed.
  useEffect(() => {
    if (armedAt === null) return;
    AccessibilityInfo.announceForAccessibility('Tap again to cancel');
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);
  const st = stats.data;

  if (!st)
    return (
      <Sheet title={`Cancel ${title}`}>
        {stats.error ? (
          stats.status === 0 ? (
            <NoSignal asOf={null} />
          ) : (
            <Failed title="Couldn’t load what goes back" onRetry={stats.reload} />
          )
        ) : (
          <Loading label="Loading what goes back" style={s.skeleton}>
            <Skeleton width="100%" height={52} />
            <Skeleton width="100%" height={52} />
            <Skeleton width="100%" height={44} />
          </Loading>
        )}
      </Sheet>
    );

  const buyers = buyersGroup(st.paid);
  const yours = earningsGroup(st.paid);
  // Back to the Money tab under the event page, never a second one over the sheet.
  if (done)
    return (
      <Sheet title={`${title} is cancelled`}>
        <Statement group={doneGroup(st.paid, soldOf(st.types))} />
        {yours && <Statement group={yours} />}
        <Wide label="Done" onPress={() => router.dismissTo('/earnings')} />
      </Sheet>
    );

  const ok = canSend(why);
  const go = async () => {
    if (!ok || sending.current) return;
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    // What the sheet shows must still hold: a sale or a refund since it opened stops the cancel, and the sheet reloads.
    const fresh = await api.authed<EventStats>('GET', `/events/${id}/stats`);
    if (!fresh.ok || !sameNumbers(fresh.data.paid, st.paid)) {
      setBusy(false);
      sending.current = false;
      setError(fresh.ok ? 'Sales changed. Check the numbers, then cancel again.' : 'Couldn’t load what goes back');
      if (fresh.ok) stats.reload();
      return;
    }
    const r = await api.authed('POST', `/events/${id}/cancel`, { reason: why.trim() });
    // A refusal (409) or no answer may mean it went already: read the event again before offering Cancel again.
    const now = r.ok ? null : await api.authed<TeamEvent>('GET', `/events/${id}`);
    const gone = r.ok || (!!now?.ok && now.data.status === 'cancelled');
    setBusy(false);
    sending.current = false;
    if (gone) setDone(true);
    else if (!r.ok) setError(r.error.message);
  };
  return (
    <Sheet title={`Cancel ${title}`}>
      {buyers && <Statement group={buyers} />}
      {yours && <Statement group={yours} />}
      <View style={s.why}>
        <Text style={s.label}>Why</Text>
        <TextInput
          value={why}
          onChangeText={(t) => {
            setWhy(t);
            setArmedAt(null);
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
      <Wide show label={busy ? 'Cancelling…' : cancelLabel(armedAt !== null, st.paid.backPaise)} onPress={() => void go()} disabled={!ok || busy} />
    </Sheet>
  );
}

// Rows between hairlines, then the total under a brighter line (CancelFee's group).
function Statement({ group }: { group: Group }) {
  return (
    <View>
      {group.rows.map((r, i) => (
        <View key={r.label} style={[s.row, i > 0 && s.line]} accessible accessibilityLabel={[r.label, r.note, r.amount].filter(Boolean).join(', ')}>
          <View style={s.words}>
            <Text style={s.label}>{r.label}</Text>
            {!!r.note && (
              <Text style={s.note}>
                <Figures show>{r.note}</Figures>
              </Text>
            )}
          </View>
          <Text style={s.amount}>{r.amount}</Text>
        </View>
      ))}
      {group.total && (
      <View style={s.total} accessible accessibilityLabel={`${group.total.label}, ${group.total.note}, ${group.total.amount}`}>
        <View style={s.words}>
          <Text style={s.totalLabel}>{group.total.label}</Text>
          <Text style={s.note}>{group.total.note}</Text>
        </View>
        <Text style={s.sum}>{group.total.amount}</Text>
      </View>
      )}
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
  skeleton: { gap: space.small },
  input: { minHeight: 44, padding: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, textAlignVertical: 'top' },
});
