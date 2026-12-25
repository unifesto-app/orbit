// Transactions: every payment that took money, newest first, from GET /me/payments with the terms it sold under (Money
// doc: frozen at sale): the ticket price, the fee as a line of its own and never a percentage, and the payment ID the
// receipt email carries. A refunded one says how much went back. Signed out, a line and Sign in.
import { formatPrice } from '@orbit/contract';
import { Fragment, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Note, Row, Rows, SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { day, year } from '../../account/rules';
import { useLoad } from '../../load';
import { paymentsApi } from '../../pay';
import { Failed, Waiting } from '../../rows';
import { api, useSession } from '../../session';
import { color, figures } from '../../theme';

export default function Transactions() {
  const me = useSession()?.me.id;
  const page = useLoad(me ? `payments|${me}` : null, () => paymentsApi(api).mine());
  const [now] = useState(Date.now);
  return (
    <AccountPage at="/account/transactions" title="Transactions">
      {!me ? (
        <SignInNote>Sign in to see what you’ve paid.</SignInNote>
      ) : !page.data ? (
        page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />
      ) : page.data.length === 0 ? (
        <Note>Nothing paid yet.</Note>
      ) : (
        <Rows>
          {page.data.map((p) => {
            const paid = year(p.createdAt) === year(now) ? day(p.createdAt) : `${day(p.createdAt)} ${year(p.createdAt)}`;
            const lines = [<Fragment key="price"><Text style={styles.num}>{formatPrice(p.pricePaise)}</Text>{p.feePaise ? <> + <Text style={styles.num}>{formatPrice(p.feePaise)}</Text> fee</> : ''}</Fragment>, <Fragment key="paid"><Text style={styles.num}>{paid}</Text> · {p.razorpayPaymentId}</Fragment>];
            if (p.refundedPaise) lines.push(<Fragment key="refund"><Text style={styles.num}>{formatPrice(p.refundedPaise)}</Text> refunded{p.refundedAt ? <> <Text style={styles.num}>{day(p.refundedAt)}</Text></> : ''}</Fragment>);
            else if (p.status === 'refundPending') lines.push(<Fragment key="refund">Refund on its way</Fragment>);
            return (
              <View key={p.id} style={styles.line}>
                <Row
                  label={p.eventTitle ?? p.hostName}
                  note={lines.flatMap((l, i) => (i ? ['\n', l] : [l]))}
                  right={<Text style={styles.total}>{formatPrice(p.amountPaise)}</Text>}
                />
              </View>
            );
          })}
        </Rows>
      )}
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  line: { paddingVertical: 4 }, // room for its three lines
  total: { alignSelf: 'flex-start', marginTop: 2, ...figures, fontSize: 15, color: color.text },
  num: { ...figures }, // the amounts and dates inside the note's words
});
