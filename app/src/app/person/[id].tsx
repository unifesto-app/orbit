// A person on an event: a speaker, a guest, a judge, anyone. One sheet for all of them, over whatever opened it, as
// the location sheet is (registered in src/app/_layout.tsx). Their 1:1 photo (a circle, as your own; the monogram
// until photos exist), name and line, a short bio and links, then every event they're at with their role there.
// Redrawn 19 Nov 2026 like the host page (owner approved Take 3 of the detail pages mockup,
// https://claude.ai/artifact/5dDmrmZ6soDjoe8kro1xAq): the photo, name, line, bio and links on the left; no role tags on
// top, since each row under Appears at names the role there, as a row of Home's ("Judge · CircuitFeed"), words only since
// 24 Dec 2026.
// Read from GET /public/people/:id (orbit-pm X14).
import { router, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Columns } from '../../columns';
import { clipPill, lovesLine } from '../../detail';
import { DARK_TINT, Glass } from '../../glass';
import { type Event, eventsApi, type Host, toEvent, toHost } from '../../events';
import { markOf } from '../../hosts';
import { useKept } from '../../kept';
import { openLink } from '../../openLink';
import { Block, CloseButton, EventRow, Failed, Figures, FILL, GlassFill, Monogram, NotFound, OfflineNote, SECTION, Waiting } from '../../rows';
import { api, real, useShown } from '../../session';
import { around, color, font, rim, space } from '../../theme';

const PHOTO = 80; // the host page's logo size

type Shown = { event: Event; host: Host; role: string; past: boolean };
type Face = { id: string; name: string; headline: string; bio: string | null; links: { label: string; url: string }[]; loves?: number | null; clip?: string | null };

export default function PersonSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return real(id) ? <LivePerson id={id} /> : <NotFound what="person" />;
}

function LivePerson({ id }: { id: string }) {
  const page = useKept(`person|${id}`, () => eventsApi(api).person(id));
  const shown = useShown(); // without the 21+ ones for someone under 21
  if (page.status === 404) return <NotFound what="person" />;
  if (!page.data) return page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
  const at = Date.now();
  const shows = page.data.appearances.filter((a) => shown([a.event]).length).map((a): Shown => {
    const event = toEvent(a.event);
    return { event, host: toHost(a.event.host), role: a.role, past: Date.parse(a.event.endsAt) <= at };
  });
  return <PersonView p={page.data} mark={markOf(page.data)} shows={shows} now={at} offline={page.offline} />;
}

function PersonView({ p, mark, shows, now, offline }: { p: Face; mark: ReturnType<typeof markOf>; shows: Shown[]; now: number; offline: Date | null }) {
  const loves = lovesLine(p.loves);
  const clip = clipPill(p.clip); // Hear them first (APP24), before their links
  const insets = useSafeAreaInsets();
  return (
    // A sheet on iOS, so a small gap at its top; full screen on Android, so clear of the status bar (as the location
    // sheet).
    <View style={[styles.screen, { paddingTop: Platform.OS === 'ios' ? space.big : insets.top + space.small }]}>
      <GlassFill />
      <View style={styles.head}>
        <CloseButton />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + space.big }}>
        <View style={styles.top}>
          {offline && <View style={styles.offline}><OfflineNote at={offline} /></View>}
          <Glass style={styles.photoRim} tint={DARK_TINT}>
            <Monogram mark={mark} size={PHOTO} round />
          </Glass>
          <Text style={styles.name} accessibilityRole="header">
            {p.name}
          </Text>
          <Text style={styles.headline}>{p.headline}</Text>
          {loves && <Text style={styles.headline}><Figures text={loves} /></Text>}
          {p.bio && <Text style={styles.bio}>{p.bio}</Text>}
          {/* Frosted pills with white labels, never accent text. */}
          {(clip || p.links.length > 0) && (
            <View style={styles.row}>
              {[...(clip ? [clip] : []), ...p.links].map((l, i) => (
                <Pressable key={i + l.url} onPress={() => openLink(l.url)} accessibilityRole="link" hitSlop={6}>
                  <Glass style={styles.link} tint={DARK_TINT}>
                    <Text style={styles.linkText}>{l.label}</Text>
                  </Glass>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {shows.length > 0 && (
          <View style={styles.shows}>
            <Block title="Appears at">
              <Columns width={0} across={1} row={20} ruled>
                {shows.map((a) => (
                  <EventRow
                    key={a.event.id}
                    event={a.event}
                    host={a.host}
                    found
                    bare
                    kicker={`${a.role} · ${a.host.name}`}
                    past={a.past}
                    now={now}
                    // Back to that event if it's under this sheet; otherwise the event takes the sheet's place, so the page
                    // never opens inside the sheet. Event pages match by slug (dangerouslySingular in src/app/_layout.tsx).
                    onPress={() => router.dismissTo(`/event/${a.event.slug}`)}
                  />
                ))}
              </Columns>
            </Block>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: FILL, // on the glass (GlassFill), owner: "Glass for all"
  head: { marginHorizontal: 20, marginBottom: space.small, flexDirection: 'row', justifyContent: 'flex-end' },
  shows: { marginTop: SECTION, marginHorizontal: 20 },
  // Left, like the host page's head. Under the X, not beside it: the scroll would clip a photo pulled up into its row.
  top: { marginHorizontal: 20, alignItems: 'flex-start' },
  offline: { marginBottom: 12 },
  // A circle in a thin frosted rim (owner, 17 Nov 2026: "instead of squared profile use rounded one", then people's
  // photos too; it was a rounded square from 15 Nov's "use squares for 1:1 instead of circles"). Host logos stay square.
  photoRim: { padding: rim, borderCurve: 'continuous', borderRadius: around(PHOTO / 2, rim) },
  name: { marginTop: 12, fontFamily: font.headline, fontSize: 26, lineHeight: 32, color: color.text },
  headline: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  row: { marginTop: 16, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  bio: { marginTop: 16, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  link: { minHeight: 32, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 16, justifyContent: 'center' },
  linkText: { fontFamily: font.title, fontSize: 13, color: color.text },
});
