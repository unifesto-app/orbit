// Sign in a browser (WEB9), from Sign-in and security: scans the code heyorbit.in shows on its sign-in page, says which
// browser is asking, and signs it in on yes (api/src/auth/qr.ts). Only this camera reads the code: it isn't a link, so
// one sent in a message or on a poster opens nothing. The browser names itself, so the question says to look at it.
// Anything else in view (a ticket, a UPI code) is passed over. Each answer is one request; a code that ran out goes back
// to the camera with the API's word why.
import { type QrAsking, readQrSignIn } from '@orbit/contract';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';

import { Note, Pill, SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { api, useSession } from '../../session';
import { color, font, radius, space } from '../../theme';

export default function Browser() {
  const me = useSession()?.me;
  return <AccountPage at="/account/security" sub title="Sign in a browser">{me ? <Scan key={me.id} /> : <SignInNote>Sign in to use it.</SignInNote>}</AccountPage>;
}

function Scan() {
  const [perm, ask, get] = useCameraPermissions({ request: true });
  const [asking, setAsking] = useState<(QrAsking & { scan: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const out = useRef(false); // one request at a time; the camera sees the same code many times a second
  const spent = useRef(new Set<string>()); // codes the API has refused, still in view

  // Read again on coming back from Settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void get());
    return () => sub.remove();
  }, [get]);

  const once = async (job: () => Promise<void>) => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    try {
      await job();
    } finally {
      out.current = false;
      setBusy(false);
    }
  };

  const onCode = ({ data }: BarcodeScanningResult) => {
    const scan = readQrSignIn(data);
    if (!scan || spent.current.has(scan)) return;
    void once(async () => {
      const r = await api.authed<QrAsking>('POST', '/me/qr/look', { scan });
      if (r.ok) {
        setError(null);
        return setAsking({ ...r.data, scan });
      }
      if (r.status === 404 || r.status === 409) spent.current.add(scan);
      setError(r.error.message);
    });
  };

  const answer = (yes: boolean) =>
    void once(async () => {
      const { scan } = asking!;
      const r = await api.authed('POST', '/me/qr/answer', { scan, yes });
      if (r.ok) return router.back();
      if (r.status !== 404) return setError(r.error.message); // no answer: the question stays, to try again
      // It ran out, or an answer whose reply was lost got there: Devices in Sign-in and security says which.
      setError(`${r.error.message} If you’d already said yes, check Devices.`);
      spent.current.add(scan);
      setAsking(null);
    });

  if (asking)
    return (
      <View style={styles.ask}>
        <Text style={styles.name} accessibilityRole="header">
          Sign in {asking.name}?
        </Text>
        <Text style={styles.line}>Say yes only if you’re looking at this browser now. It gets your whole account.</Text>
        {error && <Note>{error}</Note>}
        <View style={styles.pills}>
          <Pill label="Yes, sign it in" size="wide" onPress={() => answer(true)} disabled={busy} />
          <Pill label="No" size="wide" muted onPress={() => answer(false)} disabled={busy} />
        </View>
      </View>
    );

  return (
    <View style={styles.ask}>
      {perm?.granted ? (
        <View style={styles.frame}>
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy ? undefined : onCode} />
        </View>
      ) : (
        perm && (
          <>
            <Note>The camera’s off. Scanning needs it.</Note>
            <Pill label={perm.canAskAgain ? 'Allow camera' : 'Open phone settings'} size="wide" onPress={() => void (perm.canAskAgain ? ask() : Linking.openSettings())} />
          </>
        )
      )}
      {error && <Note>{error}</Note>}
      <Text style={styles.line}>On your computer, open heyorbit.in/login and point this at the code.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { marginTop: space.big, gap: space.small + 8 },
  name: { marginHorizontal: 20, fontFamily: font.title, fontSize: 24, lineHeight: 30, color: color.text },
  line: { marginHorizontal: 20, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary },
  pills: { gap: space.small, marginTop: space.small },
  frame: { width: '100%', maxWidth: 420, alignSelf: 'center', aspectRatio: 1, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: '#000' },
});
