// Changing the host's owner, from its row under Team on the Host tab (EVENT27; board OwnerHand, Take 31): the owner picks an
// Admin and waits; whoever it's offered to accepts or says no; with the owner gone an Admin asks Orbit, and the owner or any
// other Admin stops it. A step that takes the host is sent at once, and when the API wants a code first (`needsFresh`, or
// `held` for a number on a new phone) one goes to the account's own phone or email, then POST /me/fresh, then the step again,
// as Delete account does (app/account.tsx). Stopping one never asks. The sheet stays open over a write and shows where it
// stands then. The words and rules are owner.ts and the contract's.
import { askNote, codeWay, HAND_NOTE, type HostOwnership, type HostStatus, OFFER_NOTE, OWNER_WHY_PICK, OWNER_WHYS, ownerCant, ownerView, type OwnerWhy, type Security } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { Figures, Pill } from '@orbit/mobile/parts';
import { asSent, clock, secondsLeft } from '@orbit/mobile/signinSteps';
import { FailedLine } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { requestCode } from '../proof';
import { api } from '../session';
import { ARM_FOR, tapCancel } from './cancel';
import { EditSheet, Group, OpenRow } from './editSheets';
import { CODE_DOES, codeSent, type OwnerEnd, ownerEnd, type OwnerRow, ownerRows, ownerTitle, type OwnerWrite } from './owner';
import { strayTap } from './verify';

type Code = { for: OwnerWrite; via: 'phone' | 'email'; to: string; until: number };

/** `name`: the owner's. `admins`: how many the host has, the reader and the owner too. `write` sends a step and answers as the API did; the page
 * keeps what it answered. `sign` opens the host agreement. */
export function OwnerSheet({ host, status, o, owner, name, admins, write, sign, onClose }: { host: string; status: HostStatus; o: HostOwnership; owner: boolean; name: string | null; admins: number; write: (w: OwnerWrite) => Promise<Result<HostOwnership>>; sign: () => void; onClose: () => void }) {
  const [to, setTo] = useState<string | null>(null);
  const [why, setWhy] = useState<OwnerWhy>('unreachable');
  const [code, setCode] = useState<Code | null>(null);
  const [digits, setDigits] = useState('');
  const [end, setEnd] = useState<OwnerEnd | null>(null);
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const emailed = useRef(false); // a code to the email was given: held again, it can't lift the hold
  const landedAt = useRef<number | null>(null); // the last write that landed: the rest of its taps do nothing
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);

  const view = ownerView(o, owner);
  const now = Date.now();
  const cant = view === 'hand' || view === 'ask' ? ownerCant(o, { owner, status, others: admins - 1 }, now) : null;
  const picked = o.admins.find((a) => a.id === to) ?? o.admins[0];
  const over = end && ownerEnd(end, host);

  // Each answers '' to keep the sheet open on where it stands now, or the refusal in words.
  const sendCode = async (w: OwnerWrite, via: 'phone' | 'email', dest: string, again = false) => {
    const r = asSent(await requestCode(dest), again);
    if (!r.ok) return r.error.message;
    setDigits('');
    setCode({ for: w, via, to: dest, until: Date.now() + r.data.retryIn * 1000 });
    AccessibilityInfo.announceForAccessibility(codeSent(via, dest));
    return '';
  };
  const send = async (w: OwnerWrite): Promise<string> => {
    const r = await write(w);
    if (r.ok) {
      landedAt.current = Date.now();
      setCode(null);
      const ended: OwnerEnd | null = w.does === 'accept' ? { did: 'accepted', was: o, now: r.data, owner: true } : w.does === 'stop' && o.canStop ? { did: 'stopped', was: o, now: r.data, owner } : null;
      setEnd(ended);
      AccessibilityInfo.announceForAccessibility(ended ? ownerEnd(ended, host).title : w.does === 'stop' ? 'Withdrawn' : ownerTitle(ownerView(r.data, owner), r.data, host));
      return '';
    }
    const { error, message } = r.error;
    if (error !== 'needsFresh' && error !== 'held') {
      setCode(null); // the code did its work; it's the step that can't go
      return message;
    }
    const sec = await api.authed<Security>('GET', '/me/security');
    if (!sec.ok) return sec.error.message;
    const way = codeWay(error, sec.data, emailed.current, Date.now());
    if (!way || 'why' in way) {
      setCode(null);
      return way?.why ?? message;
    }
    return (await sendCode(w, way.via, way.to)) || (error === 'held' ? message : '');
  };
  const confirm = async (c: Code) => {
    const r = await api.authed('POST', '/me/fresh', { via: c.via, code: digits });
    if (!r.ok) {
      setDigits('');
      return r.error.message;
    }
    if (c.via === 'email') emailed.current = true;
    return send(c.for);
  };
  const withdraw = async () => {
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (t.fire) return send({ does: 'stop' });
    if (t.armedAt !== armedAt) AccessibilityInfo.announceForAccessibility('Tap again to withdraw');
    return '';
  };
  const refuse = async () => {
    const no = await send({ does: 'stop' });
    return no || null; // said no: the sheet closes
  };

  const step = ((): { title: string; done: string | null; doing?: string; run: () => Promise<string | null> | string | null; can?: boolean } => {
    if (over)
      return {
        title: over.title,
        done: over.done,
        run: () => {
          if (end?.did === 'accepted') sign();
          return null;
        },
      };
    if (code) return { title: 'Confirm it’s you', done: CODE_DOES[code.for.does], doing: 'Checking…', run: () => confirm(code), can: digits.length === 6 };
    const title = ownerTitle(view, o, host);
    if (cant) return { title, done: null, run: () => null };
    if (view === 'hand') return { title, done: 'Continue', doing: 'One moment…', run: () => send({ does: 'offer', to: picked!.id }) };
    if (view === 'ask') return { title, done: 'Continue', doing: 'One moment…', run: () => send({ does: 'ask', why }) };
    if (view === 'offer') return { title, done: 'Accept', doing: 'One moment…', run: () => send({ does: 'accept' }) };
    if (view === 'stop') return { title, done: owner ? 'Stay the owner' : 'Stop it', doing: 'Stopping…', run: () => send({ does: 'stop' }) };
    return { title, done: armedAt === null ? 'Withdraw' : 'Tap again to withdraw', doing: 'Withdrawing…', run: withdraw };
  })();
  const whyAsk = `Why isn’t ${name ?? 'the owner'} doing this?`;
  const plain = !over && !code; // where it stands, or the form
  const run = () => (strayTap(landedAt.current, Date.now()) ? '' : step.run());

  return (
    <EditSheet
      title={step.title}
      onClose={onClose}
      done={step.done}
      doing={step.doing}
      canDone={step.can ?? true}
      onDone={run}
      other={plain && view === 'offer' ? { label: 'No thanks', doing: 'One moment…', run: refuse } : undefined}
    >
      {over ? (
        <Rows rows={over.rows} />
      ) : code ? (
        <CodeField code={code} digits={digits} onDigits={setDigits} onResend={() => sendCode(code.for, code.via, code.to, true)} />
      ) : cant ? (
        <Text style={s.text}>
          <Figures>{cant}</Figures>
        </Text>
      ) : view === 'hand' ? (
        <>
          <Picks label="New owner" options={o.admins.map((a) => ({ key: a.id, label: a.name ?? 'No name yet' }))} value={picked!.id} onPick={setTo} />
          <Note>{HAND_NOTE}</Note>
        </>
      ) : view === 'ask' ? (
        <>
          <Text style={s.label}>{whyAsk}</Text>
          <Picks label={whyAsk} options={OWNER_WHYS.map((k) => ({ key: k, label: OWNER_WHY_PICK[k] }))} value={why} onPick={setWhy} style={s.under} />
          <Note>{askNote(name, admins - 2)}</Note>
        </>
      ) : (
        <>
          <Rows rows={ownerRows(view, o, owner)} />
          {view === 'offered' && <Note>You’re the owner until they accept.</Note>}
          {view === 'offer' && <Note>{OFFER_NOTE}</Note>}
        </>
      )}
    </EditSheet>
  );
}

const Rows = ({ rows }: { rows: readonly OwnerRow[] }) => (
  <Group>
    {rows.map((r) => (
      <OpenRow key={r.label} label={r.label} value={r.value} />
    ))}
  </Group>
);
const Note = ({ children }: { children: string }) => (
  <Text style={s.note}>
    <Figures>{children}</Figures>
  </Text>
);

/** One of a few, as rows with a ring at the right. */
function Picks<K extends string>({ label, options, value, onPick, style }: { label: string; options: { key: K; label: string }[]; value: K; onPick: (k: K) => void; style?: object }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={style}>
      <Group>
        {options.map((x) => (
          <Pressable key={x.key} onPress={() => onPick(x.key)} accessibilityRole="radio" accessibilityLabel={x.label} accessibilityState={{ checked: x.key === value }} style={({ pressed }) => [s.pick, pressed && s.pressed]}>
            <Text style={s.name} numberOfLines={1}>
              {x.label}
            </Text>
            <View style={[s.ring, x.key === value && s.ringOn]} />
          </Pressable>
        ))}
      </Group>
    </View>
  );
}

// The code, where it went and another once the wait is over (the board draws no resend).
function CodeField({ code, digits, onDigits, onResend }: { code: Code; digits: string; onDigits: (d: string) => void; onResend: () => Promise<string> }) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = secondsLeft(code.until, now);
  const again = async () => {
    setBusy(true);
    setSaid(await onResend());
    setBusy(false);
  };
  return (
    <>
      <Text style={s.label}>
        <Figures>{codeSent(code.via, code.to)}</Figures>
      </Text>
      <TextInput
        accessibilityLabel="6-digit code"
        value={digits}
        onChangeText={(t) => onDigits(t.replace(/\D/g, '').slice(0, 6))}
        selectionColor={color.accent}
        style={s.code}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
        autoFocus
      />
      <View style={s.again}>
        <Pill label={left > 0 ? `Resend in ${clock(left)}` : 'Resend the code'} onPress={left > 0 || busy ? undefined : () => void again()} />
      </View>
      {!!said && <FailedLine>{said}</FailedLine>}
    </>
  );
}

const s = StyleSheet.create({
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, marginBottom: 12 },
  label: { fontFamily: font.label, fontSize: 16, lineHeight: 22, color: color.text },
  under: { marginTop: 12 },
  note: { marginTop: 12, marginHorizontal: 16, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  pick: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { flex: 1, minWidth: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: stoneAt(0.4) },
  ringOn: { borderWidth: 7, borderColor: color.accent },
  pressed: { opacity: 0.7 },
  code: { ...figures, marginTop: 12, height: 52, paddingHorizontal: 20, borderRadius: 26, borderWidth: 1, borderColor: stoneAt(0.22), backgroundColor: stoneAt(0.06), fontSize: 20, letterSpacing: 6, textAlign: 'center', color: color.text },
  again: { marginTop: 12, flexDirection: 'row' },
});
