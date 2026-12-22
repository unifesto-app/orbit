// New event in Event Partner (EVENT6a, plan NB31; board New, approved 23 Dec), a sheet over Events: name it, pick the
// category (starting on the host's own kind, src/launch/editor.ts), and Make the draft (POST /hosts/:id/events). Or copy
// one of the host's events (POST /events/:id/copy: the page, tickets and acts, no date). Either opens the editor.
import { categories, type HostEvents, type TeamEvent } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { markOf } from '@orbit/mobile/mark';
import { Figures, Wide } from '@orbit/mobile/parts';
import { FailedLine } from '@orbit/mobile/states';
import { color, font, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chip } from '../launch/editSheets';
import { copyWhen, firstCategory } from '../launch/editor';
import { useHost } from '../launch/host';
import { api, useSession } from '../session';
import { Sheet } from '../station/ui';

const CHEVRON = require('../../assets/tabs/chevron.png');
const COPIES = 3; // the host's latest few

// Off the sheet and into the editor on the new draft; with nothing behind the sheet, the editor takes its place.
// ponytail: the sheet's X (station/ui's Sheet) falls back to Station's /today with nothing behind it; New is only
// opened over Events, so there's always something to go back to. Give Sheet a fallback if a link ever opens it cold.
const openDraft = (id: string) => {
  if (!router.canGoBack()) return router.replace({ pathname: '/edit', params: { id } });
  router.back();
  router.push({ pathname: '/edit', params: { id } });
};

export default function NewEvent() {
  const host = useHost();
  const kind = useSession()?.me.teams.find((t) => t.hostId === host?.id)?.kind;
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(() => firstCategory(kind));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const events = useLoad<HostEvents>(host ? `events|${host.id}` : null, () => api.authed<HostEvents>('GET', `/hosts/${host!.id}/events`));
  const past = events.data ? [...events.data.upcoming, ...events.data.past].slice(0, COPIES) : [];
  const now = Date.now();
  const flying = useRef(false); // a second tap before the answer makes no second draft
  const make = async (call: () => ReturnType<typeof api.authed<TeamEvent>>) => {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await call();
    setBusy(false);
    if (!r.ok) {
      flying.current = false;
      return setError(r.error.message);
    }
    openDraft(r.data.id); // stays in flight: the sheet is going
  };
  return (
    <Sheet title="New event">
      <TextInput
        accessibilityLabel="Event name"
        value={title}
        onChangeText={setTitle}
        placeholder="Name it, like Roast Battle"
        placeholderTextColor={stoneAt(0.48)}
        selectionColor={color.accent}
        style={s.input}
        autoCapitalize="words"
        maxLength={120}
        autoFocus
      />
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Category">
        {categories.map((c) => (
          <Chip key={c.slug} label={c.label} on={c.slug === category} onPress={() => setCategory(c.slug)} />
        ))}
      </View>
      {error && <FailedLine>{error}</FailedLine>}
      <Wide label={busy ? 'Making…' : 'Make the draft'} disabled={busy || !host || !title.trim()} onPress={() => void make(() => api.authed<TeamEvent>('POST', `/hosts/${host!.id}/events`, { title: title.trim(), category }))} />
      {past.length > 0 && (
        <View>
          <Text style={s.h3} accessibilityRole="header">
            Or copy one
          </Text>
          {past.map((p) => {
            const mark = markOf({ id: p.id, name: p.title });
            return (
              <Pressable
                key={p.id}
                onPress={() => void make(() => api.authed<TeamEvent>('POST', `/events/${p.id}/copy`))}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Copy ${p.title}`}
                style={({ pressed }) => [s.row, pressed && s.pressed]}
              >
                <View style={[s.mark, { backgroundColor: mark.bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Text style={[s.initials, { color: mark.fg }]}>{mark.initials}</Text>
                </View>
                <Text style={s.title} numberOfLines={1}>
                  {p.title}
                </Text>
                <Text style={s.when}>
                  <Figures>{copyWhen(p.startsAt, now)}</Figures>
                </Text>
                <Image source={CHEVRON} style={s.chevron} />
              </Pressable>
            );
          })}
          <Text style={s.note}>Copies the page and tickets. You pick the date.</Text>
        </View>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  input: { height: 52, paddingHorizontal: 20, borderRadius: 26, borderWidth: 1, borderColor: stoneAt(0.22), backgroundColor: stoneAt(0.06), fontFamily: font.text, fontSize: 16, color: color.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  h3: { marginTop: 18, marginBottom: 4, fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  mark: { width: 33, height: 44, borderRadius: 6, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 4 },
  initials: { fontFamily: font.title, fontSize: 10, letterSpacing: 0.4 },
  title: { flex: 1, minWidth: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  when: { fontFamily: font.text, fontSize: 14, color: color.secondary },
  chevron: { width: 14, height: 14, tintColor: color.secondary },
  note: { marginTop: 8, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
