// Edit host, from Event Partner's Host tab (Edit host, and Finish your page's Say what you do), for the host's Admins:
// its name, what it does, its website, its city and whether it has a public page, as PATCH /hosts/:id (EditHost) takes
// them. Only what changed is sent (launch/hostEdit.ts: a website without https:// gets it, an http:// one is refused
// under the field); a new name loses the verified tick (Hosts flow), so Save says so first. The API's word shows under
// the fields. EVENT8b (plan NB31, NewPage's pattern, no board of its own): the logo (square) and banner (4:3) tiles up
// top, each with Change (PUT /hosts/:id/logo or /banner, at once, not on Save) and Remove (DELETE); then Kind (kindsFor:
// no Venue unless it is one) and Link (the slug, checked against HostSlug first; the API's "taken" shows under it); and,
// for anyone but the owner, Leave this host, two taps (cancel.ts's tapCancel), then where an account with no host lands.
// ponytail: the fee plan isn't here; it's picked on Earnings.
// Play Partner's venue page (VenuePage, below) is a sheet from Venue instead (setup.tsx `page`; NewPage, approved 23 Dec
// 2026, plan NB28 PLAY11): the square logo with Change (PUT /hosts/:id/logo), then Name, About and Website, in rows.
import { HOST_KINDS, type HostPage, PHOTO_MAX_BYTES } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { color, font } from '@orbit/mobile/theme';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { ARM_FOR, tapCancel } from '../launch/cancel';
import { type Host, useHost } from '../launch/host';
import { canLeave, type HostForm, hostChanges, kindsFor, NAME_TICK, pageSays } from '../launch/hostEdit';
import { Field, Note, Pill, Wide } from '../launch/ui';
import { api, refreshMe } from '../session';
import type { Venue } from '../station/day';
import { refusal } from '../station/venue';
import { close, Pill as GlassPill, Sheet, SheetSays } from '../station/ui';
import { Chip, CitySheet, Frame, Label, Line, LineInput, Lines, Opens, s } from './request';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const formOf = (p: HostPage): HostForm => ({ name: p.name, about: p.about ?? '', website: p.website ?? '', city: p.city, visibility: p.visibility, slug: p.slug, kind: p.kind });

type Shape = 'logo' | 'banner';
/** A photo from the library, cropped in the phone's editor to the shape (logo 1:1, banner 4:3); the API checks it again. */
async function pickImage(shape: Shape): Promise<{ file: File } | { why: string } | null> {
  let picked: ImagePicker.ImagePickerResult;
  try {
    picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: shape === 'logo' ? [1, 1] : [4, 3], quality: 0.85 });
  } catch {
    return { why: 'Couldn’t open your photos. Try again.' };
  }
  const a = picked.canceled ? null : picked.assets[0];
  if (!a) return null;
  if (a.fileSize && a.fileSize > PHOTO_MAX_BYTES) return { why: 'That image is over 5 MB. Choose a smaller one.' };
  return { file: new File(a.uri) }; // as a File: SDK 58's fetch sends a part with bytes() (edit.tsx)
}

export default function EditHost() {
  const host = useHost();
  const page = useLoad<HostPage>(host ? `host|${host.id}` : null, () => api.authed<HostPage>('GET', `/hosts/${host!.id}`));
  if (!host) return null;
  return page.data ? (
    <Edit key={host.id} host={host} page={page.data} />
  ) : (
    <Frame step={null} onBack={back}>
      <Text style={s.title} accessibilityRole="header">
        Edit host
      </Text>
      {page.error && (
        <>
          <Note>{page.error.message}</Note>
          <View style={s.retry}>
            <Pill label="Try again" onPress={page.reload} />
          </View>
        </>
      )}
    </Frame>
  );
}

function Edit({ host, page }: { host: Host; page: HostPage }) {
  const { id } = host;
  const [was] = useState(() => formOf(page));
  const [f, setF] = useState(was);
  const [city, setCity] = useState(false);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [taken, setTaken] = useState<string | null>(null); // the API's word on the link, under it
  const [images, setImages] = useState({ logo: page.logo, banner: page.banner });
  const [imageBusy, setImageBusy] = useState<Shape | null>(null);
  const [imageWhy, setImageWhy] = useState<string | null>(null);
  const [armedAt, setArmedAt] = useState<number | null>(null); // Leave this host's first tap
  const [leaveWhy, setLeaveWhy] = useState<string | null>(null);
  const put = (p: Partial<HostForm>) => setF((x) => ({ ...x, ...p }));

  const { changes, why, linkWhy } = hostChanges(was, f);
  const some = Object.keys(changes).length > 0;
  const ok = some && !why && !linkWhy && !!f.name.trim() && !busy;

  // Disarm Leave after ARM_FOR, as the Cancel sheet does.
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);

  // One write at a time across Save, the images and Leave.
  const once = async <T,>(run: () => Promise<T>) => {
    if (working.current) return null;
    working.current = true;
    try {
      return await run();
    } finally {
      working.current = false;
    }
  };
  const image = (shape: Shape, change: boolean) =>
    void once(async () => {
      setImageWhy(null);
      let body: FormData | undefined;
      if (change) {
        const got = await pickImage(shape);
        if (!got) return;
        if ('why' in got) return setImageWhy(got.why);
        body = new FormData();
        body.append('image', got.file);
      }
      setImageBusy(shape);
      const r = await api.authed<{ logo?: string | null; banner?: string | null }>(change ? 'PUT' : 'DELETE', `/hosts/${id}/${shape}`, body);
      setImageBusy(null);
      if (!r.ok) return setImageWhy(r.error.message);
      setImages((x) => ({ ...x, [shape]: r.data[shape] ?? null }));
    });
  const leave = () => {
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) return;
    void once(async () => {
      setLeaveWhy(null);
      setBusy(true);
      const r = await api.authed('POST', `/hosts/${id}/leave`);
      setBusy(false);
      if (!r.ok) return setLeaveWhy(r.error.message);
      await refreshMe(); // the seat's gone from /me
      router.replace('/'); // index sends an account with no host to welcome
    });
  };

  const send = async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    setTaken(null);
    const r = await api.authed<HostPage>('PATCH', `/hosts/${id}`, changes);
    working.current = false;
    setBusy(false);
    if (!r.ok) return r.error.error === 'linkTaken' ? setTaken(r.error.message) : setProblem(r.error.message);
    void refreshMe(); // the name in the switcher
    back();
  };
  const save = () =>
    changes.name !== undefined && page.verified
      ? Alert.alert('Change the name?', NAME_TICK, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Change it', onPress: () => void send() },
        ])
      : void send();

  return (
    <Frame step={null} onBack={back} foot={<Wide label={busy ? 'Saving…' : 'Save'} disabled={!ok} onPress={save} />}>
      <Text style={s.title} accessibilityRole="header">
        Edit host
      </Text>
      <Lines top>
        <Tile host={host} shape="logo" uri={images.logo} busy={imageBusy} onChange={() => image('logo', true)} onRemove={() => image('logo', false)} />
        <Tile host={host} shape="banner" uri={images.banner} busy={imageBusy} onChange={() => image('banner', true)} onRemove={() => image('banner', false)} />
      </Lines>
      {imageWhy && <Note live>{imageWhy}</Note>}
      <View style={s.fields}>
        <Field label="Name" value={f.name} onChangeText={(name) => put({ name })} maxLength={100} autoCapitalize="words" />
        <Label text="What you do" optional>
          <Glass style={s.area}>
            <TextInput
              accessibilityLabel="What you do"
              value={f.about}
              onChangeText={(about) => put({ about })}
              placeholder="A few lines about you"
              placeholderTextColor={color.secondary}
              selectionColor={color.accent}
              style={s.areaText}
              multiline
              maxLength={2000}
            />
          </Glass>
        </Label>
        <Field label="Website · optional" value={f.website} onChangeText={(website) => put({ website })} placeholder="https://" autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={200} />
        {why && <Note live>{why}</Note>}
        <Label text="City">
          <Opens label="City" value={f.city} placeholder="Pick your city" onPress={() => setCity(true)} />
        </Label>
        <Label text="Page">
          <View style={s.chips} accessibilityRole="radiogroup">
            <Chip label="Public" on={f.visibility === 'public'} onPress={() => put({ visibility: 'public' })} />
            <Chip label="Link only" on={f.visibility === 'private'} onPress={() => put({ visibility: 'private' })} />
          </View>
        </Label>
        <Label text="Kind">
          <View style={s.chips} accessibilityRole="radiogroup">
            {kindsFor(page.kind).map((k) => (
              <Chip key={k} label={HOST_KINDS[k]} on={f.kind === k} onPress={() => put({ kind: k })} />
            ))}
          </View>
        </Label>
        <Field
          label="Link · heyorbit.in/h/"
          value={f.slug}
          onChangeText={(slug) => (setTaken(null), put({ slug: slug.toLowerCase() }))}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={100}
        />
        {(linkWhy ?? taken) && <Note live>{linkWhy ?? taken}</Note>}
      </View>
      {problem && <Note live>{problem}</Note>}
      {canLeave(page) && (
        <View style={eh.leave}>
          <Pill label={armedAt === null ? 'Leave this host' : 'Tap again to leave'} onPress={busy ? undefined : leave} />
        </View>
      )}
      {leaveWhy && <Note live>{leaveWhy}</Note>}
      {city && (
        <CitySheet
          chosen={f.city}
          onPick={(c) => {
            put({ city: c });
            setCity(false);
          }}
          onClose={() => setCity(false)}
        />
      )}
    </Frame>
  );
}

/** NewPage's Logo row, and a Banner row like it: the image (the host's monogram with no logo), Change, and Remove once
 * there is one. */
function Tile({ host, shape, uri, busy, onChange, onRemove }: { host: Host; shape: Shape; uri: string | null; busy: Shape | null; onChange: () => void; onRemove: () => void }) {
  return (
    <Line label={shape === 'logo' ? 'Logo' : 'Banner'}>
      <View style={vp.logoRow}>
        {uri ? (
          <Image source={{ uri }} style={eh[shape]} alt="" />
        ) : shape === 'logo' ? (
          <View style={[vp.logo, { backgroundColor: host.bg }]}>
            <Text style={[vp.initials, { color: host.fg }]}>{host.initials}</Text>
          </View>
        ) : null}
        <Pill label={busy === shape ? 'Uploading…' : 'Change'} spoken={`Change the ${shape}`} onPress={busy ? undefined : onChange} />
        {uri && <Pill label="Remove" spoken={`Remove the ${shape}`} onPress={busy ? undefined : onRemove} />}
      </View>
    </Line>
  );
}

const eh = StyleSheet.create({
  logo: { width: 40, height: 40, borderRadius: 6 },
  banner: { width: 54, height: 40, borderRadius: 6 }, // 4:3
  leave: { marginTop: 32, marginHorizontal: 20, flexDirection: 'row' },
});

/** How a venue page write goes: setup.tsx's `finish`, which runs one at a time and, once the sheet is gone, tells the Venue tab. */
type Finish = (run: () => Promise<string | null>, then?: () => void) => Promise<void>;
type Saves = { finish: Finish; busy: boolean; why?: string; clear: () => void };

/** Play Partner's venue page, a sheet from Venue: the logo, then Name, About and Website; Save once something changed. */
export function VenuePage({ hostId, venue, ...saves }: { hostId: string; venue: Venue } & Saves) {
  const page = useLoad<HostPage>(`host|${hostId}`, () => api.authed<HostPage>('GET', `/hosts/${hostId}`));
  if (!page.data) return <Sheet title="Venue page">{page.error && <SheetSays text={page.error.message} />}</Sheet>;
  return <PageForm key={hostId} hostId={hostId} venue={venue} page={page.data} reload={page.reload} {...saves} />;
}

function PageForm({ hostId, venue, page, reload, finish, busy, why, clear }: { hostId: string; venue: Venue; page: HostPage; reload: () => void } & Saves) {
  const [was] = useState(() => formOf(page));
  const [f, setF] = useState(was);
  const [uploading, setUploading] = useState(false); // the busy write is the logo's: its pill says Uploading…
  const picking = useRef(false); // the photo picker is up: a second tap doesn't open another
  const [problem, setProblem] = useState<string | null>(null);
  const put = (p: Partial<HostForm>) => (setProblem(null), clear(), setF((x) => ({ ...x, ...p })));
  const { changes, wrong, says } = pageSays(was, f, page.verified);
  // No answer may still have landed (refusal's `sent`); the API's word shows in the bubble, or on Venue once the sheet's gone.
  const sent = async (call: () => Promise<{ ok: true } | { ok: false; status: number; error: { message: string } }>) => {
    const r = await call();
    return r.ok ? null : refusal(r, true);
  };
  // Square, cropped in the phone's editor (both platforms crop a square); the API checks it again.
  const logo = async () => {
    if (busy || picking.current) return;
    picking.current = true;
    setProblem(null);
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
    } catch {
      return setProblem('Couldn’t open your photos. Try again.');
    } finally {
      picking.current = false;
    }
    const a = picked.canceled ? null : picked.assets[0];
    if (!a) return;
    if (a.fileSize && a.fileSize > PHOTO_MAX_BYTES) return setProblem('That image is over 5 MB. Choose a smaller one.');
    const form = new FormData();
    form.append('image', new File(a.uri)); // as a File: SDK 58's fetch sends a part with bytes() (edit.tsx)
    setUploading(true);
    await finish(() => sent(() => api.authed('PUT', `/hosts/${hostId}/logo`, form)), reload);
  };
  const save = () => {
    setUploading(false);
    setProblem(null);
    void finish(() => sent(() => api.authed<HostPage>('PATCH', `/hosts/${hostId}`, changes)), () => {
      void refreshMe(); // the name in the switcher
      close();
    });
  };
  const line = problem ?? why ?? says;
  return (
    <Sheet title="Venue page">
      <Lines flush>
        <Line label="Logo">
          <View style={vp.logoRow}>
            {page.logo ? (
              <Image source={{ uri: page.logo }} style={vp.logo} alt="" />
            ) : (
              <View style={[vp.logo, { backgroundColor: venue.bg }]}>
                <Text style={[vp.initials, { color: venue.fg }]}>{venue.initials}</Text>
              </View>
            )}
            <GlassPill label={busy && uploading ? 'Uploading…' : 'Change'} spoken="Change the logo" disabled={busy} onPress={() => void logo()} />
          </View>
        </Line>
        <LineInput label="Name" value={f.name} onChangeText={(name) => put({ name })} placeholder={venue.name} maxLength={100} autoCapitalize="words" autoCorrect={false} />
        <LineInput label="About" multiline value={f.about} onChangeText={(about) => put({ about })} placeholder="What players find here" maxLength={2000} />
        <LineInput label="Website" value={f.website} onChangeText={(website) => put({ website })} placeholder="Optional" autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={200} />
      </Lines>
      {line && <SheetSays text={line} />}
      <GlassPill wide label="Save" disabled={busy || !!wrong || !Object.keys(changes).length} onPress={save} />
    </Sheet>
  );
}

const vp = StyleSheet.create({
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  logo: { width: 40, height: 40, borderRadius: 6, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { fontFamily: font.headline, fontSize: 15 },
});
