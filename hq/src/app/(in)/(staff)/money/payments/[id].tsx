// A payment (Payment3, PaymentRefund3; Galaxy's /money/payments/[id]): the status, Charged, the statement that adds up
// (money.ts's statement), its details and refunds, and Refund up to what's left (POST …/refund {amountPaise, reason}).
// GET /galaxy/money/payments/:id writes no audit row, so a refund made reads the page once more. Read on opening and on
// a pull.
import { hasPage, type PaymentDetail } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextLine } from '../../../../../edit';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../../lines';
import { canRefund, paymentFile, refundAmount, refundButton, refundLeft, refundLines, refundStart, refundWrite, rupees, statement, type StatementLine } from '../../../../../money';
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
  const load = useLoad<PaymentDetail>(ok ? `payment|${id}` : null, () =>
    api.authed<PaymentDetail>('GET', `/galaxy/money/payments/${id}`).then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const d = load.data;
  const pull = () => {
    setPulled(true);
    load.reload();
  };

  const head = <Header title={d?.payment.userName ?? 'Payment'} onBack={back} />;
  if (!ok || !d)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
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
        {head}
        <Tags>
          <Tag text={f.tag.text} tone={f.tag.tone} />
        </Tags>
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        <Text style={st.big} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {f.big}
        </Text>
        <Text style={st.sub}>{f.sub}</Text>
        <Statement title="Charged" lines={s.charged} />
        <Statement title="Where it goes" lines={s.goes} />
        <Group title="Details">
          {f.details.map((l) => (
            <Line key={l.label} label={l.label} value={l.value} onPress={l.open ? () => openPage(l.open!) : undefined} />
          ))}
        </Group>
        {refunds.length > 0 && (
          <Group title="Refunds">
            {refunds.map((r) => (
              <Line key={r.id} label={r.label} sub={r.sub} value={r.value} />
            ))}
          </Group>
        )}
      </ScrollView>
      {can && (
        <ActionBar>
          <Button label="Refund" onPress={() => setRefunding(true)} />
        </ActionBar>
      )}
      {can && <RefundSheet key={`${d.payment.id}|${refundLeft(d)}`} d={d} open={refunding} onClose={() => setRefunding(false)} onDone={load.reload} />}
    </View>
  );
}

// A statement's group: each line's paise, then the total it adds up to.
function Statement({ title, lines }: { title: string; lines: readonly StatementLine[] }) {
  return (
    <Group title={title}>
      {lines.map((l, i) => (
        <Line key={`${i}|${l.label}`} label={l.label} value={rupees(l.paise)} figure total={l.total} />
      ))}
    </Group>
  );
}

// PaymentRefund3: the amount (all that's left to start), the reason, and Refund ₹… once the amount reads. Keyed by the
// payment and what's left, so a new amount left starts afresh; a refusal keeps both.
function RefundSheet({ d, open, onClose, onDone }: { d: PaymentDetail; open: boolean; onClose: () => void; onDone: () => void }) {
  const left = refundLeft(d);
  const [text, setText] = useState(refundStart(left));
  const amount = refundAmount(text, left);
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title={`Refund ${d.payment.userName ?? 'this payment'}`}
      line={`Up to ${rupees(left)} left`}
      placeholder="Reason · kept with the payment"
      confirm={refundButton(amount)}
      ready={amount !== null}
      onConfirm={async (reason) => {
        if (amount === null) return { error: 'invalid', message: `Type an amount up to ${rupees(left)}.` };
        const w = refundWrite(d.payment.id, amount, reason);
        const r = await api.authed(w.method, w.path, w.body);
        if (!r.ok) return r.error;
        onDone(); // GET …/payments/:id is not audited: read it once for the new statement and what's left
        return null;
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
