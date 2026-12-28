// Your profile, its own screen (owner, 16 Nov 2026: "the profile should be a seperate screen"; User doc, decision 6:
// kept). Only you see it. Take 1, "Account's card, grown" (owner, 19 Nov 2026: "Build Take 1"; mock
// https://claude.ai/artifact/6ydYrdp36Qy2qcL6sXtnHV): its top is Account's glass panel, taller with the photo
// grown and Edit profile where Account has View profile, fading in over Account (src/app/_layout.tsx). Under it a
// card with Going, Been and Following, each opening its screen; the hosts you follow; and your interests. The back circle
// returns to Account, as on every Account screen.
// The account is the API's (/me, src/session.ts); the hosts you follow are the Following screen's (useFollows). Going
// counts your upcoming tickets (GET /me/tickets) and slots, and Been the events you were let in at that are over, from the same
// read; interests are the API's (GET /me/interests, src/session.ts).
import { categories } from '@orbit/contract';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Note, PAD, Panel, Pill, Row, Rows, SignInNote, styles as kit } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { ProfileHead, useFollows } from '../../account/profile';
import { markOf } from '../../hosts';
import { Monogram, Section, Tag } from '../../rows';
import { useSignedIn, useSlots, useTickets, useTicketsOnFocus, useViewer } from '../../session';
import { slotLive } from '../../slots';
import { beenTo } from '../../tickets';
import { color, figures, font, space, stoneAt } from '../../theme';

const LOGO = 32; // a host's logo in its row
const LOGO_GAP = 12; // from the logo to the name, as from an Account row's icon to its label

export default function Profile() {
  const signedIn = useSignedIn();
  const viewer = useViewer();
  const tickets = useTickets();
  useTicketsOnFocus();
  const [now] = useState(Date.now);
  const slots = (useSlots().data ?? []).filter((s) => slotLive(s, now));
  const { real, data, count } = useFollows();
  const following = [
    ...(data ?? []).map((h) => ({ id: h.id, to: `/host/${h.slug}` as Href, mark: markOf(h), name: h.name, verified: h.verified })),
  ];
  // Signed out while here (on another device, or the session ended): nothing of the account stays on screen.
  if (!signedIn)
    return (
      <AccountPage at="/account/profile" title="Profile">
        <SignInNote>Sign in to see your profile.</SignInNote>
      </AccountPage>
    );
  const counts: { n: number; label: string; to: Href }[] = [
    { n: (viewer.tickets?.length ?? 0) + slots.length, label: 'Going', to: '/account/tickets' },
    // Left out until the API has answered: the tickets kept on the phone have no past ones, so it would say 0.
    ...(tickets.fresh ? [{ n: beenTo(tickets.data, now), label: 'Been', to: '/account/history' as Href }] : []),
    { n: count, label: 'Following', to: '/account/following' },
  ];
  const picked = viewer.interests ?? [];
  const liked = categories.filter((c) => picked.includes(c.slug)); // in Explore's order
  return (
    <AccountPage at="/account/profile">
      <Panel grown>
        {/* Edit profile moved here from Account's head (owner, 15 Nov 2026: "move edit to profile screen"). */}
        <ProfileHead grown pill="Edit profile" onPress={() => router.push('/account/edit')} />
      </Panel>

      <View style={[styles.counts, kit.spaced]}>
          {counts.map((c, i) => (
            <Pressable
              key={c.label}
              onPress={() => router.push(c.to)}
              accessibilityRole="button"
              accessibilityLabel={`${c.n} ${c.label}`}
              style={({ pressed }) => [styles.count, i > 0 && styles.split, pressed && kit.pressed]}>
              <Text style={styles.countN}>{c.n}</Text>
              <Text style={styles.countLabel}>{c.label}</Text>
            </Pressable>
          ))}
      </View>

      {following.length > 0 ? (
        <Rows title="Hosts you follow" indent={LOGO + LOGO_GAP}>
          {following.map((h) => (
            <Row
              key={h.id}
              lead={
                <View style={styles.logo}>
                  <Monogram mark={h.mark} size={LOGO} />
                </View>
              }
              label={h.name}
              verified={h.verified}
              chevron
              onPress={() => router.push(h.to)}
            />
          ))}
        </Rows>
      ) : (
        real.error && <Section title="Hosts you follow" />
      )}
      {real.error && (
        <View style={[styles.failed, following.length > 0 && styles.afterCard]}>
          <Note>{real.error.message}</Note>
          <View style={styles.retry}>
            <Pill label="Try again" size="small" onPress={real.reload} />
          </View>
        </View>
      )}

      {/* The kinds of event you picked (Account › Interests, or Home's one ask), as tags; Change opens the picker. */}
      <Section title="Interests" />
        <View style={styles.interests}>
          {liked.length > 0 ? (
            <View style={styles.tags}>
              {liked.map((c) => (
                <Tag key={c.slug} text={c.label} />
              ))}
            </View>
          ) : (
            <Text style={kit.note}>None picked yet</Text>
          )}
          <View style={styles.ask}>
            <Pill label={liked.length > 0 ? 'Change' : 'Pick'} size="small" onPress={() => router.push('/account/interests')} />
          </View>
        </View>
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  // A text card (22, with 16 inside), up to three across, split by hairlines like the rows'.
  counts: { marginHorizontal: 20, paddingVertical: PAD, flexDirection: 'row', borderCurve: 'continuous', borderRadius: 22, borderWidth: 1, borderColor: color.border },
  count: { flex: 1, alignItems: 'center' },
  split: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: stoneAt(0.12) },
  countN: { ...figures, fontSize: 20, lineHeight: 24, color: color.text },
  countLabel: { marginTop: 2, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  logo: { marginRight: LOGO_GAP - space.small }, // the row's own gap makes up the rest
  failed: { gap: space.small },
  afterCard: { marginTop: space.small }, // under the rows; under the heading alone, the heading's 16 is enough
  retry: { marginHorizontal: 20, flexDirection: 'row' },
  interests: { marginHorizontal: 20 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  ask: { marginTop: 16, flexDirection: 'row' }, // 16 from the words to the button (text cards)
});
