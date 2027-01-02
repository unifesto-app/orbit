// Account › Interests (owner, 19 Nov 2026: "add interest cards for events", all four): the kinds of event you like, as
// tiles, each with how many are on in the next 7 days, number first (APP40; board A8Interests, approved 24 Dec 2026). A
// tap picks or unpicks at once; Home's near-you list then puts those kinds first (src/home/layout.ts), or the API counts
// them in For you this week, whose own settings are under the tiles while it's on (APP20). Kept by the API
// (src/session.ts); the kinds offered are staff's (Galaxy App content, orbit-pm X13). The numbers are near you, as Home's
// list is (GET /public/kinds); offline, or on an API before them, the tiles have none, never a 0.
import { categories, type CategorySlug } from '@orbit/contract';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Pill, Row, Rows, SignInNote, Toggle } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { columnWidth, tilesAcross } from '../../account/rules';
import { columnOf } from '../../columns';
import { useOffered } from '../../content';
import { eventsApi, whereOf } from '../../events';
import { useLoad } from '../../load';
import { showNote } from '../../note';
import { picksApi } from '../../picks';
import { useSettledPlace } from '../../place';
import { Failed, Section, Waiting } from '../../rows';
import { api, reloadInterests, resetPicks, setInterest, setPersonalise, showHostAgain, useInterestsStatus, useSession, useSignIn } from '../../session';
import { color, figures, font, space } from '../../theme';

export default function Interests() {
  const s = useSession();
  const { width } = useWindowDimensions();
  const offered = useOffered();
  const status = useInterestsStatus();
  const where = whereOf(useSettledPlace());
  const week = useLoad(s ? `kinds|${JSON.stringify(where)}` : null, () => eventsApi(api).kinds(where));
  if (!s)
    return (
      <AccountPage at="/account/interests" title="Interests">
        <SignInNote>Sign in to pick what you like.</SignInNote>
      </AccountPage>
    );
  const picked = s.interests ?? [];
  // A kind staff have since hidden still shows while it's picked, so it can be unpicked.
  const shown = [...offered, ...picked.filter((slug) => !offered.includes(slug))].flatMap((slug) => categories.filter((c) => c.slug === slug));
  const tile = columnOf(columnWidth(width), tilesAcross(width), space.small);
  const counts = week.data?.counts;
  return (
    <AccountPage at="/account/interests" title="Interests">
      {status === 'ready' ? (
        <>
          {/* While the numbers are on their way the title and their room are there, so nothing moves when they land. */}
          {counts || week.loading ? <Section title="On this week" /> : <View style={styles.top} />}
          <View style={styles.tiles}>
            {shown.map((c) => (
              <Tile key={c.slug} label={c.label} n={counts && (counts[c.slug] ?? 0)} on={picked.includes(c.slug)} width={tile} onPress={() => pick(c.slug, picked)} />
            ))}
          </View>
          <ForYou />
        </>
      ) : status === 'failed' ? (
        <Failed message="Can’t load your interests. Check your connection and try again." retry={() => void reloadInterests()} />
      ) : (
        <Waiting />
      )}
    </AccountPage>
  );
}

// For you this week's settings: the switch, starting over, and the hosts hidden from it. Not there at all until the API
// answers, or where it's off or older (a 404).
function ForYou() {
  const who = useSignIn();
  const { data } = useLoad(who ? `picks|${who}` : null, () => picksApi(api).settings());
  const [flipped, setFlipped] = useState<boolean>(); // since the answer
  const [shown, setShown] = useState<readonly string[]>([]); // the hosts shown again since
  const flips = useRef(0);
  if (!data) return null;
  const off = flipped ?? !data.personalise;
  const flip = (v: boolean) => {
    const at = ++flips.current;
    setFlipped(v);
    void setPersonalise(!v).then((ok) => {
      if (ok || at !== flips.current) return; // a later flip says what's wanted now
      setFlipped(!v);
      showNote({ text: 'That didn’t save', action: { label: 'Try again', run: () => flip(v) } });
    });
  };
  const startOver = () =>
    Alert.alert('Reset your picks?', 'What you did until now stops counting. Hosts you follow stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => void resetPicks().then((ok) => showNote({ text: ok ? 'Your picks are reset' : 'Couldn’t reset them. Try again.' })) },
    ]);
  const showAgain = (id: string) => {
    setShown((all) => [...all, id]);
    void showHostAgain(id).then((ok) => !ok && setShown((all) => all.filter((x) => x !== id))); // it says so itself
  };
  const hosts = data.hosts.filter((h) => !shown.includes(h.id));
  return (
    <>
      <Rows title="For you this week">
        <Row label="Don’t personalise" right={<Toggle label="Don’t personalise" value={off} onChange={flip} />} />
        <Row label="Reset my picks" onPress={startOver} />
      </Rows>
      {hosts.length > 0 && (
        <Rows title="Hidden hosts">
          {hosts.map((h) => (
            <Row key={h.id} label={h.name} verified={h.verified} right={<Pill label="Show again" size="small" accessibilityLabel={`Show ${h.name} again`} onPress={() => showAgain(h.id)} />} />
          ))}
        </Rows>
      )}
    </>
  );
}

const pick = (slug: CategorySlug, picked: readonly CategorySlug[]) => setInterest(slug, !picked.includes(slug));

function Tile({ label, n, on, width, onPress }: { label: string; n?: number; on: boolean; width: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={n === undefined ? label : `${label}, ${n} on this week`}
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [styles.tile, { width }, on && styles.on, pressed && styles.pressed]}>
      {on && <View style={styles.dot} />}
      {n !== undefined && <Text style={[styles.n, n === 0 && styles.none]}>{n}</Text>}
      <Text style={styles.name} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { height: space.big },
  tiles: { marginHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  tile: { minHeight: 104, padding: 16, borderCurve: 'continuous', borderRadius: 22, borderWidth: 1, borderColor: color.border, justifyContent: 'flex-end' },
  on: { padding: 15, borderWidth: 2, borderColor: color.accent }, // the thicker edge takes from the padding, so nothing moves
  pressed: { opacity: 0.7 },
  dot: { position: 'absolute', top: 16, right: 16, width: 10, height: 10, borderRadius: 5, backgroundColor: color.accent },
  n: { ...figures, fontSize: 38, lineHeight: 42, color: color.text },
  none: { color: color.secondary },
  name: { fontFamily: font.title, fontSize: 16, lineHeight: 21, color: color.text },
});
