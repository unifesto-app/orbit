// Orbit's host agreement (Galaxy staff plan, PR 9), in both host apps for a host's Admins: read it; the owner signs it
// with their typed full name and a code on WhatsApp. Payouts wait till they do (the API's agreementNeeded), nothing
// else. GET /hosts/:id/agreement, then the owner's paper at POST /me/papers/:id/code and POST /me/papers/:id.
// AgreementBanner opens it from Money and Host (Venue in Play Partner) while the host isn't current.
// ponytail: no PDF download here; the owner gets their signed copy in Galaxy's My papers, staff on the host's page.
import type { HostAgreement } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { dayLabel, istDate } from '../launch/money';
import { Card, Field, Note, Pill, Row, Wide } from '../launch/ui';
import { api } from '../session';
import { Frame, s } from './request';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const load = (hostId: string) => api.authed<HostAgreement>('GET', `/hosts/${hostId}/agreement`);

/** A line on Money and Host while the host's owner hasn't signed: payouts wait for it. Read again on each view. */
export function AgreementBanner({ hostId }: { hostId: string }) {
  const a = useLoad<HostAgreement>(`agreement|${hostId}`, () => load(hostId));
  const seen = useRef(false);
  const { reload } = a;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) reload(); // back from signing
      seen.current = true;
    }, [reload]),
  );
  if (!a.data || a.data.current) return null;
  return (
    <Card style={styles.banner}>
      <Row
        label={a.data.owner ? 'Sign Orbit’s host agreement' : 'Orbit’s host agreement'}
        note={a.data.owner ? 'Payouts wait until you sign it' : 'Payouts wait until the owner signs it'}
        onPress={() => router.push({ pathname: '/agreement', params: { hostId } })}
      />
    </Card>
  );
}

export default function Agreement() {
  const { hostId } = useLocalSearchParams<{ hostId: string }>();
  const a = useLoad<HostAgreement>(hostId ? `agreement|${hostId}` : null, () => load(hostId));
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signed, setSigned] = useState(false); // till the read after it lands, so Sign can't go twice
  const working = useRef(false);
  const d = a.data;
  const paper = d?.paper;
  // A new paper (a newer version, or one staff sent) starts afresh: no code sent for it yet. Set while rendering, as
  // @orbit/mobile/load does for its key.
  const [shown, setShown] = useState(paper?.id);
  if (shown !== paper?.id) {
    setShown(paper?.id);
    setSentTo(null);
    setCode('');
    setSigned(false);
  }

  // Signed: read again, and the signed version shows.
  const done = () => {
    setSigned(true);
    a.reload();
  };
  // One request at a time; what went wrong shows under the fields. Signed meanwhile counts as signed; a paper that
  // changed or went (a newer version, withdrawn) is read again.
  async function run<T>(go: () => Promise<Result<T>>) {
    if (working.current) return null;
    working.current = true;
    setBusy(true);
    setSaid(null);
    const r = await go();
    working.current = false;
    setBusy(false);
    if (r.ok) return r.data;
    if (r.error.error === 'signed') done();
    else if (r.status === 404 || r.error.error === 'newer' || r.error.error === 'notOpen') {
      setSentTo(null);
      setCode('');
      setSaid('The agreement changed meanwhile, so here it is again. Read it, then sign.');
      a.reload();
    } else setSaid(r.error.message);
    return null;
  }
  const send = async () => {
    const r = await run(() => api.authed<{ phone: string }>('POST', `/me/papers/${paper!.id}/code`));
    if (r) setSentTo(r.phone);
  };
  const sign = async () => {
    if (await run(() => api.authed('POST', `/me/papers/${paper!.id}`, { name: name.trim(), code }))) done();
    else setCode('');
  };
  const mine = !!paper && d!.owner;
  const foot = mine ? (
    sentTo ? (
      <Wide label={signed ? 'Signed' : busy ? 'Signing…' : 'Sign'} disabled={busy || signed || code.length !== 6 || name.trim().length < 2} onPress={() => void sign()} />
    ) : (
      <Wide label={busy ? 'Sending…' : 'Get the code'} disabled={busy || name.trim().length < 2} onPress={() => void send()} />
    )
  ) : undefined;

  return (
    <Frame step={null} onBack={back} foot={foot}>
      <Text style={s.title} accessibilityRole="header">
        {paper?.title ?? 'Host agreement'}
      </Text>
      {a.error && (
        <>
          <Note>{a.error.message}</Note>
          <View style={s.retry}>
            <Pill label="Try again" onPress={a.reload} />
          </View>
        </>
      )}
      {d && !paper && (
        <Text style={s.line}>
          {d.signed
            ? <>Signed: version <Text style={figures}>{d.signed.version}</Text>, <Text style={figures}>{dayLabel(istDate(Date.parse(d.signed.signedAt)))}</Text>. Payouts are open.</>
            : 'Orbit has no host agreement for you to sign yet.'}
        </Text>
      )}
      {paper && (
        <>
          <Text style={s.line}>Version <Text style={figures}>{paper.version}</Text>{paper.host ? ` · for ${paper.host.name}` : ''}</Text>
          <Text style={styles.body} selectable>
            {paper.body}
          </Text>
          {mine ? (
            <View style={s.fields}>
              <Field label="Your full name, as your signature" value={name} onChangeText={setName} autoCapitalize="words" autoCorrect={false} maxLength={120} />
              {sentTo && (
                <Field label="6-digit code" code value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={6} autoFocus />
              )}
            </View>
          ) : (
            <Note>Only the host’s owner signs it. Payouts wait until they do.</Note>
          )}
          {said && <Note live>{said}</Note>}
          {mine && (
            <>
              <Note>{sentTo ? `Enter the code we sent on WhatsApp to ${sentTo}.` : 'You sign as the host’s owner with your typed name and a code we send on WhatsApp.'}</Note>
              {sentTo && (
                <View style={s.retry}>
                  <Pill label="Send a new code" onPress={busy ? undefined : () => void send()} />
                </View>
              )}
            </>
          )}
        </>
      )}
    </Frame>
  );
}

const styles = StyleSheet.create({
  banner: { marginTop: space.big },
  body: { marginTop: 20, marginHorizontal: 20, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
});
