// Edit host, from Event Partner's Host tab (Edit host, and Finish your page's Say what you do), for the host's Admins:
// its name, what it does, its website, its clip on a performing kind (hasClip), its city and whether it has a public page, as PATCH /hosts/:id (EditHost) takes
// them. Only what changed is sent (launch/hostEdit.ts: a website without https:// gets it, an http:// one is refused
// under the field); a new name loses the verified tick (Hosts flow), so Save says so first. The API's word shows under
// the fields. EVENT8b (plan NB31, NewPage's rows, no board of its own): Logo (square) and Banner (4:3) rows up top,
// each with Change (PUT /hosts/:id/logo or /banner, at once, not on Save) and Remove (DELETE, two taps); after the
// fields, Kind (kindsFor: no Venue unless it is one; the API's stillVenue under it) and Link (the slug, checked against
// HostSlug first; the API's linkTaken under it); and, for anyone but the owner, a Leave this host row, two taps
// (cancel.ts's tapCancel), then where an account with no host lands.
// ponytail: the fee plan isn't here; it's picked on Earnings.
// Play Partner's venue page (VenuePage, below) is a sheet from Venue instead (setup.tsx `page`; NewPage, approved 23 Dec
// 2026, plan NB28 PLAY11): the square logo with Change (PUT /hosts/:id/logo), then Name, About and Website, in rows.
import { hasClip, HOST_KINDS, type HostPage, PHOTO_MAX_BYTES } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { color, font } from '@orbit/mobile/theme';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ARM_FOR, tapCancel } from '../launch/cancel';
import { type Host, useHost } from '../launch/host';
import { centreCrop } from '../launch/editor';
import { canLeave, type HostForm, hostChanges, kindsFor, NAME_TICK, pageSays } from '../launch/hostEdit';
import { Field, Note, Pill, Wide } from '../launch/ui';
import { api, dropHost, refreshMe } from '../session';
import type { Venue } from '../station/day';
import { refusal } from '../station/venue';
import { close, Pill as GlassPill, Sheet, SheetSays } from '../station/ui';
import { Chip, CitySheet, Frame, Label, Line, LineInput, Lines, Opens, s } from './request';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const formOf = (p: HostPage): HostForm => ({ name: p.name, about: p.about ?? '', website: p.website ?? '', city: p.city, visibility: p.visibility, slug: p.slug, kind: p.kind, clip: p.clip ?? '' });

type Shape = 'logo' | 'banner';
type Armed = Shape | 'leave';
/**
 * A photo from the library in the shape: the logo cropped square in the phone's editor; the banner 4:3, which only
 * Android's editor crops, so on iOS it's cut from the middle with no editor (edit.tsx's way). The API checks it again.
 * `preparing` is called while the cut is made.
 */
async function pickImage(shape: Shape, preparing: (word: string) => void): Promise<{ file: File } | { why: string } | null> {
  let picked: ImagePicker.ImagePickerResult;
  try {
    const edit = shape === 'logo' || Platform.OS === 'android';
    picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: edit, aspect: shape === 'logo' ? [1, 1] : [4, 3], quality: 0.85 });
  } catch {
    return { why: 'Couldn’t open your photos. Try again.' };
  }
  const a = picked.canceled ? null : picked.assets[0];
  if (!a) return null;
  if (a.fileSize && a.fileSize > PHOTO_MAX_BYTES) return { why: 'That image is over 5 MB. Choose a smaller one.' };
  let uri = a.uri;
  const box = shape === 'banner' ? centreCrop(a.width, a.height, 'wide') : null;
  if (box) {
    preparing('Preparing…');
    try {
      const cut = await ImageManipulator.manipulate(a.uri).crop(box).renderAsync();
      uri = (await cut.saveAsync({ compress: 0.85, format: SaveFormat.JPEG })).uri;
    } catch {
      return { why: 'Couldn’t crop that image. Try another.' };
    }
  }
  return { file: new File(uri) }; // as a File: SDK 58's fetch sends a part with bytes() (edit.tsx)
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
  const [busy, setBusy] = useState(false); // Save
  const working = useRef(false); // one write at a time: Save, an image, Leave
  const [problem, setProblem] = useState<string | null>(null);
  const [kindWhy, setKindWhy] = useState<string | null>(null); // the API's word on the kind (stillVenue), under it
  const [taken, setTaken] = useState<string | null>(null); // the API's word on the link (linkTaken), under it
  const [images, setImages] = useState({ logo: page.logo, banner: page.banner });
  const [imageBusy, setImageBusy] = useState<{ shape: Shape; word: string } | null>(null);
  const [imageWhy, setImageWhy] = useState<string | null>(null);
  const [armed, setArmed] = useState<{ what: Armed; at: number } | null>(null); // Leave's or a Remove's first tap
  const [leaving, setLeaving] = useState(false); // stays on once left, while the app moves off this host
  const [leaveWhy, setLeaveWhy] = useState<string | null>(null);
  const put = (p: Partial<HostForm>) => setF((x) => ({ ...x, ...p }));

  const { changes, why, linkWhy, clipWhy } = hostChanges(was, f);
  const some = Object.keys(changes).length > 0;
  const ok = some && !why && !linkWhy && !clipWhy && !!f.name.trim() && !busy && !imageBusy && !leaving;
  const off = busy || leaving || !!imageBusy; // the image pills and Leave while something else is writing

  // Disarm after ARM_FOR, as the Cancel sheet does.
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armed]);
  /** The two taps: true on the second; the first arms and says so to VoiceOver (cancel.tsx). */
  const second = (what: Armed, say: string) => {
    const t = tapCancel(armed?.what === what ? armed.at : null, Date.now());
    setArmed(t.armedAt === null ? null : { what, at: t.armedAt });
    if (!t.fire && t.armedAt !== armed?.at) AccessibilityInfo.announceForAccessibility(say);
    return t.fire;
  };

  const once = async (run: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    try {
      await run();
    } finally {
      working.current = false;
    }
  };
  const change = (shape: Shape) =>
    void once(async () => {
      setImageWhy(null);
      setArmed(null);
      const got = await pickImage(shape, (word) => setImageBusy({ shape, word }));
      if (got && 'file' in got) {
        const body = new FormData();
        body.append('image', got.file);
        setImageBusy({ shape, word: 'Uploading…' });
        const r = await api.authed<{ logo?: string | null; banner?: string | null }>('PUT', `/hosts/${id}/${shape}`, body);
        if (r.ok) setImages((x) => ({ ...x, [shape]: r.data[shape] ?? null }));
        else setImageWhy(r.error.message);
      } else if (got) setImageWhy(got.why);
      setImageBusy(null);
    });
  const remove = (shape: Shape) => {
    if (!second(shape, 'Tap again to remove')) return;
    void once(async () => {
      setImageWhy(null);
      setImageBusy({ shape, word: 'Removing…' });
      const r = await api.authed('DELETE', `/hosts/${id}/${shape}`);
      setImageBusy(null);
      if (r.ok) setImages((x) => ({ ...x, [shape]: null }));
      else setImageWhy(r.error.message);
    });
  };
  const leave = () => {
    if (leaving || !second('leave', 'Tap again to leave')) return;
    void once(async () => {
      setLeaveWhy(null);
      setLeaving(true);
      const r = await api.authed('POST', `/hosts/${id}/leave`);
      // A 404 is a seat already gone (an earlier leave that landed unanswered): left all the same.
      if (!r.ok && r.status !== 404) {
        setLeaving(false);
        return setLeaveWhy(r.error.message);
      }
      dropHost(id); // gone here now, whatever GET /me says next
      router.replace('/'); // index sends an account with no host to welcome
      void refreshMe();
    });
  };

  const send = () =>
    once(async () => {
      setBusy(true);
      setProblem(null);
      setKindWhy(null);
      setTaken(null);
      const r = await api.authed<HostPage>('PATCH', `/hosts/${id}`, changes);
      setBusy(false);
      if (!r.ok) {
        const e = r.error;
        return e.error === 'linkTaken' ? setTaken(e.message) : e.error === 'stillVenue' ? setKindWhy(e.message) : setProblem(e.message);
      }
      void refreshMe(); // the name in the switcher
      back();
    });
  const save = () =>
    changes.name !== undefined && page.verified
      ? Alert.alert('Change the name?', NAME_TICK, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Change it', onPress: () => void send() },
        ])
      : void send();

  const tile = (shape: Shape) => (
    <Tile
      host={host}
      shape={shape}
      uri={images[shape]}
      word={imageBusy?.shape === shape ? imageBusy.word : null}
      armed={armed?.what === shape}
      off={off}
      onChange={() => change(shape)}
      onRemove={() => remove(shape)}
    />
  );

  return (
    <Frame step={null} onBack={back} foot={<Wide label={busy ? 'Saving…' : 'Save'} disabled={!ok} onPress={save} />}>
      <Text style={s.title} accessibilityRole="header">
        Edit host
      </Text>
      <Lines top>
        {tile('logo')}
        {tile('banner')}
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
        {hasClip(f.kind) && (
          <Field label="Clip · optional" value={f.clip} onChangeText={(clip) => put({ clip })} placeholder="Spotify, YouTube or Instagram link" autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={500} />
        )}
        {clipWhy && <Note live>{clipWhy}</Note>}
        <Label text="City">
          <Opens label="City" value={f.city} placeholder="Pick your city" onPress={() => setCity(true)} />
        </Label>
        <Label text="Page">
          <View style={s.chips} accessibilityRole="radiogroup">
            <Chip label="Public" on={f.visibility === 'public'} onPress={() => put({ visibility: 'public' })} />
            <Chip label="Link only" on={f.visibility === 'private'} onPress={() => put({ visibility: 'private' })} />
          </View>
        </Label>
      </View>
      <Lines top>
        <Line label="Kind" block>
          <View style={s.chips} accessibilityRole="radiogroup">
            {kindsFor(page.kind).map((k) => (
              <Chip key={k} label={HOST_KINDS[k]} on={f.kind === k} onPress={() => (setKindWhy(null), put({ kind: k }))} />
            ))}
          </View>
          {kindWhy && (
            <Text style={eh.why} accessibilityLiveRegion="polite">
              {kindWhy}
            </Text>
          )}
        </Line>
        <LineInput
          label="Link"
          value={f.slug}
          onChangeText={(slug) => (setTaken(null), put({ slug: slug.toLowerCase() }))}
          placeholder="your-name"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={100}
        />
      </Lines>
      {(linkWhy ?? taken) && <Note live>{linkWhy ?? taken}</Note>}
      {problem && <Note live>{problem}</Note>}
      {canLeave(page) && (
        <Lines top closed>
          <Pressable
            onPress={leave}
            disabled={off}
            accessibilityRole="button"
            accessibilityState={{ disabled: off }}
            style={({ pressed }) => [off && eh.off, pressed && eh.pressed]}
          >
            <Line label={armed?.what === 'leave' ? 'Tap again to leave' : 'Leave this host'}>{null}</Line>
          </Pressable>
        </Lines>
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

/** NewPage's Logo row, and a Banner row like it: the image (the host's monogram with no logo), Change, and Remove (two
 * taps) once there is one. `word`: what this image's write is doing now. */
function Tile({ host, shape, uri, word, armed, off, onChange, onRemove }: { host: Host; shape: Shape; uri: string | null; word: string | null; armed: boolean; off: boolean; onChange: () => void; onRemove: () => void }) {
  const removing = word === 'Removing…';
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
        <GlassPill label={word && !removing ? word : 'Change'} spoken={`Change the ${shape}`} disabled={off} onPress={onChange} />
        {uri && (
          <GlassPill
            label={removing ? word : armed ? 'Remove? Tap again' : 'Remove'}
            spoken={armed ? 'Tap again to remove' : `Remove the ${shape}`}
            disabled={off}
            onPress={onRemove}
          />
        )}
      </View>
    </Line>
  );
}

const eh = StyleSheet.create({
  logo: { width: 40, height: 40, borderRadius: 6 },
  banner: { width: 54, height: 40, borderRadius: 6 }, // 4:3
  why: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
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
