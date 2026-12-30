// A ticket (Ticket3; Galaxy's task dialog on /tickets), or a new one with no key. GET /galaxy/pm/tasks/:key on opening
// and on a pull (the board too, for the pickers, when the list hasn't read it). Save is PUT /galaxy/pm/tasks with
// Galaxy's body and `ifUpdatedAt`, when the ticket was read: a save over a change made since is refused, what was typed
// stays, and Reload reads it again with the typed fields kept over the fresh ones. A note is POST /galaxy/pm/notes
// {key, message}, added to the thread from its answer. A create sends CREATE_ONLY, so a key taken since is refused, never
// overwritten. After a save the page closes, unless a note is typed and not yet added. Rules are tickets.ts's.
import type { ApiError, PmActivity, PmBoard, PmPriority, PmStatus, PmTask, PmTaskRow } from '@orbit/contract';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Stack, TextArea, TextLine } from '../../../../edit';
import { Button, Face, Group, Line, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { DateLine, PickerSheet, PickLine, Sheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';
import { ReplyBar } from '../../../../thread';
import {
  assigneeOptions,
  board,
  bothLine,
  cantSave,
  type Draft,
  draftOf,
  edited,
  isStale,
  KEY_MAX,
  nextKey,
  NOTE_MAX,
  NOTES_MAX,
  noteRow,
  PRIORITY_OPTIONS,
  rebase,
  rowOf,
  saveBody,
  STATUS_OPTIONS,
  takenOnCreate,
  threadOf,
  TITLE_MAX,
  trackOptions,
  withTask,
} from '../../../../tickets';

const back = () => (router.canGoBack() ? router.back() : router.replace('/tickets'));
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

export default function Ticket() {
  return (
    <Page web="/tickets" title="Ticket">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const { key: param } = useLocalSearchParams<{ key?: string }>();
  const key = typeof param === 'string' && param ? param : null; // null: a new ticket
  const ok = key === null || KEY.test(key);
  const b = useSyncExternalStore(board.listen, board.get);
  const [task, setTask] = useState<PmTask | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<ApiError | null>(null); // the last read's
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulled, setPulled] = useState(false);
  const [picking, setPicking] = useState<'track' | 'labels' | null>(null);
  const [both, setBoth] = useState<(keyof Draft)[]>([]); // typed here and changed there since
  const drafted = useRef<Draft | null>(null);
  drafted.current = draft;
  const noteText = useRef(''); // a note typed and not yet added
  const base = useRef<PmTask | null>(null);
  const turn = useRef(0);
  const flying = useRef(false);
  const gone = useRef(false); // left by a swipe or Android Back while a save was on its way
  useEffect(() => {
    gone.current = false; // again after a StrictMode re-run or Fast Refresh
    return () => {
      gone.current = true;
    };
  }, []);
  const leave = () => {
    if (!flying.current) back(); // never mid-save, so the save's own close can't pop a second screen
  };

  // The task, and the board when nobody has read it yet. A fresh task keeps whatever was typed over it.
  const read = useCallback(async () => {
    const at = ++turn.current;
    const [t, all] = await Promise.all([
      key ? api.authed<PmTask>('GET', `/galaxy/pm/tasks/${encodeURIComponent(key)}`) : null,
      board.get() ? null : api.authed<PmBoard>('GET', '/galaxy/pm/board'),
    ]);
    if (at !== turn.current) return;
    if (all?.ok) board.read(all.data);
    const failed = (t && !t.ok && t.error) || (all && !all.ok && all.error) || null;
    setError(failed);
    if (t?.ok) {
      const was = base.current;
      const d = drafted.current;
      base.current = t.data;
      setTask(t.data);
      const held = board.get();
      if (held) board.set(withTask(held, rowOf(t.data))); // the list shows it as read
      if (d && was) {
        const r = rebase(was, d, t.data);
        setDraft(r.draft);
        setBoth((p) => [...new Set([...p, ...r.both])].filter((k) => r.draft[k] !== draftOf(t.data)[k])); // a second read keeps the warning
      } else setDraft(draftOf(t.data));
    }
  }, [key]);
  useEffect(() => {
    if (ok) void read();
  }, [ok, read]);
  // A new ticket starts on the first open track once the board is here.
  useEffect(() => {
    if (!key && b && !draft) setDraft(draftOf(null, trackOptions(b)[0]?.key ?? '', b.tasks));
  }, [key, b, draft]);

  const pull = () => {
    setPulled(true);
    setSaveError(null);
    void read().finally(() => setPulled(false));
  };
  const reload = () => {
    setSaveError(null);
    void read();
  };

  const title = key ?? 'New task';
  if (!ok || !b || !draft || (key && !task))
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title={title} onBack={leave} />
        {!ok ? <Empty text="That ticket isn’t here." /> : error ? <Failed text="Couldn’t load the ticket." error={error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch });
  const blocked = cantSave(task, draft, b.tasks); // '' keeps Save off; words say why (a key already taken)
  const ready = blocked === null && edited(task, draft) && !busy;
  const save = async () => {
    if (flying.current || blocked !== null) return;
    flying.current = true; // one save per tap
    setBusy(true);
    setSaveError(null);
    const body = saveBody(task, draft);
    const r = await api.authed<PmTaskRow>('PUT', '/galaxy/pm/tasks', body);
    flying.current = false;
    setBusy(false);
    if (!r.ok) {
      // What was typed stays. A key taken since: Galaxy's words, and the board read again so the next free key moves on.
      const taken = takenOnCreate(task, r.error, draft.key);
      setSaveError(taken ? { ...r.error, message: taken } : r.error);
      if (taken) void retake();
      return;
    }
    const now = board.get();
    if (now) board.set(withTask(now, r.data));
    setBoth([]);
    if (gone.current) return; // already left: back() would pop the list too
    if (!task || !noteText.current.trim()) return back();
    // A note still waits in the bar: stay, with the ticket as saved.
    const saved: PmTask = { ...(base.current ?? task), ...r.data, notes: body.notes?.trim() ? body.notes : null };
    base.current = saved;
    setTask(saved);
    setDraft(draftOf(saved));
  };
  const retake = async () => {
    const r = await api.authed<PmBoard>('GET', '/galaxy/pm/board');
    if (!r.ok) return;
    const old = board.get()?.tasks ?? [];
    board.read(r.data);
    setDraft((d) => d && (d.key === nextKey(d.track, old) ? { ...d, key: nextKey(d.track, r.data.tasks) } : d));
  };
  const note = async (message: string): Promise<ApiError | null> => {
    if (!task) return null;
    const r = await api.authed<PmActivity>('POST', '/galaxy/pm/notes', { key: task.key, message });
    if (!r.ok) return r.error;
    const add = (t: PmTask) => ({ ...t, activity: [r.data, ...t.activity] });
    if (base.current) base.current = add(base.current);
    setTask((t) => t && add(t));
    return null;
  };
  // A new ticket's key follows its track until it's typed over.
  const pickTrack = (track: string) => set({ track, ...(!task && draft.key === nextKey(draft.track, b.tasks) ? { key: nextKey(track, b.tasks) } : {}) });

  const now = Date.now();
  const stale = isStale(task, saveError);
  const clash = bothLine(both);
  const page = (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: task ? layout.block : insets.bottom + layout.block }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={task ? <RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} /> : undefined}
    >
      <Header title={title} onBack={leave} backDisabled={busy} right={<Pill label={task ? 'Save' : 'Create task'} muted={!ready} onPress={ready ? () => void save() : undefined} />} />
      {error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
      {(saveError || blocked) && (
        <View style={s.said}>
          <Text style={s.error} accessibilityRole="alert">
            {saveError?.message ?? blocked}
          </Text>
          {stale && (
            <View style={s.reload}>
              <Pill label="Reload" onPress={reload} />
            </View>
          )}
        </View>
      )}
      {!!clash && <Text style={[s.error, s.clash]}>{clash}</Text>}
      {/* Locked while a save is on its way, so what's shown is what was sent. */}
      <View pointerEvents={busy ? 'none' : 'auto'}>
        <View style={s.top}>
          <Stack>
            {!task && <TextLine label="Key" value={draft.key} onChangeText={(k) => {
                  set({ key: k });
                  setSaveError(null);
                }} editable={!busy} maxLength={KEY_MAX} autoCapitalize="characters" autoCorrect={false} />}
            <TextArea value={draft.title} onChangeText={(t) => set({ title: t.replace(/[\r\n]+$/, '').replace(/[\r\n]+/g, ' ') })} placeholder="Title" maxLength={TITLE_MAX} minHeight={52} editable={!busy} />
          </Stack>
        </View>
        <Group style={s.lines}>
          <PickLine label="Status" options={STATUS_OPTIONS} value={draft.status} onPick={(v) => set({ status: v as PmStatus })} />
          <PickLine label="Priority" options={PRIORITY_OPTIONS} value={draft.priority} onPick={(v) => set({ priority: v as PmPriority })} />
          <PickLine label="Assignee" options={assigneeOptions(b.staff, task?.assignee ?? null)} value={draft.assigneeId} onPick={(v) => set({ assigneeId: v })} />
          <DateLine label="Due" value={draft.dueDate} onChange={(v) => set({ dueDate: v })} day clearable empty="None" />
          <Line label="Track" value={draft.track || 'Choose'} onPress={() => setPicking('track')} />
          <Line label="Labels" value={draft.labels || 'None'} onPress={() => setPicking('labels')} />
        </Group>
        <Section title="Notes" />
        <Stack>
          <TextArea value={draft.notes} onChangeText={(n) => set({ notes: n })} placeholder="Notes" maxLength={NOTES_MAX} minHeight={96} maxHeight={280} editable={!busy} />
        </Stack>
      </View>
      {task && task.activity.length > 0 && (
        <>
          <Section title="Thread" />
          <View style={s.thread}>
            {threadOf(task.activity).map((a) => {
              const r = noteRow(a, me?.name ?? null, now, task.key);
              return <ListRow key={r.id} lead={<Face initials={r.face} />} title={r.title} sub={r.sub} wrap />;
            })}
          </View>
        </>
      )}
    </ScrollView>
  );

  return (
    <>
      <KeyboardAvoidingView style={ui.page} behavior="padding">
        {page}
        {task && <ReplyBar key={task.key} onSend={note} onText={(t) => (noteText.current = t)} placeholder="Add a note" send="Add" max={NOTE_MAX} />}
      </KeyboardAvoidingView>
      <PickerSheet open={picking === 'track'} onClose={() => setPicking(null)} title="Track" options={trackOptions(b, task?.track)} value={draft.track} onPick={pickTrack} />
      <Sheet open={picking === 'labels'} onClose={() => setPicking(null)} title="Labels">
        <View style={s.fields}>
          <TextLine label="Labels" value={draft.labels} onChangeText={(l) => set({ labels: l })} placeholder="Commas between" autoCapitalize="none" autoCorrect={false} />
        </View>
        <View style={s.foot}>
          <Button label="Done" onPress={() => setPicking(null)} />
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  said: { marginTop: 16, marginHorizontal: layout.side, gap: 12, alignItems: 'flex-start' },
  error: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  reload: { flexDirection: 'row' },
  clash: { marginTop: 16, marginHorizontal: layout.side },
  top: { marginTop: layout.block },
  lines: { marginTop: 16 },
  thread: { marginHorizontal: layout.side, gap: 20 },
  fields: { marginTop: 20, gap: 8 },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
});
