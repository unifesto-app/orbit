// An event's acts (no board: EventPeople3's pattern, plan Q6; Galaxy's Acts on its event page, events/lineup.tsx): other
// hosts in order, hold a row to move it, tap it for its sheet (Remove), Add an act by its host id. Saved with the pill:
// PUT /galaxy/events/:id/acts { shown, hostIds }, `shown` the list as this editor opened it, so a change made since is
// refused, what's here stays and Reload offers the list as it is now. "Hidden": the host isn't public and live, so the
// page drops it.
import { type ApiError, type EventAct, MAX_EVENT_ACTS, type StaffLineup } from '@orbit/contract';
import { layout } from '@orbit/mobile/parts';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { type ScrollViewInstance, View } from 'react-native';

import { DragList } from '../../../../../drag';
import { TextLine } from '../../../../../edit';
import { actRow, actsWrite, update, reloads } from '../../../../../eventEdit';
import { Editor, useBackAfter, NotYet, reread, SheetBody, SheetFoot, useLineup } from '../../../../../eventEditors';
import { Button, Buttons, Face, Group, Line, ListRow } from '../../../../../lines';
import { Page } from '../../../../../page';
import { isId } from '../../../../../requests';
import { api } from '../../../../../session';
import { Sheet, SheetLine } from '../../../../../sheet';
import { Empty, Refused } from '../../../../../states';

// An act typed in, not saved yet: only its id until the save answers.
type Row = EventAct | { hostId: string; name?: undefined };

export default function ActsScreen() {
  return (
    <Page web="/events/[id]" title="Acts">
      <Acts />
    </Page>
  );
}

function Acts() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const l = useLineup(id, ok);
  const [base, setBase] = useState<string[] | null>(null); // `shown`
  const [list, setList] = useState<Row[] | null>(null);
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState<string | null>(null); // a host id, or 'add'
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const back = useBackAfter();
  const scroll = useRef<ScrollViewInstance>(null);
  const start = (acts: EventAct[]) => {
    setBase(acts.map((a) => a.hostId));
    setList(acts);
  };
  if (base === null && l.data) start(l.data.acts);
  if (!base || !list) return <NotYet title="Acts" ok={ok} error={l.error} retry={l.retry} />;

  const ids = list.map((a) => a.hostId);
  const changed = ids.join() !== base.join();
  const save = async () => {
    if (flying.current) return;
    flying.current = true;
    setSaving(true);
    setError(null);
    const w = actsWrite(id, base, ids);
    const r = await api.authed<StaffLineup>('PUT', w.path, w.body);
    flying.current = false;
    setSaving(false);
    if (!r.ok) {
      setError(r.error);
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    update(id, { lineup: r.data });
    back();
  };
  const reload = async () => {
    const r = await reread(id);
    if (!r.ok) return setError({ ...r.error, error: error?.error ?? r.error.error }); // Reload stays offered
    start(r.data.acts);
    setError(null);
  };
  const act = list.find((a) => a.hostId === open);
  const add = typed.trim().toLowerCase();
  const closeAdd = () => {
    setTyped('');
    setOpen(null);
  };

  return (
    <View style={{ flex: 1 }}>
      <Editor title="Acts" onSave={changed ? () => void save() : undefined} saving={saving} scroll={!held} scrollRef={scroll}>
        {error && <Refused error={error} onReload={reloads(error.error) ? () => void reload() : undefined} />}
        {list.length === 0 ? (
          <Empty text="No acts on this event yet." />
        ) : (
          <View style={{ marginTop: 24, marginHorizontal: layout.side }} pointerEvents={saving ? 'none' : 'auto'}>
            <DragList
              items={list}
              keyOf={(a) => a.hostId}
              row={(a) => {
                if (a.name === undefined) return <ListRow title={a.hostId} sub="New" chevron />;
                const r = actRow(a);
                return <ListRow lead={<Face initials={r.face} shape="host" />} title={r.title} sub={r.sub} chevron />;
              }}
              onChange={setList}
              onOpen={(a) => setOpen(a.hostId)}
              onHold={setHeld}
            />
          </View>
        )}
        {list.length < MAX_EVENT_ACTS && (
          <Buttons>
            <Button label="Add an act" dark onPress={() => setOpen('add')} disabled={saving} />
          </Buttons>
        )}
      </Editor>
      {act && (
        <Sheet open onClose={() => setOpen(null)} title={act.name ?? act.hostId}>
          {act.name !== undefined && (
            <Group style={{ marginHorizontal: 0, marginTop: 20 }}>
              <Line label="Link" value={act.slug} />
              <Line label="On the page" value={act.shown ? 'Shown' : 'Hidden'} />
              <Line label="Added by" value={act.addedBy ? (act.addedBy.name ?? 'No name') : 'Gone'} />
            </Group>
          )}
          <SheetFoot>
            <Button
              label="Remove"
              bad
              dark
              onPress={() => {
                setList(list.filter((a) => a.hostId !== act.hostId));
                setOpen(null);
              }}
            />
          </SheetFoot>
        </Sheet>
      )}
      <Sheet open={open === 'add'} onClose={closeAdd} title="Add an act">
        <SheetLine>The act’s host id (public and live, not this event’s host)</SheetLine>
        <SheetBody>
          <TextLine label="Host id" value={typed} onChangeText={setTyped} maxLength={36} autoCapitalize="none" autoCorrect={false} />
        </SheetBody>
        <SheetFoot>
          <Button
            label="Add"
            disabled={!isId(add) || ids.includes(add)}
            onPress={() => {
              setList([...list, { hostId: add }]);
              closeAdd();
            }}
          />
        </SheetFoot>
      </Sheet>
    </View>
  );
}
