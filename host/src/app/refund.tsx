// A buyer's refund request, the sheet an Admin answers it in (EVENT11, plan NB31; board Refund in
// docs/context/artifacts/event-partner-canvas, approved 8 Dec, restyled 23 Dec 2026), from an event page's refund pill
// (`host` and `event`) or Events' Needs you (`host` alone: every event's).
// Top down: what they get back, who, the ticket and the event; their words; "If you refund": what they get back and
// your earnings after, each with the math, and Decide by; then Refund or Decline (with a Why the buyer reads), each in
// two taps on that one ask (launch/refund.ts tap). Answered, it reads Refunded or Declined, with Next request while
// more are the host's. Once an ask is Orbit's (past Decide by, or a host not live) it reads "If Orbit refunds", with no
// buttons but Next request or Done.
// From GET /hosts/:id/refund-requests[?event=] and /hosts/:id/money (the event's earnings), both before it shows;
// answers POST /hosts/:id/refund-requests/:rid/approve {} or /decline {reason}. Any answer, refused or lost, reads both
// again before another tap; if those can't be read, only Try again shows. The money rule is in launch/refund.ts. Its amounts
// always show: they're what a tap confirms.
import type { HostMoney, RefundAsk } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Amount, Figures, Pill, Wide } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, TextInput, View } from 'react-native';

import { ARM_FOR, inr, type Line } from '../launch/cancel';
import {
  type Armed,
  askedAt,
  canDecline,
  declineLabel,
  doneRows,
  firstName,
  heading,
  ifRows,
  initials,
  nextOf,
  pick,
  refundLabel,
  tap,
  type Verdict,
  whoLine,
  whose,
} from '../launch/refund';
import { api } from '../session';
import { close, Sheet } from '../station/ui';

export default function Refund() {
  const { host, event } = useLocalSearchParams<{ host?: string; event?: string }>();
  const path = `/hosts/${host}/refund-requests${event ? `?event=${event}` : ''}`;
  const asks = useLoad<RefundAsk[]>(host ? `asks|${host}|${event ?? ''}` : null, () => api.authed<RefundAsk[]>('GET', path));
  const money = useLoad<HostMoney>(host ? `money|${host}` : null, () => api.authed<HostMoney>('GET', `/hosts/${host}/money`));
  // Read again after each answer: the asks, and Money (null: that read failed, so no earnings figure shows).
  const [fresh, setFresh] = useState<RefundAsk[] | null>(null);
  const [freshMoney, setFreshMoney] = useState<HostMoney | null | undefined>(undefined);
  const [current, setCurrent] = useState<string | null>(null); // the ask on screen, pinned when first shown
  const [answered, setAnswered] = useState<Record<string, number>>({}); // the ticket's earnings, as shown when answered here
  const [declining, setDeclining] = useState(false);
  const [why, setWhy] = useState('');
  const [armed, setArmed] = useState<Armed>(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false); // an answer and the read after it both failed: Try again reads, nothing else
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
  const m = freshMoney === undefined ? money.data : freshMoney;
  const now = Date.now();
  const a = list ? pick(list, current, now) : undefined;
  if (a && current !== a.id) setCurrent(a.id); // pinned: a reordered queue never swaps the ask under a button

  if (!host)
    return (
      <Sheet title="Refund request">
        <FailedLine>Couldn’t load this request.</FailedLine>
        <Wide label="Done" onPress={close} />
      </Sheet>
    );
  if (!list || (freshMoney === undefined && !money.data)) {
    const failed = [asks, money].find((l) => l.error);
    const reload = () => (asks.reload(), money.reload());
    return (
      <Sheet title="Refund request">
        {failed ? (
          failed.status === 0 ? (
            <NoSignal asOf={null} />
          ) : (
            <Failed title="Couldn’t load this request" onRetry={reload} />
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
  }
  if (!a)
    return (
      <Sheet title="Refund request">
        <Text style={s.note}>Nothing to answer</Text>
        <Wide label="Done" onPress={close} />
      </Sheet>
    );

  const earnings = (x: RefundAsk) => (m ? (m.events.find((e) => e.eventId === x.eventId)?.earningsPaise ?? null) : null);
  const mine = whose(a, now) === 'host';
  const isOpen = a.status === 'open';
  const rows = isOpen ? ifRows(a, earnings(a), now) : doneRows(a, answered[a.id] ?? null, earnings(a));
  const next = mine ? undefined : nextOf(list, a, now);

  const reread = async () => {
    const [again, cash] = await Promise.all([api.authed<RefundAsk[]>('GET', path), api.authed<HostMoney>('GET', `/hosts/${host}/money`)]);
    if (again.ok) setFresh(again.data);
    setFreshMoney(cash.ok ? cash.data : null);
    return again.ok;
  };
  const tryAgain = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    if (await reread()) {
      setLost(false);
      setError(null);
    }
    setBusy(false);
    sending.current = false;
  };
  const answer = async (verdict: Verdict) => {
    if (sending.current || (verdict === 'decline' && !canDecline(why))) return;
    const t = tap(armed, a.id, verdict, Date.now());
    setArmed(t.armed);
    if (!t.fire) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const ticket = a.earningsPaise;
    const r = await api.authed<RefundAsk>('POST', `/hosts/${host}/refund-requests/${a.id}/${verdict}`, verdict === 'decline' ? { reason: why.trim() } : {});
    // Answered, refused (409: answered already, or Orbit's now) or lost: read the asks and Money again, so no live button
    // stays over an answered ask and the earnings are today's.
    const read = await reread();
    if (r.ok) {
      setAnswered((b) => ({ ...b, [a.id]: ticket }));
      if (!read) setFresh(list.map((x) => (x.id === a.id ? r.data : x)));
      setDeclining(false);
    } else {
      setError(r.error.message);
      setLost(!read);
    }
    setBusy(false);
    sending.current = false;
  };
  const reset = () => {
    setDeclining(false);
    setWhy('');
    setArmed(null);
    setError(null);
  };

  const who = firstName(a);
  return (
    <Sheet title="Refund request">
      <View style={s.top}>
        <Amount big show style={s.big}>
          {inr(a.amountPaise)}
        </Amount>
        <Text style={s.sub}>
          <Figures show>{whoLine(a)}</Figures>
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
      {lost ? (
        <Wide label={busy ? 'Checking…' : 'Try again'} onPress={() => void tryAgain()} disabled={busy} />
      ) : !isOpen || !mine ? (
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
            label={busy ? 'Declining…' : declineLabel(armed?.id === a.id && armed.what === 'decline')}
            onPress={() => void answer('decline')}
            disabled={!canDecline(why) || busy}
          />
          <View style={s.center}>
            <Pill label="Not now" onPress={busy ? undefined : () => (setDeclining(false), setArmed(null), setError(null))} />
          </View>
        </>
      ) : (
        <>
          <Wide
            show
            label={busy ? 'Refunding…' : refundLabel(armed?.id === a.id && armed.what === 'approve', a)}
            onPress={() => void answer('approve')}
            disabled={busy || a.amountPaise <= 0}
          />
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
          <Figures show>{r.note}</Figures>
        </Text>
      </View>
      <Text style={s.amount}>
        <Figures show>{r.amount}</Figures>
      </Text>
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
  amount: { flexShrink: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  why: { paddingVertical: 14, gap: space.small, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.12) },
  input: { minHeight: 44, padding: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, textAlignVertical: 'top' },
  center: { alignItems: 'center' },
});
