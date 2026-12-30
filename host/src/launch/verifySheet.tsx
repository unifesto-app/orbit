// Verification, from its row on the Host tab (EVENT23; board VerifyAsk, Take 29): ask with a link to the host's own page,
// what to finish first, the ask that's waiting, Orbit's reason when it's declined, or since when it's verified. The sheet
// stays open over a write and shows where the ask stands then. The words and rules are verify.ts and the contract's.
import { checkLink, type HostPage, type HostVerification, linkDraft, shownLink, sinceDay, TICK_GOES } from '@orbit/contract';
import { Said } from '@orbit/mobile/orbitSays';
import { Pill } from '@orbit/mobile/parts';
import { FailedLine } from '@orbit/mobile/states';
import { color, font, stoneAt } from '@orbit/mobile/theme';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { ARM_FOR, tapCancel } from './cancel';
import { EditSheet, Group, OpenRow } from './editSheets';
import { momentLabel } from './money';
import { needRows, sheetButton, strayTap, VERIFY_TITLE } from './verify';

/** `write` sends the ask (a link) or withdraws it (null) and answers null, or the refusal in words. `open` closes the
 * sheet for the editor or the Status row. */
export function VerifySheet({ page, v, write, open, onClose }: { page: HostPage; v: HostVerification; write: (link: string | null) => Promise<string | null>; open: (go: 'editor' | 'status') => void; onClose: () => void }) {
  const [typed, setTyped] = useState<string | null>(null); // null: as filled in for them
  const [why, setWhy] = useState<string | null>(null);
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const withdrawnAt = useRef<number | null>(null); // the last withdraw that landed
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);

  const link = typed ?? linkDraft(v, page.website);
  const asking = v.state === 'none' || v.state === 'declined';
  const needs = asking && v.missing.length > 0 ? needRows(v.missing, page.status, page.owner) : null;

  // '' keeps the sheet open, now showing the ask, or the form again.
  const ask = async () => {
    if (strayTap(withdrawnAt.current, Date.now())) return '';
    const c = checkLink(link);
    setWhy(c.why ?? null);
    if (c.why !== undefined) return '';
    const no = await write(c.link);
    if (no === null) AccessibilityInfo.announceForAccessibility(VERIFY_TITLE.asked);
    return no ?? '';
  };
  const withdraw = async () => {
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) {
      if (t.armedAt !== armedAt) AccessibilityInfo.announceForAccessibility('Tap again to withdraw');
      return '';
    }
    const no = await write(null);
    if (no === null) {
      withdrawnAt.current = Date.now();
      if (v.link) setTyped(shownLink(v.link)); // the same link, ready to send again
      AccessibilityInfo.announceForAccessibility('Withdrawn');
    }
    return no ?? '';
  };
  const button = sheetButton(v.state, !!needs, armedAt !== null);
  const run = { ask, withdraw, close: () => null };

  return (
    <EditSheet title={VERIFY_TITLE[v.state]} onClose={onClose} done={button.done} doing={button.doing} canDone={button.does !== 'ask' || !!link.trim()} onDone={run[button.does]}>
      {v.state === 'declined' && !!v.reason && (
        <View style={s.said}>
          <Said>
            <Text style={s.reason}>{v.reason}</Text>
          </Said>
        </View>
      )}

      {needs ? (
        <>
          <Text style={s.text}>Finish your page first.</Text>
          <Group style={s.needs}>
            {needs.rows.map((r) => (
              <OpenRow key={r.need} label={r.label} value={r.value} onPress={r.go ? () => open(r.go!) : undefined} />
            ))}
          </Group>
          {needs.note && <Text style={[s.note, s.under]}>{needs.note}</Text>}
        </>
      ) : asking ? (
        <>
          <Text style={s.label}>Your website or public profile</Text>
          <TextInput
            accessibilityLabel="Your website or public profile"
            value={link}
            onChangeText={(t) => (setTyped(t), setWhy(null))}
            placeholder="instagram.com/yourname"
            placeholderTextColor={color.secondary}
            selectionColor={color.accent}
            style={s.box}
            keyboardType="url"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
            spellCheck={false}
          />
          {why && (
            <View style={s.why}>
              <FailedLine>{why}</FailedLine>
            </View>
          )}
          <Text style={[s.label, s.next]}>Put your Orbit link on it</Text>
          <View style={s.mine}>
            <Text style={s.link} selectable>
              heyorbit.in/h/{page.slug}
            </Text>
            {/* ponytail: the board's Copy, through the share sheet (which has Copy): no clipboard module is in the app, and
                one is a native dependency. Make it Copy when expo-clipboard comes in with another build. */}
            <Pill label="Share" spoken="Share your Orbit link" onPress={() => void Share.share({ message: `https://heyorbit.in/h/${page.slug}` }).catch(() => {})} />
          </View>
          <Text style={s.note}>That’s how Orbit knows it’s yours.</Text>
        </>
      ) : v.state === 'asked' ? (
        <>
          <Group>
            {v.at && <OpenRow label="Asked" value={momentLabel(Date.parse(v.at))} />}
            {v.link && <OpenRow label="Your link" value={shownLink(v.link)} />}
          </Group>
          <Text style={[s.note, s.under]}>Orbit messages you once it’s checked.</Text>
        </>
      ) : (
        <>
          <Group>{v.at && <OpenRow label="Since" value={sinceDay(v.at)} />}</Group>
          <Text style={[s.note, s.under]}>{TICK_GOES}</Text>
        </>
      )}
    </EditSheet>
  );
}

const s = StyleSheet.create({
  said: { marginBottom: 24 },
  reason: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  needs: { marginTop: 20 },
  label: { fontFamily: font.label, fontSize: 16, lineHeight: 22, color: color.text },
  next: { marginTop: 24 },
  box: { marginTop: 10, height: 52, paddingHorizontal: 20, borderRadius: 26, borderWidth: 1, borderColor: stoneAt(0.22), backgroundColor: stoneAt(0.06), fontFamily: font.text, fontSize: 16, color: color.text },
  why: { marginTop: 8 },
  mine: { marginTop: 6, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { flex: 1, minWidth: 0, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
  note: { marginTop: 6, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  under: { marginTop: 12, marginHorizontal: 16 },
});
