// A broadcast (Broadcast3; Galaxy's /notifications/broadcasts/[id], GET /galaxy/notifications/broadcasts/:id): its
// status and type, the text, who it goes to and how it went. Confirm and send (POST …/:id/confirm) shows only when the
// API says canConfirm, and asks once more in a sheet with Galaxy's "Goes to N people by …"; Cancel (POST …/:id/cancel
// {reason}) while it's waiting, scheduled or part sent. Read on open, on a pull and after either write.
import { type ApiError, type Broadcast, BROADCAST_TYPE_WORDS, REPEAT } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { broadcastActs, broadcastLines, broadcastPath, OTHER_CONFIRMS, preview, statusTag } from '../../../../../broadcasts';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../../lines';
import { openPage, Page } from '../../../../../page';
import { isId } from '../../../../../requests';
import { api, useSession } from '../../../../../session';
import { ReasonSheet, Sheet, SheetLine } from '../../../../../sheet';
import { Empty, Failed, Loading } from '../../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/notify/broadcasts'));

export default function BroadcastScreen() {
  return (
    <Page web="/notifications/broadcasts/[id]" title="Broadcast">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const { id, repeat } = useLocalSearchParams<{ id: string; repeat?: string }>(); // repeat: New broadcast's Save was one (API33)
  const ok = isId(id);
  const [pulled, setPulled] = useState(false);
  const [open, setOpen] = useState<'confirm' | 'cancel' | null>(null);
  const load = useLoad<Broadcast>(ok ? `broadcast|${id}` : null, () =>
    api.authed<Broadcast>('GET', broadcastPath(id)).then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const b = load.data;
  const pull = () => {
    setPulled(true);
    load.reload();
  };

  if (!ok || !b)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Broadcast" onBack={back} />
        {!ok ? <Empty text="That broadcast isn’t here." /> : load.error ? <Failed text="Couldn’t load the broadcast." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const acts = broadcastActs(b);
  const bar = acts.cancel || acts.confirm;
  const tag = statusTag(b);
  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + (bar ? BAR_SPACE : space.big) }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title={b.title} onBack={back} />
        <Tags>
          <Tag text={tag.text} tone={tag.tone} />
          <Tag text={BROADCAST_TYPE_WORDS[b.type]} />
        </Tags>
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        {repeat === '1' && b.status === 'waiting' && <Text style={ui.note}>{REPEAT}</Text>}
        <Text style={s.body}>{b.text}</Text>
        <Group title="Sends to">
          {broadcastLines(b, staff).map((l) => (
            <Line key={l.label} label={l.label} value={l.value} figure={l.figure} onPress={l.open ? () => openPage(l.open!) : undefined} />
          ))}
        </Group>
        {acts.otherConfirms && <Text style={[ui.note, s.note]}>{OTHER_CONFIRMS}</Text>}
      </ScrollView>
      {bar && (
        <ActionBar>
          {acts.cancel && <Button label="Cancel" bad dark onPress={() => setOpen('cancel')} />}
          {acts.confirm && <Button label="Confirm and send" onPress={() => setOpen('confirm')} />}
        </ActionBar>
      )}
      {/* Kept while open even when the reload takes the act away, so a refusal's message (and the typed reason) stays. */}
      {(acts.confirm || open === 'confirm') && <ConfirmSheet key={b.id} b={b} open={open === 'confirm'} onClose={() => setOpen(null)} onDone={load.reload} />}
      {(acts.cancel || open === 'cancel') && (
        <ReasonSheet
          key={`cancel|${b.id}`}
          open={open === 'cancel'}
          onClose={() => setOpen(null)}
          title="Cancel broadcast"
          placeholder="Reason · everyone with Platform sees this in the audit log"
          confirm="Cancel broadcast"
          bad
          onConfirm={async (reason): Promise<ApiError | null> => {
            const r = await api.authed('POST', broadcastPath(b.id, 'cancel'), { reason });
            load.reload(); // refused (already sent, say) or done: show it as it is now
            return r.ok ? null : r.error;
          }}
        />
      )}
    </View>
  );
}

// Confirm and send: it goes (or waits for its time) the moment it's pressed, so the sheet says who it reaches first.
function ConfirmSheet({ b, open, onClose, onDone }: { b: Broadcast; open: boolean; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const go = async () => {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed('POST', broadcastPath(b.id, 'confirm'));
    flying.current = false;
    setBusy(false);
    onDone();
    if (!r.ok) return setError(r.error);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title="Confirm and send"
      locked={busy}
    >
      <SheetLine>{preview(b)}</SheetLine>
      {error && (
        <Text style={s.error} accessibilityRole="alert">
          {error.message}
        </Text>
      )}
      <View style={s.foot}>
        <Button label="Confirm and send" onPress={() => void go()} busy={busy} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  body: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 16, lineHeight: 24, color: color.text },
  note: { marginTop: 16 },
  error: { marginTop: 16, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
});
