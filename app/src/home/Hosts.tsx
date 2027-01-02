// A host to follow on Home (APP54 S19), one at a time, with what's next from them and a way to see another. It leads the
// page till they follow three, counting, and waits at its foot after that.
import type { HostCard } from '@orbit/contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { type Event, toHost } from '../events';
import { Button } from '../look/Button';
import { Turn } from '../look/Pass';
import { Photo } from '../look/Photo';
import { gap } from '../look/sizes';
import { T } from '../look/T';
import { needsAccount, setFollowing } from '../session';
import { useLargeText } from '../useLayout';
import { toCome } from './passes';
import { Section } from './Section';
import { ENOUGH, nextLine } from './sections';

/** `hosts` are those there are to follow. `first`: they're only starting, and `following` is how many they do. */
export function MeetHost({ hosts, follows, first, near, now }: { hosts: readonly { host: HostCard; next: Event }[]; follows: readonly string[]; first: boolean; near: boolean; now: number }) {
  // The one that's shown stays when it's followed, though it's no longer one to follow: it says Following.
  const [held, setHeld] = useState<{ host: HostCard; next: Event } | null>(null);
  const large = useLargeText();
  // Till it's followed it has to be one of those there are, and what's next from it still to come.
  const stays = held && toCome(held.next, now) && (follows.includes(held.host.id) || hosts.some((h) => h.host.id === held.host.id));
  const one = stays ? held : hosts[0];
  if (!one) return null;
  const { host: card, next } = one;
  const host = toHost(card);
  const following = follows.includes(card.id);
  const others = hosts.filter((h) => h.host.id !== card.id);
  const another = () => {
    const i = hosts.findIndex((h) => h.host.id === card.id);
    setHeld(hosts[i + 1] ?? others[0] ?? null);
  };
  const open = () => router.push(`/host/${card.slug}`);
  return (
    <Section
      title={first ? 'Hosts to follow' : near ? 'A host near you' : 'A host to follow'}
      under={
        first && (
          <View style={styles.why}>
            <T quiet textBreakStrategy="balanced" style={styles.shrink}>
              Follow three and Home fills with their nights.
            </T>
            {follows.length > 0 && (
              <T strong line={1.12}>
                {Math.min(follows.length, ENOUGH)} of {ENOUGH}
              </T>
            )}
          </View>
        )
      }>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${host.name}, ${host.kind}, ${host.area}`} style={({ pressed }) => [styles.host, large && styles.column, pressed && styles.pressed]}>
        <Photo picture={{ source: card.logo ? { uri: card.logo } : null, shape: 'square', initials: host.initials }} shape="square" on="indigo" mark={48} style={styles.logo} />
        <View style={!large && styles.grow}>
          <T size="big" line={1.1}>
            {host.name}
          </T>
          <T quiet style={styles.kind}>{[host.kind, host.area].filter(Boolean).join(', ')}</T>
        </View>
      </Pressable>
      <T style={styles.next}>{nextLine(next.title, Date.parse(next.startsAt), now)}</T>
      <View style={styles.acts}>
        <Turn on={following ? 'Following' : 'Follow'}>
          <Button
            label={following ? 'Following' : 'Follow'}
            says={following ? `Following ${host.name}` : `Follow ${host.name}`}
            main={!following}
            onPress={() => {
              setHeld(one);
              needsAccount(() => setFollowing(card.id, !following), { verb: 'follow', name: card.name, photo: card.logo ?? undefined });
            }}
          />
        </Turn>
        {others.length > 0 && <Button label="Show another" says="Show another host" onPress={another} />}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  why: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: gap.part, marginTop: gap.small },
  shrink: { flexShrink: 1 },
  host: { flexDirection: 'row', alignItems: 'center', gap: gap.part },
  column: { flexDirection: 'column', alignItems: 'flex-start' },
  grow: { flex: 1 },
  logo: { width: 120 },
  kind: { marginTop: gap.hair },
  next: { marginTop: gap.part },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.small, marginTop: gap.block },
  pressed: { opacity: 0.7 },
});
