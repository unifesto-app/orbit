// The people on an event (EventPeople3; Galaxy's People on its event page, events/lineup.tsx): hold a row to move it,
// tap it for its sheet (the role here, the person's own name, line, bio, links and clip, Remove), Add a person. The list goes
// with Save: PUT /galaxy/events/:id/people { shown, people }, `shown` the list as this editor opened it, so a change
// made since is refused, what's here stays and Reload offers the list as it is now. A person's own fields save from
// their sheet (PATCH /galaxy/persons/:id, on every event they're on); someone new is made as they're added (POST
// /galaxy/persons), as on the web. The Add sheet's search runs on Return only (GET /galaxy/persons?q=).
import { type ApiError, CLIP_WHY, MAX_EVENT_PEOPLE, type StaffLineup, type StaffPerson, typedClip } from '@orbit/contract';
import { layout } from '@orbit/mobile/parts';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { type ScrollViewInstance, View } from 'react-native';

import { DragList } from '../../../../../drag';
import { TextArea, TextLine, TickLine } from '../../../../../edit';
import {
  creditsOf,
  newPersonBody,
  type OnEvent,
  addWrite,
  peopleWrite,
  type PersonDraft,
  personDraft,
  personRow,
  personsPath,
  personWrite,
  same,
  update,
  reloads,
  shared,
  withPerson,
} from '../../../../../eventEdit';
import { Editor, useBackAfter, NotYet, reread, SheetBody, SheetError, SheetFoot, useLineup } from '../../../../../eventEditors';
import { Button, Buttons, Face, Group, ListRow } from '../../../../../lines';
import { Page } from '../../../../../page';
import { isId } from '../../../../../requests';
import { api } from '../../../../../session';
import { Sheet, SheetLine } from '../../../../../sheet';
import { Empty, Refused } from '../../../../../states';

export default function PeopleScreen() {
  return (
    <Page web="/events/[id]" title="People">
      <People />
    </Page>
  );
}

function People() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const l = useLineup(id, ok);
  const [base, setBase] = useState<OnEvent[] | null>(null); // as this editor opened it: `shown`
  const [list, setList] = useState<OnEvent[] | null>(null); // as it is here now
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState<string | null>(null); // a person's id, or 'add'
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const back = useBackAfter();
  const scroll = useRef<ScrollViewInstance>(null);
  if (base === null && l.data) {
    setBase(l.data.people);
    setList(l.data.people);
  }
  if (!base || !list) return <NotYet title="People" ok={ok} error={l.error} retry={l.retry} />;

  const changed = !same(creditsOf(base), creditsOf(list));
  // Save, or (`made`) someone new just made: only they are saved at once, as on the web (addWrite), and the editor stays
  // with its other changes still pending. If that's refused they stay in the list here, so Save tries again and a
  // second add can't make them twice.
  const save = async (next: OnEvent[], made?: OnEvent) => {
    if (flying.current) return;
    const w = made ? addWrite(id, creditsOf(base), { personId: made.id, role: made.role }) : peopleWrite(id, creditsOf(base), creditsOf(next));
    if (!w) return;
    flying.current = true;
    setSaving(true);
    setError(null);
    const r = await api.authed<StaffLineup>('PUT', w.path, w.body);
    flying.current = false;
    setSaving(false);
    if (!r.ok) {
      setError(made ? { ...r.error, message: `${made.name} is saved, but not on this event yet. ${r.error.message}` } : r.error);
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    update(id, { lineup: r.data });
    if (!made) return back();
    setBase(r.data.people);
    setList(next);
  };
  const reload = async () => {
    const r = await reread(id);
    if (!r.ok) return setError({ ...r.error, error: error?.error ?? r.error.error }); // Reload stays offered
    setBase(r.data.people);
    setList(r.data.people);
    setError(null);
  };
  // A person's own fields, saved from their sheet: here and in the list as opened (only the role is the list's).
  const edited = (p: StaffPerson) => {
    const put = (xs: OnEvent[]) => xs.map((x) => (x.id === p.id ? { ...p, role: x.role } : x));
    setBase((xs) => xs && put(xs));
    setList((xs) => xs && put(xs));
    const cur = shared(id)?.lineup; // and for the event screen, so the editor opens on it next time
    update(id, cur ? { lineup: withPerson(cur, p) } : {}, cur ? [] : ['lineup']);
  };
  const person = list.find((p) => p.id === open);

  return (
    <View style={{ flex: 1 }}>
      <Editor title="People" onSave={changed ? () => void save(list) : undefined} saving={saving} scroll={!held} scrollRef={scroll}>
        {error && <Refused error={error} onReload={reloads(error.error) ? () => void reload() : undefined} />}
        {list.length === 0 ? (
          <Empty text="Nobody on this event yet." />
        ) : (
          <View style={{ marginTop: 24, marginHorizontal: layout.side }} pointerEvents={saving ? 'none' : 'auto'}>
            <DragList
              items={list}
              keyOf={(p) => p.id}
              row={(p) => {
                const r = personRow(p);
                return <ListRow lead={<Face initials={r.face} />} title={r.title} sub={r.sub} chevron />;
              }}
              onChange={setList}
              onOpen={(p) => setOpen(p.id)}
              onHold={setHeld}
            />
          </View>
        )}
        {list.length < MAX_EVENT_PEOPLE && (
          <Buttons>
            <Button label="Add a person" dark onPress={() => setOpen('add')} disabled={saving} />
          </Buttons>
        )}
      </Editor>
      {person && (
        <PersonSheet
          key={person.id}
          person={person}
          onClose={() => setOpen(null)}
          onRole={(role) => setList((xs) => xs && xs.map((x) => (x.id === person.id ? { ...x, role } : x)))}
          onRemove={() => setList((xs) => xs && xs.filter((x) => x.id !== person.id))}
          onEdited={edited}
        />
      )}
      <AddSheet open={open === 'add'} onClose={() => setOpen(null)} on={list} onAdd={(p, made) => {
          const next = [...list, p];
          setList(next);
          if (made) void save(next, p);
        }}
      />
    </View>
  );
}

/** A person's sheet: the role on this event (saved with the list), their own fields (saved now, on every event they're
 * on), and Remove (from this event, with the list). */
function PersonSheet({
  person,
  onClose,
  onRole,
  onRemove,
  onEdited,
}: {
  person: OnEvent;
  onClose: () => void;
  onRole: (role: string) => void;
  onRemove: () => void;
  onEdited: (p: StaffPerson) => void;
}) {
  const [d, setD] = useState<PersonDraft>(() => personDraft(person));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const set = (part: Partial<PersonDraft>) => setD({ ...d, ...part });
  const done = async () => {
    if (typedClip(d.clip) === undefined) return setError({ error: 'invalid', message: CLIP_WHY });
    const w = personWrite(person, d);
    if (w) {
      setBusy(true);
      setError(null);
      const r = await api.authed<StaffPerson>('PATCH', w.path, w.body);
      setBusy(false);
      if (!r.ok) return setError(r.error);
      onEdited(r.data);
    }
    onRole(d.role.trim());
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={person.name} locked={busy} shrink>
      <SheetLine>Changes show on every event they’re on.</SheetLine>
      <SheetBody>
        <TextLine label="Role" value={d.role} onChangeText={(v) => set({ role: v })} maxLength={30} editable={!busy} />
        <TextLine label="Name" value={d.name} onChangeText={(v) => set({ name: v })} maxLength={80} editable={!busy} />
        <TextLine label="Line" value={d.headline} onChangeText={(v) => set({ headline: v })} maxLength={120} editable={!busy} />
        <TextArea value={d.bio} onChangeText={(v) => set({ bio: v })} placeholder="Bio (optional)" maxLength={2000} editable={!busy} />
        <TextArea
          value={d.links}
          onChangeText={(v) => set({ links: v })}
          placeholder="Links, one a line: the label, then the https address (up to 5)"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
        />
        <TextLine
          label="Clip"
          value={d.clip}
          onChangeText={(v) => set({ clip: v })}
          placeholder="Spotify, YouTube or Instagram link"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={500}
          editable={!busy}
        />
      </SheetBody>
      <SheetError error={error} />
      <SheetFoot>
        <Button
          label="Remove"
          bad
          dark
          onPress={() => {
            onRemove();
            onClose();
          }}
          disabled={busy}
        />
        <Button label="Done" onPress={() => void done()} disabled={!d.role.trim()} busy={busy} />
      </SheetFoot>
    </Sheet>
  );
}

/** Add a person: find them by name (on Return), or someone new from a name and a line; and their role here. */
function AddSheet({ open, onClose, on, onAdd }: { open: boolean; onClose: () => void; on: OnEvent[]; onAdd: (p: OnEvent, made: boolean) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<StaffPerson[] | null>(null);
  const [pick, setPick] = useState<string | null>(null); // a found person's id; null: someone new
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const others = (found ?? []).filter((p) => !on.some((x) => x.id === p.id));
  const chosen = others.find((p) => p.id === pick);
  const ready = !!role.trim() && (chosen ? true : !!name.trim() && !!headline.trim());

  const search = async () => {
    setBusy(true);
    setError(null);
    const r = await api.authed<{ persons: StaffPerson[] }>('GET', personsPath(q));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setFound(r.data.persons);
    setPick(null);
  };
  const close = () => {
    setQ('');
    setFound(null);
    setPick(null);
    setName('');
    setHeadline('');
    setRole('');
    setError(null);
    onClose();
  };
  const add = async () => {
    let p = chosen;
    if (!p) {
      setBusy(true);
      setError(null);
      const r = await api.authed<StaffPerson>('POST', '/galaxy/persons', newPersonBody(name, headline));
      setBusy(false);
      if (!r.ok) return setError(r.error);
      p = r.data;
    }
    onAdd({ ...p, role: role.trim() }, !chosen);
    close();
  };

  return (
    <Sheet open={open} onClose={close} title="Add a person" locked={busy} shrink>
      <SheetBody>
        <TextLine label="Find" value={q} onChangeText={setQ} maxLength={80} returnKeyType="search" onSubmitEditing={() => void search()} editable={!busy} autoCorrect={false} />
        {found && (
          <Group style={{ marginHorizontal: 0 }}>
            {others.map((p) => (
              <TickLine key={p.id} label={p.name} value={p.headline} on={pick === p.id} onPress={() => setPick(pick === p.id ? null : p.id)} />
            ))}
            <TickLine label="Someone new" on={!chosen} onPress={() => setPick(null)} />
          </Group>
        )}
        {!chosen && (
          <>
            <TextLine label="Name" value={name} onChangeText={setName} maxLength={80} editable={!busy} />
            <TextLine label="Line" value={headline} onChangeText={setHeadline} maxLength={120} editable={!busy} />
          </>
        )}
        <TextLine label="Role" value={role} onChangeText={setRole} maxLength={30} editable={!busy} />
      </SheetBody>
      <SheetError error={error} />
      <SheetFoot>
        <Button label="Add" onPress={() => void add()} disabled={!ready} busy={busy} />
      </SheetFoot>
    </Sheet>
  );
}
