// Payouts (Payouts3, Earnings3, PayoutPaid3; Galaxy's /money/payouts): payouts asked for and paid, each event's
// earnings and each venue's slot money as statements that end in Left to pay, Mark paid with the bank's UTR, Cancel,
// and New payout up to what's left (no board: PaymentRefund3's reason sheet with an amount, and a picker line for where
// it's from). GET /galaxy/money/payouts, not logged, on opening, on a pull and after every answer. The money and rules
// are payouts.ts's. Lost answers (payouts.ts): Mark paid and Cancel asked twice are refused as notOpen, which a fresh
// read settles (settleRefusal): done when it's paid with the UTR typed, or cancelled after this sheet's own lost Cancel.
// New payout sends its pot and amount's write key (API28, key.ts keyFor), kept till a payout is made or keyUsed, so a
// press after a lost answer, even from the sheet opened again or the page come back to, gets the first payout back (staff asks have no askOpen rule to stop a second); it's
// still held off after a lost answer until the newest read lands (as payments/[id].tsx), which closes it. Each sheet
// draws from what it opened on (a snapshot), so a refusal's message and the typed text stay after the read.
import { type ApiError, isRepeat, type PayoutRow, type Payouts, REPEAT } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chips, TextLine } from '../../../../edit';
import { done, keyFor, payoutTarget, spent } from '../../../../key';
import { Face, Group, Line, ListRow } from '../../../../lines';
import { releases, rupees } from '../../../../money';
import { Page } from '../../../../page';
import {
  cancelPayoutWrite,
  canSettle,
  CHECKING_LINE,
  earningLines,
  earningsHead,
  lost,
  made,
  newPayoutWrite,
  paidWrite,
  PAYOUT_TABS,
  payLine,
  payoutAmount,
  payoutButton,
  payoutGroups,
  payoutLine,
  payoutPots,
  type PayoutPot,
  payoutRow,
  payTitle,
  settleRefusal,
  utrOk,
} from '../../../../payouts';
import { api } from '../../../../session';
import { PickLine, ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function PayoutsScreen() {
  return (
    <Page web="/money/payouts" title="Payouts">
      <PayoutsPage />
    </Page>
  );
}

function PayoutsPage() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<string>('payouts');
  const [pulled, setPulled] = useState(false);
  const [paying, setPaying] = useState<PayoutRow | null>(null); // the payout as tapped: its sheet outlives the read
  const [adding, setAdding] = useState(false); // New payout's sheet: mounted on open, so it starts on the pots then
  const [checking, setChecking] = useState(false); // a New payout's answer was lost: held until the newest read lands
  const [repeat, setRepeat] = useState(false); // the last New payout answer was a repeat (API33): REPEAT, not a new payout
  const runs = useRef(0);
  const holdFrom = useRef(Infinity);
  const tried = useRef(new Set<string>()); // `${payout id}|${act}` whose answer was lost: it may have gone through
  const load = useLoad<Payouts>('payouts', () => {
    const n = ++runs.current;
    return api.authed<Payouts>('GET', '/galaxy/money/payouts').then((r) => {
      setPulled(false);
      if (releases(n, holdFrom.current, runs.current, r.ok)) {
        holdFrom.current = Infinity;
        setChecking(false);
        setAdding(false);
      }
      return r;
    });
  });
  const d = load.data;
  const pull = () => {
    setPulled(true);
    setRepeat(false);
    load.reload();
  };

  const pots = d ? payoutPots(d) : [];
  // Mark paid or Cancel. notOpen is read again before it's shown: done if it's paid with this UTR, or this sheet's lost Cancel.
  const settle = async (p: PayoutRow, act: 'paid' | 'cancel', w: Write, utr: string): Promise<ApiError | null> => {
    setRepeat(false);
    const r = await api.authed(w.method, w.path, w.body);
    let e: ApiError | null = null;
    if (r.ok || made(r)) tried.current.delete(`${p.id}|${act}`);
    else {
      if (lost(r.status)) tried.current.add(`${p.id}|${act}`);
      e = r.error;
      if (e.error === 'notOpen') {
        const fresh = await api.authed<Payouts>('GET', '/galaxy/money/payouts');
        e = settleRefusal(act, e, tried.current.has(`${p.id}|${act}`), fresh.ok ? fresh.data.payouts.find((x) => x.id === p.id) : null, utr);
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
        <Header title="Payouts" onBack={back} right={pots.length > 0 ? <Pill label="New" onPress={() => setAdding(true)} /> : undefined} />
        <Chips options={PAYOUT_TABS} value={tab} onChange={setTab} />
        {!d ? (
          load.error && !pulled ? <Failed text="Couldn’t load payouts." error={load.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            {repeat && <Text style={ui.note}>{REPEAT}</Text>}
            {tab === 'payouts' && <PayoutList payouts={d.payouts} onPay={setPaying} />}
            {tab === 'earnings' && (d.earnings.length ? d.earnings.map((e) => <Earnings key={e.eventId} e={e} />) : <Empty text="No paid sales yet." />)}
            {tab === 'slots' && (d.venues.length ? d.venues.map((v) => <Earnings key={v.hostId} e={v} />) : <Empty text="No paid slots yet." />)}
          </>
        )}
      </ScrollView>
      {d && paying && <PaySheet key={paying.id} p={paying} accounts={d.accounts} onClose={() => setPaying(null)} settle={settle} />}
      {d && adding && <NewPayoutSheet pots={pots} checking={checking} onClose={() => setAdding(false)} onAnswer={afterNew} />}
    </View>
  );

  function afterNew(status: number, again: boolean) {
    setRepeat(again);
    if (lost(status)) {
      holdFrom.current = runs.current + 1;
      setChecking(true);
    }
    load.reload();
  }
}

// Payouts3: Asked, Paid and Cancelled; a tap on one asked opens PayoutPaid3.
function PayoutList({ payouts, onPay }: { payouts: PayoutRow[]; onPay: (p: PayoutRow) => void }) {
  const groups = payoutGroups(payouts);
  if (!groups.length) return <Empty text="No payouts yet." />;
  return groups.map((g) => (
    <View key={g.title}>
      <Section title={g.title} />
      <View style={s.list}>
        {g.rows.map((p) => {
          const x = payoutRow(p);
          return (
            <ListRow
              key={p.id}
              lead={<Face initials={x.face} shape="host" />}
              title={x.title}
              sub={x.sub}
              figure={{ value: x.amount }}
              tag={x.tag}
              side={x.side}
              onPress={canSettle(p) ? () => onPay(p) : undefined}
            />
          );
        })}
      </View>
    </View>
  ));
}

// PayoutPaid3: the bank's UTR and the reason, then Mark paid; Cancel payout on the same reason needs no UTR.
type Write = { method: 'POST'; path: string; body: object };
type Settle = (p: PayoutRow, act: 'paid' | 'cancel', w: Write, utr: string) => Promise<ApiError | null>;
function PaySheet({ p, accounts, onClose, settle }: { p: PayoutRow; accounts: Payouts['accounts']; onClose: () => void; settle: Settle }) {
  const [utr, setUtr] = useState('');
  return (
    <ReasonSheet
      open
      onClose={onClose}
      title={payTitle(p)}
      line={payLine(p, accounts)}
      placeholder="Reason"
      confirm="Mark paid"
      ready={utrOk(utr)}
      onConfirm={(reason) => settle(p, 'paid', paidWrite(p.id, utr, reason), utr)}
      other={{ label: 'Cancel payout', bad: true, ready: true, onConfirm: (reason) => settle(p, 'cancel', cancelPayoutWrite(p.id, reason), utr) }}
    >
      <TextLine label="UTR" value={utr} onChangeText={setUtr} placeholder="Bank reference" autoCapitalize="characters" autoCorrect={false} maxLength={40} />
    </ReasonSheet>
  );
}

// Earnings3: the event and its host, then its statement down to Left to pay.
function Earnings({ e }: { e: Parameters<typeof earningLines>[0] }) {
  const h = earningsHead(e);
  return (
    <>
      <View style={s.head}>
        <Text style={s.headTitle} accessibilityRole="header" numberOfLines={1}>
          {h.title}
        </Text>
        {!!h.host && (
          <Text style={s.headHost} numberOfLines={1}>
            {h.host}
          </Text>
        )}
      </View>
      <Group>
        {earningLines(e).map((l) => (
          <Line key={l.label} label={l.label} value={rupees(l.paise)} figure total={l.total} />
        ))}
      </Group>
    </>
  );
}

// New payout (no board; PaymentRefund3's pattern): where it's from, the amount (all that's left to start), the reason.
// Mounted only while open, so it starts on the pots as they are when it opens; it stays up if its pot goes, with the
// API's message. Its write key is the pot, amount and what's left as read (key.ts keyFor): the same amount again is a
// repeat, another is a new payout, and so is the same after a read shows less left (one that landed unseen). `onAnswer`
// gets every answer's status (0 for none), for the read after it, and whether it was a repeat.
function NewPayoutSheet({ pots, checking, onClose, onAnswer }: { pots: PayoutPot[]; checking: boolean; onClose: () => void; onAnswer: (status: number, repeat: boolean) => void }) {
  const [key, setKey] = useState(pots.length === 1 ? pots[0]!.key : undefined);
  const pot = pots.find((p) => p.key === key);
  const [text, setText] = useState(pot ? rupees(pot.left) : '');
  const amount = pot ? payoutAmount(text, pot.left) : null;
  return (
    <ReasonSheet
      open
      onClose={onClose}
      title="New payout"
      line={checking ? CHECKING_LINE : payoutLine(pot)}
      placeholder="Reason"
      confirm={payoutButton(amount)}
      ready={amount !== null && !checking}
      onConfirm={async (reason) => {
        if (!pot || amount === null) return { error: 'invalid', message: pot ? `Type an amount up to ${rupees(pot.left)}.` : 'Choose where it’s from.' };
        const target = payoutTarget('eventId' in pot.target ? pot.target.eventId : pot.target.hostId, amount, pot.left);
        const w = newPayoutWrite(pot.target, amount, reason, keyFor(target));
        const r = await api.authed(w.method, w.path, w.body);
        if (spent(r) || made(r)) done(target);
        onAnswer(r.ok ? 201 : r.status, r.ok && isRepeat(r.data)); // made, refused (tooMuch too) or lost: read what's left again
        if (r.ok || made(r)) return null;
        return r.error;
      }}
    >
      <PickLine
        label="From"
        options={pots.map((p) => ({ key: p.key, label: p.label }))}
        value={key}
        onPick={(k) => {
          setKey(k);
          const p = pots.find((x) => x.key === k);
          if (p) setText(rupees(p.left));
        }}
      />
      <TextLine label="Amount" figure value={text} onChangeText={setText} keyboardType="decimal-pad" inputMode="decimal" autoCorrect={false} />
    </ReasonSheet>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: layout.side, gap: 20 },
  head: { marginTop: layout.section, marginBottom: layout.heading, marginHorizontal: layout.side, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  headTitle: { flexShrink: 1, fontFamily: font.title, fontSize: 18, lineHeight: 22, color: color.text },
  headHost: { flexShrink: 1, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
