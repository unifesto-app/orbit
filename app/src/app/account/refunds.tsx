// Refunds: every refund of your payments, newest first, from GET /me/refunds, with the Booking doc's status words
// (Requested, Refunded, "Refund failed, retrying"; src/pay.ts) and the exact amount coming back. Signed out, a line and
// Sign in.
import { formatPrice } from '@orbit/contract';
import { StyleSheet, Text, View } from 'react-native';

import { Note, Row, Rows, SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { day } from '../../account/rules';
import { useLoad } from '../../load';
import { paymentsApi, refundWord } from '../../pay';
import { Failed, Waiting } from '../../rows';
import { api, useSession } from '../../session';
import { figures } from '../../theme';

export default function Refunds() {
  const me = useSession()?.me.id;
  const page = useLoad(me ? `refunds|${me}` : null, () => paymentsApi(api).refunds());
  return (
    <AccountPage at="/account/refunds" title="Refunds">
      {!me ? (
        <SignInNote>Sign in to see your refunds.</SignInNote>
      ) : !page.data ? (
        page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />
      ) : page.data.length === 0 ? (
        <Note>No refunds.</Note>
      ) : (
        <Rows>
          {page.data.map((r) => (
            <View key={r.id} style={styles.line}>
              <Row
                label={r.eventTitle ?? r.hostName}
                note={<><Text style={styles.num}>{formatPrice(r.amountPaise)}</Text> · asked <Text style={styles.num}>{day(r.createdAt)}</Text>{r.status === 'processed' && <>{'\n'}Sent <Text style={styles.num}>{day(r.updatedAt)}</Text></>}</>}
                value={refundWord(r.status)}
              />
            </View>
          ))}
        </Rows>
      )}
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  line: { paddingVertical: 4 }, // room for its three lines
  num: { ...figures }, // the amount and the dates inside the note's words
});
