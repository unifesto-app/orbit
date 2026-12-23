// An event's kind details (EventDetails3; Galaxy edits them on its event page, events/details.tsx): the age, the
// meetup's "Guests meet in the app", then the category's own boxes, saved whole with the pill. PATCH
// /galaxy/events/:id/details, as Galaxy's setEventDetails (eventEdit.ts detailsWrite). What's typed stays through a
// failed save, a refusal and a lock (the draft is never replaced by a read: keepDraft). Opens on the event the event
// screen showed; on its own it reads GET /galaxy/events/:id (not audited) once.
import type { ApiError, StaffEvent, TeamEvent } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Section } from '@orbit/mobile/parts';
import { useLocalSearchParams } from 'expo-router';
import { Fragment, useRef, useState } from 'react';
import { type ScrollViewInstance, View } from 'react-native';

import { Stack, SwitchLine, TextArea, TextLine } from '../../../../../edit';
import {
  afterDetails,
  AGE_OPTIONS,
  detailFields,
  type DetailsDraft,
  detailsDraft,
  detailsWrite,
  FEST_TYPE_OPTIONS,
  hasPairs,
  keepDraft,
  shared,
  update,
} from '../../../../../eventEdit';
import { back, Editor, Note, NotYet } from '../../../../../eventEditors';
import { Group } from '../../../../../lines';
import { Page } from '../../../../../page';
import { isId } from '../../../../../requests';
import { api } from '../../../../../session';
import { PickLine } from '../../../../../sheet';
import { Refused } from '../../../../../states';

export default function DetailsScreen() {
  return (
    <Page web="/events/[id]" title="Details">
      <Details />
    </Page>
  );
}

function Details() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const [had] = useState(() => (ok ? shared(id)?.event : undefined));
  const load = useLoad<StaffEvent>(ok && !had ? `event|${id}` : null, () => api.authed<StaffEvent>('GET', `/galaxy/events/${id}`));
  const s = had ?? load.data;
  const [draft, setDraft] = useState<DetailsDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const d = keepDraft(draft, s ? detailsDraft(s.event) : null);
  if (!s || !d) return <NotYet title="Details" ok={ok} error={load.error} retry={load.reload} />;
  const e = s.event;
  const set = (part: Partial<DetailsDraft>) => setDraft({ ...d, ...part });
  const box = (k: keyof DetailsDraft['boxes'], v: string) => set({ boxes: { ...d.boxes, [k]: v } });
  const fields = detailFields(e.category);

  const save = async () => {
    if (flying.current) return;
    flying.current = true;
    setDraft(d); // pinned: what's sent is what stays if it fails
    setSaving(true);
    setError(null);
    const w = detailsWrite(e.id, e.category, d);
    const r = await api.authed<TeamEvent>('PATCH', w.path, w.body);
    flying.current = false;
    setSaving(false);
    if (!r.ok) {
      setError(r.error);
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    const cur = shared(e.id)?.event;
    if (cur) update(e.id, { event: afterDetails(cur, r.data) });
    back();
  };

  return (
    <Editor title="Details" onSave={draft ? () => void save() : undefined} saving={saving} scrollRef={scroll}>
      {error && <Refused error={error} />}
      <Group style={{ marginTop: 24 }}>
        <PickLine label="Minimum age" options={AGE_OPTIONS} value={d.minAge} onPick={(v) => set({ minAge: v })} empty="Any" />
        {e.category === 'meetups' && <SwitchLine label="Guests meet in the app" value={d.inRoom} onValueChange={(v) => set({ inRoom: v })} disabled={saving} />}
        {fields.flatMap((f) =>
          f.kind === 'pick' ? [<PickLine key={f.key} label={f.label} options={FEST_TYPE_OPTIONS} value={d.boxes[f.key] ?? ''} onPick={(v) => box(f.key, v)} />] : [],
        )}
      </Group>
      {fields.some((f) => f.kind === 'line' || f.kind === 'team') && (
        <View style={{ marginTop: 24 }}>
          <Stack>
            {fields.flatMap((f) =>
              f.kind === 'line' || f.kind === 'team'
                ? [
                    <TextLine
                      key={f.key}
                      label={f.label}
                      value={d.boxes[f.key] ?? ''}
                      onChangeText={(v) => box(f.key, v)}
                      editable={!saving}
                      {...(f.kind === 'team' ? { figure: true, keyboardType: 'number-pad' as const, maxLength: 2 } : { maxLength: 120 })}
                    />,
                  ]
                : [],
            )}
          </Stack>
        </View>
      )}
      {fields.flatMap((f) =>
        f.kind === 'box'
          ? [
              <Fragment key={f.key}>
                <Section title={f.heading} />
                <Stack>
                  <TextArea value={d.boxes[f.key] ?? ''} onChangeText={(v) => box(f.key, v)} placeholder={f.hint} accessibilityLabel={f.heading} editable={!saving} minHeight={104} />
                </Stack>
              </Fragment>,
            ]
          : [],
      )}
      {hasPairs(e.category) && <Note>One per line: name | brief</Note>}
    </Editor>
  );
}
