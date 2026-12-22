// Delete account (App Store 5.1.1(v), Play's account deletion rule): host's flow (host/src/app/account.tsx), opened from
// Account's Sign-in card, from No access (an account with no staff access deletes too) and from the lock (a root screen,
// so it opens above it: an account made on a phone with no passcode never unlocks). Its steps and words are
// deleteSteps.ts:
// - Delete account, on GET /me/deletion: the date, what blocks it (a host you started, the only holder of Staff), what
//   goes, what is wiped and what stays. Delete asks once more in an alert, then reads GET /me/security;
// - Confirm it's you, when this device hasn't proved a way in for 10 minutes or is in the 7-day hold after "Is this
//   you?": a code to the account's own phone or email (POST /auth/code, with the app's proof), then POST /me/fresh;
// - then POST /me/deletion: every device signs out, this one too (the guards go to Sign in), and the due date shows.
// Its refusals (the hold, a blocker that came since) and a refused code come up as an alert with the API's own message,
// as host's do. A code that wouldn't send shows its message under the step.
// An account already set to be deleted (signed in again within the 30 days) ends the page with Keep my account: POST
// /me/deletion/keep. A review account's request is accepted and never carried out (api/src/auth/deletion.ts); this
// shows the API's answer like any other.
import type { Security } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { Field, Figures, Header, Pill, Section, Wide, layout, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Deletion, GRACE_MS, type Step, type Via, afterSecurity, asSent, backFrom, blockerLine, confirmLine, day, dueOf, footOf, waysToConfirm } from '../deleteSteps';
import { requestCode } from '../proof';
import { api, refreshMe, signOut, useSession } from '../session';
import { clock, secondsLeft } from '../signinSteps';

export default function Delete() {
  const me = useSession()?.me;
  const [step, setStep] = useState<Step>({ at: 'delete' });
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // `busy`, read at once: one request at a time
  const live = useRef(true); // still on screen: one left mid-request (a swipe, the lock) never goes on to the deletion
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const [problem, setProblem] = useState<string | null>(null);
  const del = useLoad<Deletion>(me ? `deletion|${me.id}` : null, () => api.authed<Deletion>('GET', '/me/deletion'), { keep: true });
  // Said aloud when it appears: iOS has no live regions.
  useEffect(() => {
    if (problem) AccessibilityInfo.announceForAccessibility(problem);
  }, [problem]);
  const go = (next: Step) => {
    setProblem(null);
    setStep(next);
  };
  const back = () => {
    if (busy) return;
    const next = backFrom(step);
    if (next) return go(next);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  // The system's back goes a step too, and neither while a request runs: iOS's edge swipe leaves only from Delete
  // account, and Android's back button goes from Confirm it's you and the code to Delete account (host's request.tsx).
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: step.at === 'delete' && !busy });
  }, [navigation, step.at, busy]);
  const at = useRef(step);
  at.current = step;
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (working.current) return true;
        const next = backFrom(at.current);
        if (!next) return false;
        setProblem(null);
        setStep(next);
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  // One request at a time; its message shows under the step, or as an alert when `loud`. False when the API said no,
  // null when one was already under way.
  async function run<T>(request: () => Promise<Result<T>>, then: (data: T) => void, loud = false): Promise<boolean | null> {
    if (working.current) return null;
    working.current = true;
    setBusy(true);
    setProblem(null);
    const r = await request();
    working.current = false;
    setBusy(false);
    if (!r.ok) {
      if (loud) Alert.alert(r.error.message);
      else setProblem(r.error.message);
      return false;
    }
    then(r.data);
    return true;
  }

  // The deletion itself. Refused, it goes back to Delete account and reads the list again: a blocker that came since, or
  // a deletion already asked for.
  const remove = () =>
    run(
      () => api.authed<{ dueAt: string }>('POST', '/me/deletion'),
      ({ dueAt }) => {
        signOut(); // every session has ended on the API, this one too; the guards go to Sign in
        Alert.alert('Account set to be deleted', `Your account will be deleted on ${day(dueAt)}. To keep it, sign in to Orbit HQ or the Orbit app before then and tap Keep my account.`);
      },
      true,
    ).then((ok) => {
      if (ok !== false) return;
      go({ at: 'delete' });
      del.reload();
    });
  // Delete: straight on when this device is fresh and not held, otherwise Confirm it's you first.
  const start = () =>
    void run(
      () => api.authed<Security>('GET', '/me/security'),
      (sec) => {
        const next = afterSecurity(sec);
        if (next !== 'remove') go(next);
        else if (live.current) void remove();
      },
      true,
    );
  // Keep my account: the pending deletion called off, and the account read again; refused too, so a stale "set to be
  // deleted" doesn't leave Keep on screen.
  const keep = () =>
    void run(
      () => api.authed('POST', '/me/deletion/keep'),
      () => {
        void refreshMe();
        del.reload();
        Alert.alert('Your account stays', 'It won’t be deleted.');
      },
      true,
    ).then((ok) => {
      if (ok !== false) return;
      void refreshMe();
      del.reload();
    });
  const send = (via: Via, to: string, shown: string) =>
    void run(
      async () => asSent(await requestCode(to)),
      (d) => go({ at: 'code', via, to, shown, until: Date.now() + d.retryIn * 1000 }),
    );
  const check = (via: Via, code: string) => run(
      () => api.authed('POST', '/me/fresh', { via, code }),
      () => {
        if (live.current) void remove();
      },
      true,
    );

  if (!me) return null; // the root layout sends a signed-out phone to Sign in
  const d = del.data;
  const due = dueOf(d, me.deletionDue);
  const foot = footOf(d, me.deletionDue);
  const said = problem ? <Text style={s.problem}>{problem}</Text> : null;

  if (step.at === 'delete')
    return (
      <Frame
        title="Delete account"
        onBack={back}
        foot={
          foot === 'keep' ? (
            <Wide label={busy ? 'Keeping…' : 'Keep my account'} disabled={busy} onPress={keep} />
          ) : foot ? (
            <Wide
              label={busy ? 'Deleting…' : 'Delete account'}
              disabled={busy || foot === 'blocked'}
              onPress={() =>
                Alert.alert('Delete your account?', `Every device signs out now. Your account is deleted on ${day(Date.now() + GRACE_MS)}. Sign in to the Orbit app before then to keep it.`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: start },
                ])
              }
            />
          ) : null
        }
      >
        <Text style={s.line}>This deletes your Orbit account in every Orbit app, not only this one.</Text>
        {del.error && !d && (
          <>
            <Text style={ui.note}>{del.error.message}</Text>
            <View style={ui.out}>
              <Pill label="Try again" onPress={del.reload} />
            </View>
          </>
        )}
        {(d || due) && (
          <>
            <Section title="Deleted on" />
            <View style={s.list}>
              <Text style={[s.item, figures]}>{day(due ?? Date.now() + GRACE_MS)}</Text>
            </View>
            {due && <Text style={ui.note}>Already asked for</Text>}
          </>
        )}
        {d && d.blockers.length > 0 && (
          <>
            <Section title="Before it can go" />
            <View style={s.list}>
              {d.blockers.map((b) => {
                const line = blockerLine(b);
                return (
                  <View key={b.kind === 'ownsHost' ? b.hostId : b.kind}>
                    <Text style={s.item}>{line.label}</Text>
                    {line.note && <Text style={s.small}>{line.note}</Text>}
                  </View>
                );
              })}
            </View>
          </>
        )}
        {d && (
          <>
            <List title="What is deleted" rows={d.deleted} />
            <List title="What is wiped from what stays" rows={d.scrubbed} />
            <List title="What is kept" rows={d.kept} />
          </>
        )}
        {said}
      </Frame>
    );

  if (step.at === 'confirm') {
    const ways = waysToConfirm(step.sec);
    return (
      <Frame title="Confirm it’s you" onBack={back}>
        <Text style={s.line}>{confirmLine(step.sec)}</Text>
        {ways.length > 0 && (
          <View style={s.block}>
            {ways.map((w) => (
              <Wide key={w.via} label={w.label} disabled={busy} onPress={() => send(w.via, w.to, w.shown)} />
            ))}
          </View>
        )}
        {said}
      </Frame>
    );
  }

  return <Code step={step} busy={busy} problem={said} onBack={back} onCode={(code) => check(step.via, code)} onResend={() => send(step.via, step.to, step.shown)} />;
}

// A step's page: the title beside Back, what scrolls, and the button it ends with, kept above the keyboard.
function Frame({ title, onBack, foot, children }: { title: string; onBack: () => void; foot?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: layout.block }} keyboardShouldPersistTaps="handled">
        <Header title={title} onBack={onBack} />
        {children}
      </ScrollView>
      {foot && <View style={[s.foot, { paddingBottom: insets.bottom + space.small }]}>{foot}</View>}
    </KeyboardAvoidingView>
  );
}

// A list of plain lines under its heading (no card: cards go only round a graph).
function List({ title, rows }: { title: string; rows: string[] }) {
  return (
    <>
      <Section title={title} />
      <View style={s.list}>
        {rows.map((x) => (
          <Text key={x} style={s.item}>
            {x}
          </Text>
        ))}
      </View>
    </>
  );
}

// The code, as Sign in takes it: a full code goes at once, a refused one clears for the next try.
function Code({ step, busy, problem, onBack, onCode, onResend }: { step: Extract<Step, { at: 'code' }>; busy: boolean; problem: ReactNode; onBack: () => void; onCode: (code: string) => Promise<boolean | null>; onResend: () => void }) {
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = secondsLeft(step.until, now);
  const submit = (c: string) => void onCode(c).then((ok) => ok === false && setCode(''));
  const type = (t: string) => {
    const digits = t.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6) submit(digits);
  };
  return (
    <Frame title="Enter the code" onBack={onBack} foot={<Wide label={busy ? 'Checking…' : 'Confirm and delete'} disabled={code.length !== 6 || busy} onPress={() => submit(code)} />}>
      <View style={s.block}>
        <Field label="6-digit code" code value={code} onChangeText={type} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={6} autoFocus />
      </View>
      {/* An email line stays plain: digits in an address aren't numbers. */}
      <Text style={ui.note}>{step.shown.startsWith('Emailed') ? step.shown : <Figures>{step.shown}</Figures>}.</Text>
      {problem}
      <View style={ui.out}>
        <Pill label={left > 0 ? `Resend in ${clock(left)}` : 'Resend the code'} onPress={left > 0 || busy ? undefined : onResend} />
      </View>
    </Frame>
  );
}

const s = StyleSheet.create({
  line: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  block: { marginTop: layout.block, marginHorizontal: layout.side, gap: space.small },
  list: { marginHorizontal: layout.side, gap: space.small },
  item: { fontFamily: font.text, fontSize: 15, lineHeight: 20, color: color.text },
  small: { marginTop: 2, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  problem: { marginTop: space.small, marginHorizontal: layout.side, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.text },
  foot: { paddingTop: space.small, paddingHorizontal: layout.side },
});
