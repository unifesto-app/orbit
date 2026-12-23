// An event (Event3; Galaxy's /events/[id]): seats sold and their worth, the event's lines, its tickets, the parts of its
// page (each opens its editor, events/[id]/, with the lineup's counts), Unpublish and Cancel in the bar and Promote or
// Unpromote as the header pill (SupportThread3's pattern, so the bar never holds three), each as Galaxy shows it (events.ts eventActs).
// GET /galaxy/events/:id and GET /galaxy/events/:id/lineup (neither audited) on opening and on a pull; GET
// /galaxy/app-content too, for holders of App content only, to know whether it's promoted. A write patches the page
// from the API's answer. The event and the lineup are shared (eventEdit.ts) with the editors, which open on them and
// put back what they saved.
import { type ApiError, type ContentAdmin, type StaffEvent, type StaffLineup, type TeamEvent } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Stat, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { lineupPath, lineupValues, share, shared, subscribe, unshare } from '../../../../eventEdit';
import { actSheet, afterAct, type EventAct, eventActs, eventFile, eventWrite, PROMOTE_PATH, promoteBody, promotedOf, readsPromoted, rereadAfter } from '../../../../events';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { isId } from '../../../../requests';
import { allowed } from '../../../../routes';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const ACTS: readonly EventAct[] = ['unpublish', 'cancel'];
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
  const holder = readsPromoted(staff);
  const sh = useSyncExternalStore(subscribe, () => (ok ? shared(id) : undefined)); // the page after a write, from its answer
  const live = useRef(true); // a read answering after the screen closed shares nothing
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      unshare(id);
    };
  }, [id]);
  const [promotedNow, setPromotedNow] = useState<boolean | null>(null); // after a Promote or Unpromote
  const [pulled, setPulled] = useState(false);
  const [asking, setAsking] = useState<EventAct | null>(null);
  const [promo, setPromo] = useState<{ busy: boolean; error: ApiError | null }>({ busy: false, error: null });
  const flying = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  // Bumped by each write the API made: a read that started before it answers the page as it was, so it doesn't undo
  // the write's patch (a pull answered after a Cancel would bring back Published).
  const writes = useRef(0);
  const load = useLoad<StaffEvent>(ok ? `event|${id}` : null, () => {
    const started = writes.current;
    return api.authed<StaffEvent>('GET', `/galaxy/events/${id}`).then((r) => {
      setPulled(false);
      if (r.ok && started === writes.current && live.current) share(id, { event: r.data });
      return r;
    });
  });
  // People, Acts and Inside the fest: their counts here, and the lists their editors open on.
  const lineup = useLoad<StaffLineup>(ok ? `lineup|${id}` : null, () =>
    api.authed<StaffLineup>('GET', lineupPath(id)).then((r) => {
      if (r.ok && live.current) share(id, { lineup: r.data });
      return r;
    }),
  );
  // Promote's own read: a failure only hides Promote, as on the web.
  const content = useLoad<ContentAdmin>(ok && holder ? `app-content|${id}` : null, () => {
    const started = writes.current;
    return api.authed<ContentAdmin>('GET', '/galaxy/app-content').then((r) => {
      if (r.ok && started === writes.current) setPromotedNow(null);
      return r;
    });
  });
  const s = sh?.event ?? load.data;

  const pull = () => {
    setPulled(true);
    setPromo({ busy: false, error: null });
    load.reload();
    lineup.reload();
    content.reload();
  };

  if (!ok || !s)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Event" onBack={back} />
        {!ok ? <Empty text="That event isn’t here." /> : load.error ? <Failed text="Couldn’t load the event." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const promoted = holder ? (promotedNow ?? promotedOf(staff, content.data, s.event.slug)) : null; // losing App content hides it at once
  const f = eventFile(s, promoted);
  const d = f.details;
  const acts = eventActs(s, promoted, Date.now());
  const shown: EventAct[] = [...(acts.unpublish ? (['unpublish'] as const) : []), ...(acts.cancel ? (['cancel'] as const) : [])];
  const edit = (part: 'details' | 'people' | 'acts' | 'fest') => () => router.push({ pathname: `/events/[id]/${part}`, params: { id: s.event.id } } as Href);
  const counts = lineupValues(sh?.lineup);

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
    writes.current++;
    flying.current = false;
    setPromo({ busy: false, error: null });
    setPromotedNow(on);
  };
  // Promote or Unpromote in the header's pill, as SupportThread3 draws Close; Event3's bar keeps two buttons.
  const head = (
    <Header
      title={s.event.title}
      onBack={back}
      right={
        acts.promote ? (
          <Pill label={acts.promote === 'promote' ? 'Promote' : 'Unpromote'} muted={promo.busy} onPress={promo.busy ? undefined : () => void promote()} />
        ) : undefined
      }
    />
  );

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
          <Line label="Details" value={f.onPage || undefined} onPress={edit('details')} />
          <Line label="People" value={counts.people} onPress={edit('people')} />
          <Line label="Acts" value={counts.acts} onPress={edit('acts')} />
          {f.fest && <Line label="Inside the fest" value={counts.fest} onPress={edit('fest')} />}
        </Group>
      </ScrollView>
      {shown.length > 0 && (
        <ActionBar>
          {shown.map((a) => (
            <Button key={a} label={a === 'cancel' ? 'Cancel' : 'Unpublish'} bad={a === 'cancel'} dark onPress={() => setAsking(a)} />
          ))}
        </ActionBar>
      )}
      {/* Both sheets always there, only the buttons gated: a sheet closes rather than unmounts, and a pull keeps a typed reason. */}
      {ACTS.map((a) => {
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
              const r = await api.authed<TeamEvent>(q.method, q.path, q.body, q.ms);
              if (!r.ok) {
                if (rereadAfter(r.status)) load.reload();
                return r.error;
              }
              writes.current++;
              share(s.event.id, { event: afterAct(s, a, r.data) });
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
