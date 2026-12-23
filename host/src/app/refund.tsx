// A buyer's refund request, the sheet an Admin answers it in (EVENT11, plan NB31; board Refund in
// docs/context/artifacts/event-partner-canvas, approved 8 Dec, restyled 23 Dec 2026), from an event page's refund pill
// (`host` and `event`) or Events' Needs you (`host` alone: every event's). Optional `ask` opens that one first.
// Top down: what they get back, who, the ticket and the event; their words; "If you refund": what they get back, your
// earnings after with the math, and Decide by; then Refund or Decline (with a Why the buyer reads), each in two taps
// (cancel.ts tapCancel). Answered, it reads Refunded or Declined, with Next while more are the host's. Once the ask is
// Orbit's (past Decide by, or a host not live), the buttons give way to With Orbit.
// From GET /hosts/:id/refund-requests[?event=] and /hosts/:id/money (the event's earnings); answers POST
// /hosts/:id/refund-requests/:rid/approve {} or /decline {reason}. Any answer, refused or lost, reads the asks again
// before another tap. The money rule is in launch/refund.ts.
import type { RefundAsk } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Pill, Wide } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, TextInput, View } from 'react-native';

import { useHostMoney } from '../hostMoney';
import { ARM_FOR, inr, type Line, tapCancel } from '../launch/cancel';
import { askedAt, canDecline, declineLabel, doneRows, firstName, heading, ifRows, initials, queue, refundLabel, whoLine, whose } from '../launch/refund';
import { api } from '../session';
import { close, Sheet } from '../station/ui';

type Verdict = 'approve' | 'decline';
type Before = { ask: RefundAsk; eventEarnings: number | null };

export default function Refund() {
  const { host, event, ask } = useLocalSearchParams<{ host: string; event?: string; ask?: string }>();
  const path = `/hosts/${host}/refund-requests${event ? `?event=${event}` : ''}`;
  const asks = useLoad<RefundAsk[]>(host ? `asks|${host}|${event ?? ''}` : null, () => api.authed<RefundAsk[]>('GET', path));
  const money = useHostMoney(host);
  const [fresh, setFresh] = useState<RefundAsk[] | null>(null); // read again after an answer
  const [current, setCurrent] = useState<string | null>(ask ?? null);
  const [before, setBefore] = useState<Record<string, Before>>({}); // the numbers as shown when answered here
  const [declining, setDeclining] = useState(false);
  const [why, setWhy] = useState('');
  const [armed, setArmed] = useState<{ what: Verdict; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false); // a quick third tap doesn't post twice
  // Armed for ARM_FOR, then back; VoiceOver hears it's armed.
  useEffect(() => {
    if (!armed) return;
    AccessibilityInfo.announceForAccessibility(armed.what === 'approve' ? 'Tap again to refund' : 'Tap again to decline');
    const t = setTimeout(() => setArmed(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armed]);

  const list = fresh ?? asks.data;
  if (!list)
    return (
      <Sheet title="Refund request">
        {asks.error ? (
          asks.status === 0 ? (
            <NoSignal asOf={null} />
          ) : (
            <Failed title="Couldn’t load this request" onRetry={asks.reload} />
          )
        ) : (
          <Loading label="Loading this request" style={s.gap}>
            <Skeleton width={140} height={52} />
            <Skeleton width="100%" height={14} />
            <Skeleton width="100%" height={64} />
            <Skeleton width="100%" height={64} />
          </Loading>
        )}
      </Sheet>
    );

  const now = Date.now();
  const open = queue(list, now);
  const a = list.find((x) => x.id === current) ?? open[0];
  if (!a)
    return (
      <Sheet title="Refund request">
        <Text style={s.note}>Nothing to answer</Text>
        <Wide label="Done" onPress={close} />
      </Sheet>
    );

  const eventEarnings = (x: RefundAsk) => money.data?.events.find((m) => m.eventId === x.eventId)?.earningsPaise ?? null;
  const mine = whose(a, now) === 'host';
  const answered = a.status !== 'open';
  const rows = answered ? doneRows(a, before[a.id] ?? null) : ifRows(a, eventEarnings(a), now);
  const next = answered ? open.find((x) => x.id !== a.id && whose(x, now) === 'host') : undefined;

  const reset = () => {
    setDeclining(false);
    setWhy('');
    setArmed(null);
    setError(null);
  };
  const answer = async (verdict: Verdict) => {
    if (sending.current || (verdict === 'decline' && !canDecline(why))) return;
    const t = tapCancel(armed?.what === verdict ? armed.at : null, Date.now());
    setArmed(t.armedAt === null ? null : { what: verdict, at: t.armedAt });
    if (!t.fire) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    setCurrent(a.id);
    const snap = { ask: a, eventEarnings: eventEarnings(a) };
    const r = await api.authed<RefundAsk>('POST', `/hosts/${host}/refund-requests/${a.id}/${verdict}`, verdict === 'decline' ? { reason: why.trim() } : {});
    // Answered, refused (409: answered already, or Orbit's now) or lost: read the asks again, so no live button stays over
    // an ask that's been answered.
    const again = await api.authed<RefundAsk[]>('GET', path);
    if (r.ok) setBefore((b) => ({ ...b, [a.id]: snap }));
    if (again.ok) setFresh(again.data);
    else if (r.ok) setFresh(list.map((x) => (x.id === a.id ? r.data : x)));
    if (!r.ok) setError(r.error.message);
    else setDeclining(false);
    setBusy(false);
    sending.current = false;
  };

  const who = firstName(a);
  return (
    <Sheet title="Refund request">
      <View style={s.top}>
        <Text style={s.big}>{inr(a.amountPaise)}</Text>
        <Text style={s.sub}>
          <Figures>{whoLine(a)}</Figures>
        </Text>
      </View>
      <View style={s.said} accessible accessibilityLabel={`${who} wrote: ${a.reason}. ${askedAt(a.createdAt, now)}`}>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{initials(a)}</Text>
        </View>
        <View style={s.saidText}>
          <Text style={s.bubble}>{a.reason}</Text>
          <Text style={s.when}>
            <Figures>{`${who} · ${askedAt(a.createdAt, now)}`}</Figures>
          </Text>
        </View>
      </View>

      <View>
        <Text style={s.h2} accessibilityRole="header">
          {heading(a, now)}
        </Text>
        {rows.map((r, i) => (
          <Row key={r.label} line={r} first={i === 0} />
        ))}
      </View>

      {error && <FailedLine>{error}</FailedLine>}
      {answered ? (
        next ? (
          <>
            <Wide label="Next request" onPress={() => (reset(), setCurrent(next.id))} />
            <View style={s.center}>
              <Pill label="Done" onPress={close} />
            </View>
          </>
        ) : (
          <Wide label="Done" onPress={close} />
        )
      ) : !mine ? (
        <Wide label="With Orbit" onPress={() => {}} disabled />
      ) : declining ? (
        <>
          <View style={s.why}>
            <Text style={s.label}>Why</Text>
            <TextInput
              value={why}
              onChangeText={(t) => {
                setWhy(t);
                setArmed(null);
              }}
              placeholder={`${who} reads this`}
              placeholderTextColor={stoneAt(0.4)}
              selectionColor={color.accent}
              multiline
              maxLength={500}
              accessibilityLabel="Why"
              style={s.input}
            />
          </View>
          <Wide
            label={busy ? 'Declining…' : declineLabel(armed?.what === 'decline')}
            onPress={() => void answer('decline')}
            disabled={!canDecline(why) || busy}
          />
          <View style={s.center}>
            <Pill label="Not now" onPress={busy ? undefined : () => (setDeclining(false), setArmed(null), setError(null))} />
          </View>
        </>
      ) : (
        <>
          <Wide label={busy ? 'Refunding…' : refundLabel(armed?.what === 'approve', a)} onPress={() => void answer('approve')} disabled={busy} />
          <Wide label="Decline" onPress={() => (setDeclining(true), setArmed(null), setError(null))} disabled={busy} />
        </>
      )}
    </Sheet>
  );
}

// A row: what it is and its note (the math) on the left, the amount on the right, hairlines between.
function Row({ line: r, first }: { line: Line; first: boolean }) {
  return (
    <View style={[s.row, !first && s.line]} accessible accessibilityLabel={[r.label, r.note, r.amount].filter(Boolean).join(', ')}>
      <View style={s.words}>
        <Text style={s.label}>{r.label}</Text>
        <Text style={s.note}>
          <Figures>{r.note}</Figures>
        </Text>
      </View>
      {!!r.amount && (
        <Text style={s.amount}>
          <Figures>{r.amount}</Figures>
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  gap: { gap: space.small },
  top: { gap: space.small },
  big: { ...figures, fontSize: 52, lineHeight: 52, letterSpacing: -1.5, color: color.text },
  sub: { fontFamily: font.text, fontSize: 15, lineHeight: 20, color: color.secondary },
  said: { flexDirection: 'row', alignItems: 'flex-end', gap: space.small },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: color.raised, justifyContent: 'center', alignItems: 'center' },
  avatarText: { ...figures, fontSize: 12, color: color.text },
  saidText: { flexShrink: 1, gap: 4 },
  bubble: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderBottomLeftRadius: 6,
    borderWidth: 1,
    borderColor: stoneAt(0.24),
    overflow: 'hidden',
    fontFamily: font.text,
    fontSize: 14,
    lineHeight: 20,
    color: color.text,
  },
  when: { paddingLeft: 6, fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  h2: { marginTop: space.big, marginBottom: space.small, fontFamily: font.title, fontSize: 18, lineHeight: 22, color: color.text },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  words: { flexShrink: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  amount: { ...figures, flexShrink: 0, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  why: { paddingVertical: 14, gap: space.small, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.12) },
  input: { minHeight: 44, padding: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, textAlignVertical: 'top' },
  center: { alignItems: 'center' },
});
