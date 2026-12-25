// A payment (Payment3, PaymentRefund3; Galaxy's /money/payments/[id]): the status, Charged, the statement that adds up
// (money.ts's statement), its details and refunds, and Refund up to what's left (POST …/refund {amountPaise, reason}).
// GET /galaxy/money/payments/:id writes no audit row, so every refund answer, made, refused or lost, reads the page once
// more; a lost one (no answer, or a server error) keeps Refund off until that read is in (money.ts refundHold). Read on
// opening and on a pull.
import { hasPage, isRepeat, type PaymentDetail, REPEAT } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextLine } from '../../../../../edit';
import { done, keyFor, spent } from '../../../../../key';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../../lines';
import { canRefund, paymentFile, REFUND_MS, refundAmount, refundButton, refundHold, refundLeft, refundLine, refundLines, refundStart, refundWrite, releases, rupees, statement, type StatementLine } from '../../../../../money';
import { openPage, Page } from '../../../../../page';
import { isId } from '../../../../../requests';
import { api, useSession } from '../../../../../session';
import { ReasonSheet } from '../../../../../sheet';
import { Empty, Failed, Loading } from '../../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function PaymentScreen() {
  return (
    <Page web="/money/payments/[id]" title="Payment">
      <PaymentPage />
    </Page>
  );
}

function PaymentPage() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const [pulled, setPulled] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [checking, setChecking] = useState(false); // a refund's answer was lost: Refund stays off until a read lands
  const [repeat, setRepeat] = useState(false); // the last refund answer was a repeat (API33): REPEAT, not a new refund
  const runs = useRef(0); // reads started
  const holdFrom = useRef(Infinity); // the first read that can end `checking`: one started after the lost answer
  const load = useLoad<PaymentDetail>(ok ? `payment|${id}` : null, () => {
    const n = ++runs.current;
    return api.authed<PaymentDetail>('GET', `/galaxy/money/payments/${id}`).then((r) => {
      setPulled(false);
      // Only the newest read releases the hold: useLoad drops an older one's data, so it proves nothing. Releasing it
      // closes the sheet: a refund that did land then shows first in Refunds, not as the same amount offered again.
      if (releases(n, holdFrom.current, runs.current, r.ok)) {
        holdFrom.current = Infinity;
        setChecking(false);
        setRefunding(false);
      }
      return r;
    });
  });
  const d = load.data;
  const pull = () => {
    setPulled(true);
    load.reload();
  };

  // Every refund answer reads the page again; a lost one holds Refund off until that read is in.
  const afterRefund = (status: number, again: boolean) => {
    setRepeat(again);
    if (refundHold(status)) {
      holdFrom.current = runs.current + 1;
      setChecking(true);
    }
    load.reload();
  };

  if (!ok || !d)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Payment" onBack={back} />
        {!ok ? <Empty text="That payment isn’t here." /> : load.error ? <Failed text="Couldn’t load the payment." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const f = paymentFile(d.payment, { events: hasPage(staff, 'events'), hosts: hasPage(staff, 'hosts') });
  const s = statement(d);
  const refunds = refundLines(d);
  const can = canRefund(d);
  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + (can ? BAR_SPACE : space.big) }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title={f.title} onBack={back} />
        <Tags>
          <Tag text={f.tag.text} tone={f.tag.tone} />
        </Tags>
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        {repeat && <Text style={ui.note}>{REPEAT}</Text>}
        <Text style={st.big} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {f.big}
        </Text>
        <Text style={st.sub}>{f.sub}</Text>
        <Statement title="Charged" lines={s.charged} />
        {s.goes && <Statement title="Where it goes" lines={s.goes} />}
        <Group title="Details">
          {f.details.map((l) => (
            <Line key={l.label} label={l.label} value={l.value} onPress={l.open ? () => openPage(l.open!) : undefined} />
          ))}
        </Group>
        {refunds.length > 0 && (
          <Group title="Refunds">
            {refunds.map((r) => (
              <Line key={r.id} label={r.label} sub={r.sub} figure right={<Tag text={r.status} tone={r.tone} />} />
            ))}
          </Group>
        )}
      </ScrollView>
      {can && (
        <ActionBar>
          <Button label="Refund" onPress={() => setRefunding(true)} disabled={checking} />
        </ActionBar>
      )}
      {can && <RefundSheet key={`${d.payment.id}|${refundLeft(d)}`} d={d} open={refunding} checking={checking} onClose={() => setRefunding(false)} onAnswer={afterRefund} />}
    </View>
  );
}

// A statement's group: each line's paise, then the total it adds up to.
function Statement({ title, lines }: { title: string; lines: readonly StatementLine[] }) {
  return (
    <Group title={title}>
      {lines.map((l, i) => (
        <Line key={`${i}|${l.label}`} label={l.label} sub={l.sub} value={rupees(l.paise)} figure total={l.total} />
      ))}
    </Group>
  );
}

// PaymentRefund3: the amount (all that's left to start), the reason, and Refund ₹… once the amount reads. Keyed by the
// payment and what's left, so a refund that landed starts afresh on the new amount left; an unchanged one keeps the
// amount, the reason and the error. Its write key (API28) is the payment's and what's left as read (key.ts keyFor), the
// same on every press, even after leaving and coming back, till a refund is made or keyUsed; a read that shows less left
// (a refund that landed unseen) makes a new one. `onAnswer` gets every answer's status (0 for none), for the read after
// it, and whether it was a repeat.
function RefundSheet({ d, open, checking, onClose, onAnswer }: { d: PaymentDetail; open: boolean; checking: boolean; onClose: () => void; onAnswer: (status: number, repeat: boolean) => void }) {
  const left = refundLeft(d);
  const [text, setText] = useState(refundStart(left));
  const amount = refundAmount(text, left);
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title={`Refund ${d.payment.userName ?? 'this payment'}`}
      line={refundLine(d.payment, left, amount, checking)}
      placeholder="Reason · kept with the payment"
      confirm={refundButton(amount)}
      ready={amount !== null && !checking}
      onConfirm={async (reason) => {
        if (amount === null) return { error: 'invalid', message: `Type an amount up to ${rupees(left)}.` };
        const target = `refund:${d.payment.id}:${left}`; // not by amount: another amount after a lost one is keyUsed
        const w = refundWrite(d.payment.id, amount, reason, keyFor(target));
        const r = await api.authed(w.method, w.path, w.body, REFUND_MS);
        if (spent(r)) done(target);
        onAnswer(r.ok ? 201 : r.status, r.ok && isRepeat(r.data)); // made, refused (a 400 tooMuch too) or lost: read what's left again
        return r.ok ? null : r.error;
      }}
    >
      <TextLine label="Amount" figure value={text} onChangeText={setText} keyboardType="decimal-pad" inputMode="decimal" autoCorrect={false} />
    </ReasonSheet>
  );
}

const st = StyleSheet.create({
  big: { marginTop: layout.block, marginHorizontal: layout.side, ...figures, fontSize: 52, lineHeight: 52, color: color.text },
  sub: { marginTop: 8, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
