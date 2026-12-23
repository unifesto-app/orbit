// What's inside a fest (no board: EventPeople3's pattern, plan Q6; Galaxy's Inside the fest, events/lineup.tsx): hold a
// row to move it and Save the order (PUT /galaxy/events/:id/fest-items/order { ids }, which the API refuses unless it's
// every item once: what's here stays and Reload offers the list as it is now). Tap a row for its sheet: its fields,
// saved now (PATCH /galaxy/fest-items/:id), or Remove (DELETE). "Add to the fest" adds one at the end (POST
// /galaxy/events/:id/fest-items). The bodies are Galaxy's (eventEdit.ts itemBody).
import { type ApiError, FEST_ITEM_KINDS, type FestItemKind, MAX_FEST_ITEMS, type StaffFestItem, type StaffLineup } from '@orbit/contract';
import { layout } from '@orbit/mobile/parts';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { type ScrollViewInstance, View } from 'react-native';

import { DragList } from '../../../../../drag';
import { Chips, TextArea, TextLine } from '../../../../../edit';
import { addItemPath, itemBody, type ItemDraft, itemDraft, itemPath, itemRow, orderWrite, shared, update, reloads } from '../../../../../eventEdit';
import { Editor, useBackAfter, NotYet, reread, SheetBody, SheetError, SheetFoot, useLineup } from '../../../../../eventEditors';
import { Button, Buttons, Face, ListRow } from '../../../../../lines';
import { Page } from '../../../../../page';
import { isId } from '../../../../../requests';
import { api } from '../../../../../session';
import { Sheet } from '../../../../../sheet';
import { Empty, Refused } from '../../../../../states';

const KINDS = FEST_ITEM_KINDS.map((k) => ({ key: k, label: k }));

export default function FestScreen() {
  return (
    <Page web="/events/[id]" title="Inside the fest">
      <Fest />
    </Page>
  );
}

function Fest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const l = useLineup(id, ok);
  const [base, setBase] = useState<StaffFestItem[] | null>(null); // the order the API has
  const [list, setList] = useState<StaffFestItem[] | null>(null); // the order here
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState<string | null>(null); // an item's id, or 'add'
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const back = useBackAfter();
  const scroll = useRef<ScrollViewInstance>(null);
  // The items as the API has them now, for the event screen's count.
  useEffect(() => {
    const cur = shared(id)?.lineup;
    if (cur && base && cur.festItems !== base) update(id, { lineup: { ...cur, festItems: base } });
  }, [id, base]);
  const start = (items: StaffFestItem[]) => {
    setBase(items);
    setList(items);
  };
  if (base === null && l.data) start(l.data.festItems);
  if (!base || !list) return <NotYet title="Inside the fest" ok={ok} error={l.error} retry={l.retry} />;

  const ids = list.map((i) => i.id);
  const changed = ids.join() !== base.map((i) => i.id).join();
  // An item added, changed or removed now: in both lists (and, by the effect above, the event screen's count).
  const apply = (f: (xs: StaffFestItem[]) => StaffFestItem[]) => {
    setBase((xs) => xs && f(xs));
    setList((xs) => xs && f(xs));
  };
  const save = async () => {
    if (flying.current) return;
    flying.current = true;
    setSaving(true);
    setError(null);
    const w = orderWrite(id, ids);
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
    if (!r.ok) return setError(r.error);
    start(r.data.festItems);
    setError(null);
  };
  const item = list.find((i) => i.id === open);

  return (
    <View style={{ flex: 1 }}>
      <Editor title="Inside the fest" onSave={changed ? () => void save() : undefined} saving={saving} scroll={!held} scrollRef={scroll}>
        {error && <Refused error={error} onReload={reloads(error.error) ? () => void reload() : undefined} />}
        {list.length === 0 ? (
          <Empty text="Nothing inside this fest yet." />
        ) : (
          <View style={{ marginTop: 24, marginHorizontal: layout.side }} pointerEvents={saving ? 'none' : 'auto'}>
            <DragList
              items={list}
              keyOf={(i) => i.id}
              row={(i) => {
                const r = itemRow(i);
                return <ListRow lead={<Face initials={r.face} shape="thing" />} title={r.title} sub={r.sub} chevron />;
              }}
              onChange={setList}
              onOpen={(i) => setOpen(i.id)}
              onHold={setHeld}
            />
          </View>
        )}
        {list.length < MAX_FEST_ITEMS && (
          <Buttons>
            <Button label="Add to the fest" dark onPress={() => setOpen('add')} disabled={saving} />
          </Buttons>
        )}
      </Editor>
      {item && (
        <ItemSheet
          key={item.id}
          item={item}
          eventId={id}
          onClose={() => setOpen(null)}
          onSaved={(it) => apply((xs) => xs.map((x) => (x.id === it.id ? it : x)))}
          onRemoved={() => apply((xs) => xs.filter((x) => x.id !== item.id))}
        />
      )}
      {open === 'add' && <ItemSheet key="add" eventId={id} onClose={() => setOpen(null)} onSaved={(it) => apply((xs) => [...xs, it])} />}
    </View>
  );
}

/** A fest item's fields, as Galaxy's ItemFields; Save (or Add) and Remove write now. */
function ItemSheet({
  item,
  eventId,
  onClose,
  onSaved,
  onRemoved,
}: {
  item?: StaffFestItem;
  eventId: string;
  onClose: () => void;
  onSaved: (it: StaffFestItem) => void;
  onRemoved?: () => void;
}) {
  const [d, setD] = useState<ItemDraft>(() => itemDraft(item));
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const set = (part: Partial<ItemDraft>) => setD({ ...d, ...part });
  const b = itemBody(d);
  const ready = !!(b.title && b.when && b.where && b.about);
  const off = busy !== null;

  const save = async () => {
    setBusy('save');
    setError(null);
    const r = item ? await api.authed<StaffFestItem>('PATCH', itemPath(item.id), b) : await api.authed<StaffFestItem>('POST', addItemPath(eventId), b);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    onSaved(r.data);
    onClose();
  };
  const remove = async () => {
    if (!item || !onRemoved) return;
    setBusy('remove');
    setError(null);
    const r = await api.authed('DELETE', itemPath(item.id));
    setBusy(null);
    if (!r.ok) return setError(r.error);
    onRemoved();
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={item ? item.title : 'Add to the fest'} locked={off}>
      <SheetBody>
        <TextLine label="Title" value={d.title} onChangeText={(v) => set({ title: v })} maxLength={120} editable={!off} />
        <Chips wrap options={KINDS} value={d.kind} onChange={(k) => set({ kind: k as FestItemKind })} spoken="Kind" />
        <TextLine label="When" value={d.when} onChangeText={(v) => set({ when: v })} maxLength={30} placeholder="As the page shows it" editable={!off} />
        <TextLine label="Where" value={d.where} onChangeText={(v) => set({ where: v })} maxLength={120} editable={!off} />
        <TextArea value={d.about} onChangeText={(v) => set({ about: v })} placeholder="About" maxLength={2000} editable={!off} />
        <TextLine label="Team size" value={d.team} onChangeText={(v) => set({ team: v })} maxLength={60} placeholder="Optional" editable={!off} />
        <TextLine label="Prize" value={d.prize} onChangeText={(v) => set({ prize: v })} maxLength={120} placeholder="Optional" editable={!off} />
        <TextLine
          label="Act’s host id"
          value={d.actHostId}
          onChangeText={(v) => set({ actHostId: v })}
          maxLength={36}
          placeholder="Optional"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!off}
        />
      </SheetBody>
      <SheetError error={error} />
      <SheetFoot>
        {item && <Button label="Remove" bad dark onPress={() => void remove()} disabled={busy === 'save'} busy={busy === 'remove'} />}
        <Button label={item ? 'Save' : 'Add'} onPress={() => void save()} disabled={!ready || busy === 'remove'} busy={busy === 'save'} />
      </SheetFoot>
    </Sheet>
  );
}
