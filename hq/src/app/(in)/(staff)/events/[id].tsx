// An event (Event3; Galaxy's /events/[id]): seats sold and their worth, the event's lines, its tickets, the parts of its
// page (their editors are on the web until HQ38b), and in the bar Unpublish, Cancel and Promote or Unpromote, each as
// Galaxy shows it (events.ts eventActs). GET /galaxy/events/:id on opening and on a pull; GET /galaxy/app-content too,
// for holders of App content only, to know whether it's promoted. A write patches the page from the API's answer.
import { type ApiError, type ContentAdmin, hasPage, type StaffEvent, type TeamEvent } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Stat, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { actSheet, afterAct, type EventAct, eventActs, eventFile, eventWrite, isId, isPromoted, PROMOTE_PATH, promoteBody } from '../../../../events';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { allowed, WEB } from '../../../../routes';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function EventScreen() {
  return (
    <Page web="/events/[id]" title="Event">
      <EventPage />
    </Page>
  );
}

function EventPage() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const holder = hasPage(staff, 'app-content');
  const [patched, setPatched] = useState<StaffEvent | null>(null); // the page after a write, from its answer
  const [promotedNow, setPromotedNow] = useState<boolean | null>(null); // after a Promote or Unpromote
  const [pulled, setPulled] = useState(false);
  const [asking, setAsking] = useState<EventAct | null>(null);
  const [promo, setPromo] = useState<{ busy: boolean; error: ApiError | null }>({ busy: false, error: null });
  const flying = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const load = useLoad<StaffEvent>(ok ? `event|${id}` : null, () =>
    api.authed<StaffEvent>('GET', `/galaxy/events/${id}`).then((r) => {
      setPulled(false);
      if (r.ok) setPatched(null);
      return r;
    }),
  );
  // Promote's own read: a failure only hides Promote, as on the web.
  const content = useLoad<ContentAdmin>(ok && holder ? `app-content|${id}` : null, () =>
    api.authed<ContentAdmin>('GET', '/galaxy/app-content').then((r) => {
      if (r.ok) setPromotedNow(null);
      return r;
    }),
  );
  const s = patched?.event.id === id ? patched : load.data;

  const pull = () => {
    setPulled(true);
    setPromo({ busy: false, error: null });
    load.reload();
    content.reload();
  };

  const head = <Header title={s?.event.title ?? 'Event'} onBack={back} />;
  if (!ok || !s)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {!ok ? <Empty text="That event isn’t here." /> : load.error ? <Failed text="Couldn’t load the event." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const promoted = promotedNow ?? (holder && content.data ? isPromoted(content.data, s.event.slug) : null);
  const f = eventFile(s, promoted);
  const d = f.details;
  const acts = eventActs(s, promoted, Date.now());
  const shown: EventAct[] = [...(acts.unpublish ? (['unpublish'] as const) : []), ...(acts.cancel ? (['cancel'] as const) : [])];
  // Their editors are on the web's event page until HQ38b builds them here.
  const onWeb = () => void Linking.openURL(`${WEB}/events/${encodeURIComponent(s.event.id)}`).catch(() => {});

  // Promote, as Galaxy's: the list read again now, then saved whole with that read's `at`. One at a time.
  const promote = async () => {
    if (flying.current || acts.promote === null) return;
    flying.current = true;
    setPromo({ busy: true, error: null });
    const on = acts.promote === 'promote';
    const fail = (error: ApiError) => {
      flying.current = false;
      setPromo({ busy: false, error });
      scroll.current?.scrollTo({ y: 0 });
    };
    const r = await api.authed<ContentAdmin>('GET', '/galaxy/app-content');
    if (!r.ok) return fail(r.error);
    const body = promoteBody(r.data, s.event.slug, on);
    if ('error' in body) return fail({ error: 'full', message: body.error });
    const w = await api.authed<{ at: string }>('PUT', PROMOTE_PATH, body);
    if (!w.ok) return fail(w.error);
    flying.current = false;
    setPromo({ busy: false, error: null });
    setPromotedNow(on);
  };

  return (
    <View style={ui.page}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        {head}
        <Tags>
          {f.tags.map((t) => (
            <Tag key={t.text} text={t.text} tone={t.tone} />
          ))}
        </Tags>
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        {promo.error && (
          <View style={st.said}>
            <Text style={st.error} accessibilityRole="alert">
              {promo.error.message}
            </Text>
            {promo.error.error === 'changed' && (
              <View style={st.reload}>
                <Pill label="Reload" onPress={pull} />
              </View>
            )}
          </View>
        )}
        <View style={st.big}>
          <Stat value={f.big.value} label={f.big.label} />
        </View>
        <Group title="Event">
          <Line label="Host" value={d.host} onPress={allowed(staff, '/hosts/[id]') ? () => openPage(`/hosts/${s.host.id}`) : undefined} />
          {!!d.category && <Line label="Category" value={d.category} />}
          {!!d.starts && <Line label="Starts" value={d.starts} />}
          {!!d.ends && <Line label="Ends" value={d.ends} />}
          {!!d.place && <Line label="Place" value={d.place} />}
          <Line label="Shown" value={d.shown} />
          {!!d.published && <Line label="Published" value={d.published} />}
          {!!d.cancelled && <Line label="Cancelled" sub={d.cancelled.reason ?? undefined} value={d.cancelled.day} />}
        </Group>
        {f.tickets.length > 0 && (
          <Group title="Tickets">
            {f.tickets.map((t) => (
              <Line key={t.key} label={t.name} value={t.value} />
            ))}
          </Group>
        )}
        <Group title="On the page">
          <Line label="Details" value={f.onPage || undefined} onPress={onWeb} />
          <Line label="People" onPress={onWeb} />
          <Line label="Acts" onPress={onWeb} />
          {f.fest && <Line label="Inside the fest" onPress={onWeb} />}
        </Group>
      </ScrollView>
      {(shown.length > 0 || acts.promote) && (
        <ActionBar>
          {shown.map((a) => (
            <Button key={a} label={a === 'cancel' ? 'Cancel' : 'Unpublish'} bad={a === 'cancel'} dark onPress={() => setAsking(a)} />
          ))}
          {acts.promote && <Button label={acts.promote === 'promote' ? 'Promote' : 'Unpromote'} dark busy={promo.busy} onPress={() => void promote()} />}
        </ActionBar>
      )}
      {shown.map((a) => {
        const w = actSheet(s, a);
        return (
          <ReasonSheet
            key={`${s.event.id}|${a}`}
            open={asking === a}
            onClose={() => setAsking(null)}
            title={w.title}
            line={w.line}
            placeholder={w.placeholder}
            confirm={w.confirm}
            bad={w.bad}
            onConfirm={async (reason) => {
              const q = eventWrite(s.event.id, a, reason);
              const r = await api.authed<TeamEvent>(q.method, q.path, q.body);
              if (!r.ok) return r.error;
              setPatched(afterAct(s, a, r.data));
              return null;
            }}
          />
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  big: { marginTop: layout.block, marginHorizontal: layout.side },
  said: { marginTop: 16, marginHorizontal: layout.side, gap: 12, alignItems: 'flex-start' },
  error: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  reload: { flexDirection: 'row' },
});
