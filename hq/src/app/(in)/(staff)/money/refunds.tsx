// Refunds (Refunds3, RefundAsk3; Galaxy's /money/refunds): buyers' refund asks that are Orbit's to answer, refunds
// Razorpay refused (Send again), and those on their way. GET /galaxy/money/refunds and /galaxy/money/refund-requests,
// neither logged, read together on opening, on a pull and after every answer. All the money and the rules are
// payouts.ts's. Lost answers (payouts.ts): Approve and Decline asked twice are refused as answered, which is done only
// after this ask's own lost try of that verdict and a fresh read without it (answerRefusal); Send again is held off after
// a lost answer until the newest read lands (as payments/[id].tsx), which closes that refund's sheet. Each sheet draws
// from what it opened on (a snapshot), so a refusal's message and the typed reason stay after the read.
import { type ApiError, hasPage, type RefundAsk, type RefundQueue, type RefundRow } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Face, Group, Line, ListRow } from '../../../../lines';
import { REFUND_MS, releases, rupees } from '../../../../money';
import { openPage, Page } from '../../../../page';
import { answerRefusal, askLines, askNote, askRow, askTitle, askWrite, CHECKING_LINE, lost, made, mayHaveGone, refundRow, retryRefusal, retryWrite } from '../../../../payouts';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
type Data = { asks: RefundAsk[]; queue: RefundQueue };

export default function RefundsScreen() {
  return (
    <Page web="/money/refunds" title="Refunds">
      <Refunds />
    </Page>
  );
}

function Refunds() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const [pulled, setPulled] = useState(false);
  const [ask, setAsk] = useState<RefundAsk | null>(null); // the ask as tapped: its sheet outlives the read
  const [retrying, setRetrying] = useState<RefundRow | null>(null);
  const [checking, setChecking] = useState(false); // a Send again's answer was lost: held until the newest read lands
  const runs = useRef(0);
  const holdFrom = useRef(Infinity);
  const held = useRef<string | null>(null); // the refund whose Send again was lost: the release closes only its sheet
  const tried = useRef(new Set<string>()); // `${ask id}|${verdict}` or `retry|${refund id}` whose answer was lost
  const load = useLoad<Data>('refunds', () => {
    const n = ++runs.current;
    return Promise.all([api.authed<RefundAsk[]>('GET', '/galaxy/money/refund-requests'), api.authed<RefundQueue>('GET', '/galaxy/money/refunds')]).then(([a, q]): Result<Data> => {
      setPulled(false);
      const r: Result<Data> = !a.ok ? a : !q.ok ? q : { ok: true, data: { asks: a.data, queue: q.data } };
      if (releases(n, holdFrom.current, runs.current, r.ok)) {
        holdFrom.current = Infinity;
        setChecking(false);
        const id = held.current;
        if (id) tried.current.delete(`retry|${id}`);
        setRetrying((x) => (x && x.id === id ? null : x));
      }
      return r;
    });
  });
  const d = load.data;
  const pull = () => {
    setPulled(true);
    load.reload();
  };
  const hold = (id: string) => {
    holdFrom.current = runs.current + 1;
    held.current = id;
    setChecking(true);
  };

  // answered is read again before it's shown: done only if it was this ask's own lost verdict.
  const answer = async (a: RefundAsk, verdict: 'approve' | 'decline', reason: string): Promise<ApiError | null> => {
    const w = askWrite(a.id, verdict, reason);
    const r = await api.authed(w.method, w.path, w.body, REFUND_MS); // an approve sends the refund to Razorpay first
    let e: ApiError | null = null;
    if (r.ok || made(r)) tried.current.delete(`${a.id}|${verdict}`);
    else {
      if (mayHaveGone(r)) tried.current.add(`${a.id}|${verdict}`);
      e = r.error;
      if (e.error === 'answered') {
        const fresh = await api.authed<RefundAsk[]>('GET', '/galaxy/money/refund-requests');
        e = answerRefusal(e, tried.current.has(`${a.id}|${verdict}`), fresh.ok ? fresh.data.some((x) => x.id === a.id) : null);
      }
    }
    load.reload();
    return e;
  };

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title="Refunds" onBack={back} />
        {!d ? (
          load.error && !pulled ? <Failed text="Couldn’t load refunds." error={load.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            {!d.asks.length && !d.queue.failed.length && !d.queue.open.length && <Empty text="Nothing to answer or send." />}
            {d.asks.length > 0 && (
              <>
                <Section title="Asked for" />
                <View style={s.list}>
                  {d.asks.map((a) => {
                    const x = askRow(a);
                    return <ListRow key={a.id} lead={<Face initials={x.face} />} title={x.title} sub={x.sub} figure={{ value: x.amount, label: 'back' }} onPress={() => setAsk(a)} />;
                  })}
                </View>
              </>
            )}
            <Rows title="Failed" rows={d.queue.failed} onPress={setRetrying} />
            <Rows title="On the way" rows={d.queue.open} onPress={hasPage(staff, 'payments') ? (r) => openPage(`/money/payments/${encodeURIComponent(r.paymentId)}`) : undefined} />
          </>
        )}
      </ScrollView>
      {ask && (
        <ReasonSheet
          key={ask.id}
          open
          onClose={() => setAsk(null)}
          title={askTitle(ask)}
          line={`“${ask.reason}”`}
          placeholder="Reason"
          confirm="Approve"
          onConfirm={(reason) => answer(ask, 'approve', reason)}
          other={{ label: 'Decline', bad: true, onConfirm: (reason) => answer(ask, 'decline', reason) }}
        >
          <Group style={s.flush}>
            {askLines(d?.asks.find((x) => x.id === ask.id) ?? ask).map((l) => (
              <Line key={l.label} label={l.label} value={rupees(l.paise)} figure total={l.total} />
            ))}
          </Group>
          <Text style={s.note}>{askNote(d?.asks.find((x) => x.id === ask.id) ?? ask)}</Text>
        </ReasonSheet>
      )}
      {retrying && (
        <ReasonSheet
          key={retrying.id}
          open
          onClose={() => setRetrying(null)}
          title={`Send ${rupees(retrying.amountPaise)} again`}
          line={checking ? CHECKING_LINE : 'Everyone with Refunds sees this'}
          placeholder="Reason"
          confirm="Send again"
          ready={!checking}
          onConfirm={async (reason) => {
            const w = retryWrite(retrying.id, reason);
            const r = await api.authed(w.method, w.path, w.body, REFUND_MS); // Razorpay asked, then sent
            if (!r.ok && lost(r.status)) {
              if (mayHaveGone(r)) tried.current.add(`retry|${retrying.id}`);
              hold(retrying.id);
            }
            load.reload();
            if (r.ok || made(r)) return null;
            return retryRefusal(r.error, tried.current.has(`retry|${retrying.id}`));
          }}
        />
      )}
    </View>
  );
}

// A Failed or On the way group (Galaxy's RefundTable): each refund's reason, kind, tries, amount and status.
function Rows({ title, rows, onPress }: { title: string; rows: RefundRow[]; onPress?: (r: RefundRow) => void }) {
  if (!rows.length) return null;
  return (
    <>
      <Section title={title} />
      <View style={s.list}>
        {rows.map((r) => {
          const x = refundRow(r);
          return <ListRow key={r.id} title={x.title} sub={x.sub} figure={{ value: x.amount }} tag={x.tag} onPress={onPress && (() => onPress(r))} />;
        })}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: layout.side, gap: 20 },
  flush: { marginHorizontal: 0 },
  note: { marginTop: 8, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
