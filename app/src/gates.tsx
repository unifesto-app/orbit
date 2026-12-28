// The screens in front of the app (src/gate.ts says which): update Orbit, a suspended or closed account, one set to be
// deleted, and new terms. Made as the sign-in sheet is: Iris from the top, the logo, a title, a line and wide pills. No X:
// each is left by its own buttons. Your tickets opens the ones to come from any of them, and the gate waits meanwhile.
// On iOS it's drawn in a window of its own, as the note is (src/note.tsx), so it covers an open sheet too.
import { CONTACT } from '@orbit/contract';
import { type Href, router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';

import { logOut } from './account/foot';
import { Pill } from './account/kit';
import { day } from './account/rules';
import { type Gate, gateOf } from './gate';
import { openLink } from './openLink';
import { Figures } from './rows';
import { acceptTerms, keepAccount, setSuspended, signOut, useAccount, useSlots, useSuspended, useTickets } from './session';
import { Scene, styles as sheet } from './sheet';
import { color, font, space } from './theme';
import { openStore, useMinVersion, VERSION } from './versions';

export function useGate(): Gate | null {
  return gateOf({ path: usePathname(), version: VERSION, min: useMinVersion(), suspended: useSuspended(), me: useAccount() });
}

const home = () => router.dismissTo('/');
// Any open sheet goes first: iOS puts a pushed page under it.
const open = (page: Href) => {
  if (router.canDismiss()) router.dismissAll();
  router.push(page);
};
const closeSuspended = () => {
  setSuspended(null);
  home();
};

export function GateScreen({ gate }: { gate: Gate }) {
  const insets = useSafeAreaInsets();
  const events = useTickets().data?.upcoming.some((t) => t.status === 'confirmed') ?? false;
  const tickets = !!useSlots().data?.length || events;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Android's back closes a suspension, as its Close does, and leaves the app from the others.
  const { is } = gate;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (is === 'suspended') closeSuspended();
      else BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, [is]);

  async function ask(send: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    setError(await send());
    setBusy(false);
  }

  const { title, line } =
    gate.is === 'update'
      ? { title: 'Update Orbit', line: 'This version no longer works.' }
      : gate.is === 'suspended'
        ? gate
        : gate.is === 'deletion'
          ? { title: `Your account will be deleted on ${day(gate.due)}`, line: undefined }
          : { title: 'Our terms have changed', line: 'Accept them to keep using Orbit.' };

  // Neither platform reads a screen drawn over the app, or iOS an alert, by itself.
  useEffect(() => AccessibilityInfo.announceForAccessibility(line ? `${title}. ${line}` : title), [title, line]);
  useEffect(() => {
    if (error) AccessibilityInfo.announceForAccessibility(error);
  }, [error]);

  const body = (
    <View style={styles.screen} accessibilityViewIsModal>
      <View style={sheet.glow} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.big, paddingBottom: insets.bottom + space.big }]}>
        <Scene big />
        <View style={styles.words}>
          <Text style={sheet.title} accessibilityRole="header"><Figures text={title} /></Text>
          {!!line && <Text style={styles.line}><Figures text={line} /></Text>}
          {!!error && <Text style={styles.line}>{error}</Text>}
        </View>
        <View style={styles.buttons}>
          {gate.is === 'update' && <Pill label="Update" size="wide" onPress={openStore} />}
          {gate.is === 'suspended' && (
            <>
              <Pill label="Contact support" size="wide" onPress={() => openLink(`mailto:${CONTACT}`)} />
              <Plain label="Close" onPress={closeSuspended} />
            </>
          )}
          {gate.is === 'deletion' && (
            <>
              <Pill label="Keep my account" size="wide" disabled={busy} onPress={() => void ask(keepAccount)} />
              <Plain
                label="Not now"
                disabled={busy}
                onPress={() => {
                  signOut();
                  home();
                }}
              />
            </>
          )}
          {gate.is === 'terms' && (
            <>
              <Pill label="Accept" size="wide" disabled={busy} onPress={() => void ask(() => acceptTerms(gate.version))} />
              <Pill label="Read the terms" size="wide" dark onPress={() => openLink('https://heyorbit.in/terms')} />
              <Plain label="Log out" disabled={busy} onPress={logOut} />
              <Plain label="Delete account" disabled={busy} onPress={() => open('/account/delete')} />
            </>
          )}
          {tickets && <Plain label="Your tickets" onPress={() => open('/account/tickets')} />}
        </View>
      </ScrollView>
    </View>
  );
  return Platform.OS === 'ios' ? <FullWindowOverlay>{body}</FullWindowOverlay> : body;
}

// The other way out: no glass, so the first pill stands out, as src/app/allow.tsx's.
function Plain({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} style={({ pressed }) => [styles.plain, (pressed || disabled) && styles.dim]}>
      <Text style={styles.plainText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: color.ground },
  content: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 480, alignSelf: 'center', gap: space.big },
  words: { marginHorizontal: 20, gap: space.small },
  line: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary, textAlign: 'center' },
  buttons: { gap: space.small },
  plain: { marginHorizontal: 20, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  plainText: { fontFamily: font.title, fontSize: 14, color: color.text },
  dim: { opacity: 0.6 },
});
