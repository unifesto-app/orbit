// What an event's editors (app/(in)/(staff)/events/[id]/) share: the page with its Save pill (EventDetails3,
// EventPeople3), the lineup they open on, and a sheet's scrolling body. The rules are eventEdit.ts's.
import type { ApiError, StaffLineup } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router } from 'expo-router';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { lineupPath, shared, update } from './eventEdit';
import { api } from './session';
import { Empty, Failed, Loading } from './states';

export const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Back after a save, only while the editor is still on screen: left by a swipe or Android's Back mid-save, a late
 * answer must not pop the event screen too (as paper/[id].tsx). */
export function useBackAfter() {
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  return () => {
    if (live.current) back();
  };
}

/** The lineup the editor opens on: the event screen's, as it showed it, else (opened on its own) read once now. */
export function useLineup(id: string, ok: boolean) {
  const [had] = useState(() => (ok ? shared(id)?.lineup : undefined));
  const load = useLoad<StaffLineup>(ok && !had ? `lineup|${id}` : null, () => api.authed<StaffLineup>('GET', lineupPath(id)));
  return { data: had ?? load.data, error: load.error, retry: load.reload };
}

/** Reload after a refusal: the lineup as it is now, put back for the event screen too. */
export async function reread(id: string) {
  const r = await api.authed<StaffLineup>('GET', lineupPath(id));
  if (r.ok) update(id, { lineup: r.data });
  return r;
}

/** An editor's page: Back, its title and the Save pill (off until there's a change, `onSave` undefined), then its
 * fields, riding above the keyboard. `scroll` off while a row is held (DragList). */
export function Editor({
  title,
  onSave,
  saving,
  scroll = true,
  scrollRef,
  children,
}: {
  title: string;
  onSave?: () => void;
  saving: boolean;
  scroll?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={ui.page} behavior="padding">
      <ScrollView
        ref={scrollRef}
        scrollEnabled={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + 40 }}
      >
        <Header
          title={title}
          onBack={back}
          backDisabled={saving}
          right={<Pill label="Save" muted={!onSave || saving} onPress={onSave && !saving ? onSave : undefined} />}
        />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Before there's anything to edit: a bad id, the read on its way, or failed. */
export function NotYet({ title, ok, error, retry }: { title: string; ok: boolean; error: ApiError | null; retry: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
      <Header title={title} onBack={back} />
      {!ok ? <Empty text="That event isn’t here." /> : error ? <Failed text="Couldn’t load the event." error={error} onRetry={retry} /> : <Loading />}
    </View>
  );
}

/** A sheet's fields, scrolling inside when they're taller than most of the screen, 20 under its title, 8 apart. */
export function SheetBody({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  return (
    <ScrollView style={{ maxHeight: height * 0.55 }} keyboardShouldPersistTaps="handled" contentContainerStyle={s.fields}>
      {children}
    </ScrollView>
  );
}

/** A sheet's refusal, as the API worded it. */
export function SheetError({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <Text style={s.error} accessibilityRole="alert">
      {error.message}
    </Text>
  );
}

/** A sheet's buttons at its foot, side by side. */
export function SheetFoot({ children }: { children: ReactNode }) {
  return <View style={s.foot}>{children}</View>;
}

/** EventDetails3's note under the boxes. */
export function Note({ children }: { children: string }) {
  return <Text style={s.note}>{children}</Text>;
}

const s = StyleSheet.create({
  fields: { marginTop: 20, gap: 8 },
  error: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: space.big, flexDirection: 'row', gap: 8 },
  note: { marginTop: 16, marginHorizontal: 20, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
