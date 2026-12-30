// Add or replace where Orbit pays a host (Play Partner canvas, page "New look", NewBank, approved 23 Dec 2026; plan NB28
// PLAY9b), from Money in either host app: a bank account (the holder's name, the number twice and the IFSC, which names
// the bank) or a UPI ID, picked by chips. PUT /hosts/:id/payout-account; Orbit checks it by hand against a cancelled
// cheque or statement, within 72 hours (owner, NB28 Q1), and pays only to a verified account. Every Admin is told (an
// email only to a proved address, so the sheet says told). With more than one host, a row says which this is for.
// While a change of the host's owner holds the account (EVENT27), the sheet says so and from when, with no form.
// The API answers with the account masked, which the sent sheet shows. Admins only: the API answers anyone else with
// nothing.
// ponytail: no "Confirm it's you" (a passkey or a code) before a replacement yet; it comes with step-up in the host apps.
import type { PayoutAccount } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Wide } from '@orbit/mobile/parts';
import { Loading, Skeleton } from '@orbit/mobile/states';
import { color, font, stoneAt } from '@orbit/mobile/theme';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, type TextInputProps, View } from 'react-native';

import { useHeld } from '../hostMoney';
import { type BankForm, bankCheck } from '../money';
import { api, useSession } from '../session';
import { dayLabel } from '../station/day';
import { Chip, close, Sheet, SheetSays } from '../station/ui';
import { Line, LineInput, Lines } from './request';

// The keyboard doesn't learn or offer account numbers.
const PRIVATE: TextInputProps = { autoCorrect: false, autoComplete: 'off', textContentType: 'none', spellCheck: false };

export default function Bank() {
  const { hostId, name = '', replace } = useLocalSearchParams<{ hostId: string; name?: string; replace?: string }>();
  const swap = replace === '1';
  const me = useSession()?.me;
  const several = !!me && me.teams.filter((t) => t.owner || t.admin).length > 1;
  const had = useLoad<PayoutAccount | null>(swap && hostId ? `account|${hostId}` : null, () => api.authed('GET', `/hosts/${hostId}/payout-account`)).data;
  const { held, reading } = useHeld(hostId);
  const [kind, setKind] = useState<'bank' | 'upi'>('bank');
  const [f, setF] = useState<BankForm>({});
  const [said, setSaid] = useState<{ text: string; amber: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<PayoutAccount | null>(null);
  const sending = useRef(false);
  const c = bankCheck(f, kind);
  const field = (k: keyof BankForm) => ({
    value: f[k] ?? '',
    onChangeText: (t: string) => {
      setF((x) => ({ ...x, [k]: t }));
      setSaid(null);
    },
  });
  const send = async () => {
    if (!c.ok || sending.current || !hostId) return;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    const r = await api.authed<PayoutAccount>('PUT', `/hosts/${hostId}/payout-account`, c.body);
    setBusy(false);
    if (r.ok) return setSent(r.data); // `sending` stays set: it went
    sending.current = false;
    setSaid(r.status === 0 ? { text: 'Can’t reach Orbit. Try again.', amber: true } : { text: r.error.message, amber: false });
  };

  if (sent)
    return (
      <Sheet title="Sent for checking">
        <Lines flush>
          <Value label="New account" value={`${sent.bankName} ••${sent.last4}`} />
          {sent.until && <Value label="Checked by" value={dayLabel(Date.parse(sent.until))} />}
          <Value label="Payouts till then" value="On hold" />
          <Value label="Every Admin" value="Told" />
        </Lines>
        <Wide label="Done" onPress={close} />
      </Sheet>
    );

  const title = swap ? 'Replace bank account' : 'Add bank account';
  if (held || reading)
    return (
      <Sheet title={title}>
        {held ? (
          <>
            <SheetSays title={held.title} text={held.line} />
            <Wide label="Close" onPress={close} />
          </>
        ) : (
          <Loading label="Loading" style={st.loading}>
            <Skeleton width="100%" height={56} />
            <Skeleton width="100%" height={56} />
            <Skeleton width="100%" height={52} round />
          </Loading>
        )}
      </Sheet>
    );

  return (
    <Sheet title={title}>
      <Lines flush>
        {several && !!name && <Value label="For" value={name} />}
        {swap && had && <Value label="Replacing" value={`${had.bankName} ••${had.last4}`} muted />}
        <View style={st.chips} accessibilityRole="radiogroup">
          {(['bank', 'upi'] as const).map((k) => (
            <Chip
              key={k}
              label={k === 'bank' ? 'Bank account' : 'UPI ID'}
              on={kind === k}
              onPress={() => {
                setKind(k);
                setSaid(null);
              }}
            />
          ))}
        </View>
        {kind === 'upi'
          ? [
              <LineInput key="upi" label="UPI ID" placeholder="name@okicici" keyboardType="email-address" autoCapitalize="none" maxLength={100} {...PRIVATE} {...field('upi')} />,
              <LineInput key="holder" label="Holder" placeholder={name || 'As the bank has it'} autoCapitalize="words" maxLength={100} {...PRIVATE} {...field('holder')} />,
            ]
          : [
              <LineInput key="holder" label="Account holder" placeholder="As the bank has it" autoCapitalize="words" maxLength={100} {...PRIVATE} {...field('holder')} />,
              <LineInput key="account" label="Account number" placeholder="9 to 18 digits" keyboardType="number-pad" {...PRIVATE} {...field('account')} />,
              <LineInput key="again" label="Number again" placeholder="To be sure" keyboardType="number-pad" {...PRIVATE} {...field('again')} />,
              <LineInput key="ifsc" label="IFSC" placeholder="HDFC0001234" autoCapitalize="characters" {...PRIVATE} {...field('ifsc')} />,
              <Value key="bank" label="Bank" value={c.bank ?? 'From the IFSC'} faint={!c.bank} />,
            ]}
      </Lines>
      <SheetSays text={said?.text ?? c.why ?? 'Orbit checks it within 72 hours, and payouts wait till then. Every Admin is told.'} amber={said?.amber} />
      <Wide label={busy ? 'Sending…' : c.ok ? `${swap ? 'Replace with' : 'Add'} ${c.to}` : swap ? 'Replace' : 'Add'} disabled={!c.ok || busy} onPress={() => void send()} />
    </Sheet>
  );
}

/** A row read back: its label, and the value at the right (its numbers in figures); grey when `muted`, fainter when `faint`. */
function Value({ label, value, muted = false, faint = false }: { label: string; value: string; muted?: boolean; faint?: boolean }) {
  return (
    <View accessible>
      <Line label={label}>
        <Text style={[st.value, muted && st.muted, faint && st.faint]}>
          <Figures>{value}</Figures>
        </Text>
      </Line>
    </View>
  );
}

const st = StyleSheet.create({
  loading: { gap: 12 },
  chips: { paddingVertical: 12, flexDirection: 'row', gap: 8 },
  value: { flexShrink: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  muted: { color: color.secondary },
  faint: { color: stoneAt(0.4) },
});
