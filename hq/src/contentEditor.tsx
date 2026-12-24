// One App content list, edited and saved whole (Slides3, with Slide3's sheet; Galaxy's ListEditor in
// app-content/editors.tsx): rows in order (hold one to move it), a tap opens its sheet (its fields, Remove, Done), Add
// at the foot, then the Save pill. The list goes with the `at` it was read with; a refusal (someone saved since
// included) shows the API's words over what's still typed, and Reload offers the list as it is now. The rules are
// content.ts's. With `tap` (Interests) a tap patches the row in place: no sheet, no Add.
import { type ApiError, type ContentAdmin, type ContentImage, type ContentKey, type ContentShape, fromBox, toBox } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { type ReactElement, type ReactNode, useRef, useState } from 'react';
import { Image, Platform, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CONTENT_PATH,
  changed,
  contentNow,
  contentVersion,
  imagePath,
  nextId,
  patchRow,
  pickOptions,
  putContent,
  putList,
  reloads,
  type Row,
  rowsOf,
  saveBody,
  savedLine,
  tooBig,
  contentPath,
  atOf,
} from './content';
import { back, Editor, Note, SheetBody, SheetFoot, useBackAfter } from './eventEditors';
import { DragList } from './drag';
import { Button, Buttons, Group } from './lines';
import { api, useSession } from './session';
import { DateLine, Sheet } from './sheet';
import { Empty, Failed, Loading, Refused } from './states';

/** What a sheet's fields get: the row's patch, and the image picker for it. */
export type Fields<T> = {
  set: (p: Partial<T>) => void;
  /** Picks and uploads one image in `shape`, and puts what `apply` makes of the answer on the row it started on. */
  pick: (shape: ContentShape, apply: (img: ContentImage) => Partial<T>) => void;
  uploading: boolean;
  imageError: string | null;
};

export function ListEditor<T extends object>({
  k,
  title,
  sheetTitle,
  add,
  empty,
  max,
  blank,
  toValue,
  problem = () => null,
  rowsFrom = (list) => list as T[],
  row,
  fields,
  tap,
  stop,
}: {
  k: ContentKey;
  title: string;
  empty: string;
  toValue: (rows: T[]) => unknown;
  problem?: (rows: T[]) => string | null; // an empty required field, before the PUT (content.ts PROBLEM)
  rowsFrom?: (list: ContentAdmin['content'][ContentKey]) => T[]; // as edited (chips: { text }; Interests: every category)
  row: (v: T) => ReactElement;
  stop?: (rows: T[]) => string | null; // a reason Save stays off ("Show at least one.")
} & (
  | {
      sheetTitle: string;
      add: string; // "Add a slide"
      max: number;
      blank: () => T;
      fields: (v: T, f: Fields<T>) => ReactNode;
      tap?: never;
    }
  | { tap: (v: T) => Partial<T>; sheetTitle?: never; add?: never; max?: never; blank?: never; fields?: never } // Interests: a tap ticks
)) {
  const me = useSession()?.me.name ?? null;
  const [had] = useState(contentNow); // the list as the page showed it; opened on its own, read once now
  const load = useLoad<ContentAdmin>(had ? null : `app-content|${k}`, () => api.authed<ContentAdmin>('GET', CONTENT_PATH));
  const [base, setBase] = useState<{ list: T[]; at: string | null; saved: ContentAdmin['saved'][ContentKey] } | null>(null);
  const [rows, setRows] = useState<Row<T>[]>([]);
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const [reloading, setReloading] = useState(false);
  const [imageError, setImageError] = useState<{ id: number; text: string } | null>(null);
  const flying = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const backAfter = useBackAfter();
  const start = (c: ContentAdmin) => {
    const list = rowsFrom(c.content[k]);
    setBase({ list, at: atOf(c, k), saved: c.saved[k] });
    setRows(rowsOf(list));
    setOpen(null);
  };
  const c = had ?? load.data;
  if (!base && c) start(c);

  if (!base) {
    return (
      <Shell title={title}>
        {load.error ? <Failed text="Couldn’t load App content." error={load.error} onRetry={load.reload} /> : <Loading />}
      </Shell>
    );
  }

  const save = async () => {
    if (flying.current) return;
    const p = problem(rows.map((r) => r.v));
    if (p) {
      setError({ error: 'invalid', message: p });
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    flying.current = true;
    setSaving(true);
    setError(null);
    const body = saveBody(toValue, rows, base.at);
    const r = await api.authed<{ at: string }>('PUT', contentPath(k), body);
    flying.current = false;
    setSaving(false);
    if (!r.ok) {
      setError(r.error); // what's typed stays, and the same `at` goes with the next save
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    putList(k, body.value, r.data.at, me);
    backAfter();
  };
  const reload = async () => {
    if (reloading) return;
    setReloading(true);
    const from = contentVersion();
    const r = await api.authed<ContentAdmin>('GET', CONTENT_PATH);
    setReloading(false);
    if (!r.ok) return setError({ ...r.error, error: 'changed' }); // its words, and Reload stays offered
    putContent(r.data, from);
    start(r.data);
    setError(null);
  };
  const pick = (id: number) => async (shape: ContentShape, apply: (img: ContentImage) => Partial<T>) => {
    if (uploading !== null || reloading) return;
    setImageError(null);
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked = await ImagePicker.launchImageLibraryAsync(pickOptions(shape, Platform.OS)); // never a permission ask first
    } catch {
      return setImageError({ id, text: 'Couldn’t open your photos. Try again.' });
    }
    const a = picked.canceled ? null : picked.assets[0];
    if (!a) return;
    const file = new File(a.uri);
    const big = tooBig(a.fileSize ?? file.size);
    if (big) return setImageError({ id, text: big });
    const form = new FormData();
    form.append('image', file); // as a File: SDK 58's fetch sends its bytes (host/src/app/edit.tsx)
    setUploading(id);
    const r = await api.authed<ContentImage>('POST', imagePath(shape), form); // the client's 60-second upload limit
    setUploading(null);
    if (!r.ok) return setImageError({ id, text: r.error.message });
    setRows((rs) => patchRow(rs, id, apply(r.data)));
  };

  const item = rows.find((r) => r.id === open);
  const busy = saving || reloading || uploading !== null;
  const stopped = stop?.(rows.map((r) => r.v)) ?? null;
  const addRow = () => {
    if (!blank) return;
    const id = nextId(rows);
    setRows([...rows, { id, v: blank() }]);
    setOpen(id);
  };

  return (
    <View style={{ flex: 1 }}>
      <Editor
        title={title}
        onSave={changed(toValue, rows, base.list) && uploading === null && !reloading && !stopped ? () => void save() : undefined}
        saving={saving}
        scroll={!held}
        scrollRef={scroll}
      >
        <Note>{stopped ?? savedLine(base.saved)}</Note>
        {error && <Refused error={error} onReload={reloads(error.error) && !reloading ? () => void reload() : undefined} />}
        {rows.length === 0 ? (
          <Empty text={empty} />
        ) : (
          <View style={{ marginTop: layout.block, marginHorizontal: layout.side }} pointerEvents={saving ? 'none' : 'auto'}>
            <DragList items={rows} keyOf={(r) => String(r.id)} row={(r) => row(r.v)} onChange={setRows}
              onOpen={(r) => (tap ? setRows((rs) => patchRow(rs, r.id, tap(r.v))) : setOpen(r.id))}
              onHold={setHeld}
            />
          </View>
        )}
        {add && rows.length < (max ?? 0) && (
          <Buttons>
            <Button label={add} dark onPress={addRow} disabled={busy} />
          </Buttons>
        )}
      </Editor>
      {item && fields && (
        <Sheet open onClose={() => setOpen(null)} title={sheetTitle ?? title} locked={uploading === item.id} shrink>
          <SheetBody>
            {fields(item.v, {
              set: (p) => setRows((rs) => patchRow(rs, item.id, p)),
              pick: (shape, apply) => void pick(item.id)(shape, apply),
              uploading: uploading === item.id,
              imageError: imageError?.id === item.id ? imageError.text : null,
            })}
          </SheetBody>
          <SheetFoot>
            <Button
              label="Remove"
              bad
              dark
              disabled={uploading === item.id}
              onPress={() => {
                setRows(rows.filter((r) => r.id !== item.id));
                setOpen(null);
              }}
            />
            <Button label="Done" disabled={uploading === item.id} onPress={() => setOpen(null)} />
          </SheetFoot>
        </Sheet>
      )}
    </View>
  );
}

/** Before there's a list: Back and the title over Loading or Failed. */
function Shell({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
      <Header title={title} onBack={back} />
      {children}
    </View>
  );
}

/** A row's picture, 64 × 48 as Slides3 draws it: the image, or its fill. */
export function Tile({ image, fill = color.raised }: { image?: string; fill?: string }) {
  return <View style={[s.tile, { backgroundColor: fill }]}>{!!image && <Image source={{ uri: image }} style={StyleSheet.absoluteFill} alt="" />}</View>;
}

/** Slide3's picture in a sheet, in its shape: the image (or `inside`, the strip's words) over its fill, with Change image
 * or Add image, and the API's words when an upload is refused. */
export function ImageBox({
  shape,
  image,
  fill = color.raised,
  inside,
  onPick,
  uploading,
  error,
  extra,
}: {
  shape: ContentShape;
  image?: string;
  fill?: string;
  inside?: ReactNode;
  onPick: () => void;
  uploading: boolean;
  error: string | null;
  extra?: ReactNode;
}) {
  return (
    <View>
      <View style={[s.box, { aspectRatio: shape === 'strip' ? 4.5 : 4 / 3, backgroundColor: fill }]}>
        {image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} alt="" /> : inside}
        <View style={s.pills}>
          {extra}
          <Pill label={uploading ? 'Uploading…' : image ? 'Change image' : 'Add image'} onPress={uploading ? undefined : onPick} />
        </View>
      </View>
      {!!error && (
        <Text style={s.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

/** Starts and Ends, India time whatever the phone's zone (DateLine: lists.ts boxMoment and momentBox); sent with +05:30. */
export function TimeLines({ item, set }: { item: { starts?: string; ends?: string }; set: (p: { starts?: string; ends?: string }) => void }) {
  return (
    <Group style={s.flush}>
      <DateLine label="Starts" value={toBox(item.starts)} onChange={(b) => set({ starts: fromBox(b) })} empty="Now" clearable />
      <DateLine label="Ends" value={toBox(item.ends)} onChange={(b) => set({ ends: fromBox(b) })} empty="Never" clearable />
    </Group>
  );
}

export const flush = { marginHorizontal: 0, marginTop: 0 };

const s = StyleSheet.create({
  tile: { width: 64, height: 48, borderRadius: 6, overflow: 'hidden' },
  box: { width: '100%', borderRadius: layout.corner, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'flex-end' },
  pills: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 8 },
  error: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  flush,
});
