// An event's editor in Event Partner (EVENT6, plan NB31; board Edit, approved 23 Dec): a draft's Continue or a card's
// Edit event (`?id=`). The 4:3 picture and 3:4 poster tiles, then rows in Event, Details, Tickets and With; each row
// opens its sheet (src/launch/editSheets.tsx), which saves on Done, so there's no Save. A missing must-have reads "Add",
// and one line over Publish names what's left (the contract's PUBLISH_MISSING, src/launch/editor.ts). Once published and
// not over, Cancel event opens the Cancel sheet (app/cancel.tsx), as the event page's menu does.
// No `id` (New event from Events): the New event sheet (app/new.tsx) makes the draft.
// An Event lead (EVENT13) edits their event without Publish or Cancel event, an Admin's; a change only an Admin may make
// (an on-sale event's day or hours, or one that would end a Venue's ask) comes back 403 `adminOnly`, said in its sheet.
// The refund cut-off (EVENT21) shows once a ticket has a price: an Admin's to set, until someone pays; a lead only reads it.
// Questions (EVENT18) are what buyers answer as they book, shown while the API lets hosts set them (`questions` on the
// event). Each save reads the event again and makes its one change to that list (src/launch/questions.ts).
// Coupons (EVENT19) are codes the host shares, shown while the API lets hosts make them (`coupons` on the event) and a
// ticket has a price; an Admin and a lead both make, change and stop them (src/launch/coupons.ts).
// Where also asks an Orbit venue to hold a draft's hours, or takes the ask back (EVENT6b; board WhereVenue).
// The event is read again when the page is back in view, the app is back in front, or Where, the refund
// cut-off, a question or a coupon opens: another Admin or the venue may have changed it, or a ticket sold.
// The pictures are picked from the library, cropped to shape, and sent to PUT /events/:id/poster and /wide, which refuse
// a wrong shape in words; the event is read again after, so the line over Publish drops the poster.
import { type AskVenue, categories, couponRefusal, FEST_TYPES, type HostEvents, languagesLine, MAX_COUPONS, MAX_QUESTIONS, PHOTO_MAX_BYTES, pricedTypes, type TeamAct, type TeamCoupon, type TeamEvent, type TeamQuestion, type TicketType, type VenueAsk } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, PagePill, Section, styles as ui, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, font, stoneAt } from '@orbit/mobile/theme';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Alert, AppState, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHostMoney } from '../hostMoney';
import { actName } from '../launch/acts';
import { couponValue, laterDates } from '../launch/coupons';
import { ActsSheet, ChoiceSheet, CouponSheet, CutoffSheet, Group, LanguageSheet, OpenRow, QuestionSheet, SwitchRow, TextSheet, TicketSheet, WhenSheet, WhereSheet } from '../launch/editSheets';
import { bodyOf, categoryLabel, centreCrop, cutoffRow, datePassed, type Form, formOf, leftLine, missingOf, sameAsk, saveProblem, teamOf, ticketRow, whenRow, whereRow } from '../launch/editor';
import { eventSeats } from '../launch/hosts';
import { askedCount, listedQuestions, type QuestionChange, questionsToSend, questionValue } from '../launch/questions';
import { api, useSession } from '../session';

const MAX_TICKETS = 20; // the API's cap
const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Edit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <Editor key={id} id={id} /> : <Redirect href="/new" />;
}

// What a row opens: a sheet by name, or a ticket, coupon or question (null: a new one).
type Open =
  | { k: 'when' | 'where' | 'category' | 'acts' | 'age' | 'language' | 'festType' | 'cutoff' }
  | { k: 'text'; field: TextField }
  | { k: 'ticket'; t: TicketType | null }
  | { k: 'coupon'; c: TeamCoupon | null }
  | { k: 'question'; q: TeamQuestion | null };
type TextField = 'title' | 'about' | 'seating' | 'style' | 'bring' | 'onSite' | 'teamMin' | 'teamMax' | 'tracks' | 'prizes' | 'rounds' | 'criteria' | 'highlights';
// Each typed field's sheet: its title, a sample, and whether it takes lines or a number.
const TEXT: Record<TextField, { title: string; placeholder: string; max: number; lines?: boolean; number?: boolean }> = {
  title: { title: 'Name', placeholder: 'Roast Battle', max: 120 },
  about: { title: 'About', placeholder: 'What happens, who it’s for', max: 5000, lines: true },
  seating: { title: 'Seating', placeholder: 'Floor cushions up front, chairs behind', max: 120 },
  style: { title: 'Playing', placeholder: 'Acoustic, Bollywood and indie', max: 120 },
  bring: { title: 'Bring', placeholder: 'Your own instrument', max: 120 },
  onSite: { title: 'There already', placeholder: 'A cajon, two guitars and a mic', max: 120 },
  teamMin: { title: 'Smallest team', placeholder: '1', max: 2, number: true },
  teamMax: { title: 'Biggest team', placeholder: '4', max: 2, number: true },
  tracks: { title: 'Tracks', placeholder: 'AI | Build with open models\nFintech | Payments for small shops', max: 2000, lines: true },
  prizes: { title: 'Prizes', placeholder: 'First | ₹50,000\nSecond | ₹25,000', max: 2000, lines: true },
  rounds: { title: 'Rounds', placeholder: 'Ideas | Sat 10 AM\nFinals | Sun 4 PM', max: 2000, lines: true },
  criteria: { title: 'Judged on', placeholder: 'Idea | 40\nBuild | 60', max: 2000, lines: true },
  highlights: { title: 'What’s on', placeholder: 'Battle of the bands\nFood court', max: 2000, lines: true },
};
// The picked category's own detail rows.
const DETAILS: Record<string, TextField[]> = {
  comedy: ['seating'],
  jams: ['style', 'bring', 'onSite'],
  hackathons: ['teamMin', 'teamMax', 'tracks', 'prizes', 'rounds', 'criteria'],
  fests: ['highlights'],
};
const oneLine = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean).join(', ');

function Editor({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const led = me ? eventSeats(me).filter((x) => x.role === 'lead') : [];
  const lead = led.some((x) => x.eventId === id);
  const load = useLoad<TeamEvent>(`event|${id}`, () => api.authed<TeamEvent>('GET', `/events/${id}`));
  const [answer, setAnswer] = useState<TeamEvent | null>(null); // the API's latest answer (a sheet's save, publish, cancel), over the load
  const e = answer ?? load.data;
  // Every write moves `turn` as it starts and as it ends, and so does every re-read, so a re-read that a write (or a
  // newer re-read) overtook is dropped, never laid over it. A failed one changes nothing.
  const turn = useRef(0);
  const write = async <T,>(run: () => Promise<T>) => {
    turn.current++;
    try {
      return await run();
    } finally {
      turn.current++;
    }
  };
  const read = () => api.authed<TeamEvent>('GET', `/events/${id}`);
  const asking = useRef<Promise<unknown>>(Promise.resolve()); // the last question's save
  const reread = async () => {
    coupons.reload(); // how many are used, too
    rows.reload();
    const mine = ++turn.current;
    const r = await read();
    if (r.ok && mine === turn.current) setAnswer(r.data);
  };
  const again = useRef(reread);
  again.current = reread;
  const seen = useRef(false); // the first view is the load itself
  useFocusEffect(
    useCallback(() => {
      if (seen.current) void again.current();
      seen.current = true;
      const front = AppState.addEventListener('change', (st) => st === 'active' && void again.current());
      return () => front.remove();
    }, []),
  );
  // Only the image links from a picture's re-read: a slower GET mustn't undo a save or the other picture's upload.
  const pictures = (f: TeamEvent) => {
    setAnswer((a) => ({ ...(a ?? load.data!), poster: f.poster, wide: f.wide }));
    setSay(null);
  };
  // And only the questions, from a read inside a write that changes them.
  const questionsFrom = (f: TeamEvent) => setAnswer((a) => ({ ...(a ?? load.data!), questions: f.questions }));
  const tickets = useLoad<TicketType[]>(`tickets|${id}`, () => api.authed<TicketType[]>('GET', `/events/${id}/tickets`));
  const coupons = useLoad<TeamCoupon[]>(e?.coupons ? `coupons|${id}` : null, () => api.authed<TeamCoupon[]>('GET', `/events/${id}/coupons`));
  // The host's events, only to count a series' later dates; a lead can't read them.
  const rows = useLoad<HostEvents>(e?.coupons && e.series && !lead ? `events|${e.hostId}` : null, () => api.authed<HostEvents>('GET', `/hosts/${e!.hostId}/events`));
  const acts = useLoad<TeamAct[]>(`acts|${id}`, () => api.authed<TeamAct[]>('GET', `/events/${id}/acts`));
  const [actsSaved, setActsSaved] = useState<TeamAct[] | null>(null); // the PUT's answer, over the load
  const money = useHostMoney(lead ? null : e?.hostId); // the fee plan, for New ticket's math; never a lead's
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<string | null>(null); // the last answer: a refusal, or publish's missing list

  if (!e)
    return (
      <View style={[ui.page, { paddingTop: insets.top + 12 }]}>
        <Header title="" onBack={back} />
        {load.error ? (
          <Failed title="Couldn’t load this event" onRetry={load.reload} />
        ) : (
          <Loading label="Loading the event" style={s.loading}>
            <Skeleton width="100%" height={200} />
          </Loading>
        )}
      </View>
    );

  const was = formOf(e);
  const team = teamOf(e);
  const draft = e.status === 'draft';
  const locked = e.status === 'cancelled';
  const now = Date.now();
  const ended = !!e.endsAt && Date.parse(e.endsAt) <= now;
  const started = !!e.startsAt && Date.parse(e.startsAt) <= now;
  const list = tickets.data ?? [];
  const cutoff = cutoffRow(was, list);
  const actList = actsSaved ?? acts.data ?? [];
  const close = () => setOpen((o) => (o === open ? null : o)); // the sheet it was given to, never the next one
  const over = ended && !draft; // a published event that's over: read only, like a cancelled one
  const readOnly = locked || over;
  const tap = (o: Open) =>
    readOnly
      ? undefined
      : () => {
          setOpen(o);
          if (o.k === 'where' || o.k === 'cutoff' || o.k === 'question' || o.k === 'coupon') void reread();
          if (o.k === 'question' || o.k === 'coupon') tickets.reload(); // the ones it's for
        };
  const asks = listedQuestions(e.questions ?? []);
  const priced = pricedTypes(list);
  const codes = coupons.data ?? [];
  // A lead of this date alone has no seat on the later ones, and the API would refuse them all.
  const later = lead && led.length < 2 ? 0 : laterDates(rows.data?.upcoming ?? null, e, now);

  // A sheet's Done: the changed fields, checked, then PATCH. Null when saved (or nothing changed), else why not.
  const commit = async (p: Partial<Form>) => {
    const next = { ...was, ...p };
    const why = saveProblem(next, was);
    if (why) return why;
    const body = bodyOf(next, was);
    if (!Object.keys(body).length) return null;
    return write(async () => {
      const r = await api.authed<TeamEvent>('PATCH', `/events/${id}`, body);
      if (!r.ok) return r.error.message;
      setAnswer(r.data);
      setSay(null);
      return null;
    });
  };
  // Asks an Orbit venue, or withdraws the ask. Null when done, else why not, with the event read again: the venue may
  // have answered meanwhile.
  const sendAsk = async (method: 'PUT' | 'DELETE', ask?: AskVenue) => {
    const r = await api.authed<TeamEvent>(method, `/events/${id}/venue-ask`, ask);
    const fresh = r.ok ? r : await read();
    if (fresh.ok) setAnswer(fresh.data);
    setSay(null);
    return r.ok ? null : r.error.message;
  };
  const askVenue = (ask: AskVenue) => write(() => sendAsk('PUT', ask));
  // Only the ask its card showed: DELETE would take a yes that came since with it.
  // ponytail: a yes between this read and the DELETE still goes; the API would need the ask's id on DELETE.
  const withdrawAsk = (shown: VenueAsk) =>
    write(async () => {
      const now = await read();
      if (!now.ok) return now.error.message;
      if (sameAsk(now.data.venueAsk, shown)) return sendAsk('DELETE');
      setAnswer(now.data);
      return `${shown.venueName} answered meanwhile.`;
    });
  // One change to the questions. The API takes the whole list and stops asking what's left out, so the event is read again
  // and only this change made to it. One at a time, so two can't start from the same list. Null when saved, else why not.
  // ponytail: someone else's save between that read and this PATCH still loses; the API would need a `shown`.
  const saveQuestion = (change: QuestionChange) => {
    const run = asking.current.then(() =>
      write(async () => {
        const now = await read();
        if (!now.ok) return now.error.message;
        const b = questionsToSend(now.data.questions, change);
        const r = 'why' in b ? b.why : await api.authed<TeamEvent>('PATCH', `/events/${id}`, b);
        if (typeof r !== 'string' && r.ok) {
          setAnswer(r.data);
          setSay(null);
          return null;
        }
        questionsFrom(now.data); // refused: the sheet and rows follow what was read
        return typeof r === 'string' ? r : r.error.message;
      }),
    );
    asking.current = run.catch(() => null); // one that threw doesn't hold up the next
    return run;
  };
  // A coupon's write: null when done, else why not. The list is read again either way: someone may have used it meanwhile.
  const sendCoupon = async (method: 'POST' | 'PATCH' | 'DELETE', c: TeamCoupon | null, path = '', body?: { later?: boolean }) => {
    const r = await api.authed(method, `/events/${id}/coupons${c ? `/${c.id}` : ''}${path}`, body);
    coupons.reload();
    if (r.ok) return null;
    const later = !!body?.later;
    const now = r.status === 404 && lead && later ? await api.authed<TeamCoupon[]>('GET', `/events/${id}/coupons`) : null;
    return couponRefusal(r, { lead, later, here: !!now?.ok && (!c || now.data.some((x) => x.id === c.id)), stop: path === '/stop' });
  };
  const publish = async () => {
    setBusy(true);
    setSay(null);
    const r = await write(async () => {
      const done = await api.authed<TeamEvent>('POST', `/events/${id}/publish`);
      if (done.ok) setAnswer(done.data);
      return done;
    });
    setBusy(false);
    if (r.ok) return;
    const missing = (r.error as { missing?: string[] }).missing;
    setSay(missing ? leftLine(missing, datePassed(e, Date.now())) : r.error.message);
  };
  const saveTicket = (t: TicketType | null) => async (body: Record<string, unknown>) => {
    const r = t ? await api.authed('PATCH', `/events/${id}/tickets/${t.id}`, body) : await api.authed('POST', `/events/${id}/tickets`, body);
    if (!r.ok) return r.error.message;
    setSay(null);
    tickets.reload();
    return null;
  };
  // Confirmed in its sheet, which says a refusal. The API takes the ticket off the questions asked with it, so they're read
  // again before the sheet closes, and no question's save can start before that lands. Coupons lose it the same way.
  const removeTicket = (t: TicketType) =>
    write(async () => {
      const r = await api.authed('DELETE', `/events/${id}/tickets/${t.id}`);
      if (!r.ok) return r.error.message;
      setSay(null);
      tickets.reload();
      coupons.reload();
      const now = e.questions ? await read() : null;
      if (now?.ok) questionsFrom(now.data);
      return null;
    });

  const passed = datePassed(e, now);
  const line =
    say ??
    (locked ? `Cancelled: ${e.cancelReason ?? ''}` : lead && draft ? 'An Admin publishes it' : !draft ? (ended ? 'This event is over' : 'Live on Orbit') : tickets.data ? leftLine(missingOf(e, list.length, now), passed) : '');
  const stuck = !draft || busy || !tickets.data || missingOf(e, list.length, now).length > 0;
  const details = DETAILS[e.category ?? ''] ?? [];

  return (
    <View style={ui.page}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 160 }}>
        <Header title={e.title} onBack={back} />

        <View style={s.tiles}>
          <Picture id={id} shape="wide" link={e.wide} locked={readOnly} write={write} onDone={pictures} />
          <Picture id={id} shape="poster" link={e.poster} locked={readOnly} write={write} onDone={pictures} />
        </View>

        <Section title="Event" />
        <Group style={s.side}>
          <OpenRow label="Name" value={e.title} add onPress={tap({ k: 'text', field: 'title' })} />
          <OpenRow label="Category" value={categoryLabel(e.category)} add onPress={tap({ k: 'category' })} />
          <OpenRow label="When" value={whenRow(was)} add onPress={tap({ k: 'when' })} />
          <OpenRow label="Where" value={whereRow(was)} add onPress={tap({ k: 'where' })} />
          <OpenRow label="About" value={oneLine(was.about)} add onPress={tap({ k: 'text', field: 'about' })} />
        </Group>

        <Section title="Details" />
        <Group style={s.side}>
          {details.map((k) => (
            <OpenRow key={k} label={TEXT[k].title} value={oneLine(was[k])} onPress={tap({ k: 'text', field: k })} />
          ))}
          {e.category === 'fests' && <OpenRow label="Kind of fest" value={was.festType ?? ''} onPress={tap({ k: 'festType' })} />}
          {e.category === 'meetups' && (
            // A host can't change it once the event starts (api/src/events/rules.ts).
            <SwitchRow label="Let checked-in guests meet" on={was.inRoom} disabled={readOnly || (started && !draft)} onChange={(inRoom) => void commit({ inRoom }).then((why) => why && setSay(why))} />
          )}
          <OpenRow label="Age" value={was.minAge ? `${was.minAge}+` : ''} onPress={tap({ k: 'age' })} />
          <OpenRow label="Language" value={languagesLine(was.languages) || (was.category === 'comedy' ? (e.details?.language ?? '') : '')} onPress={tap({ k: 'language' })} />
        </Group>

        <Section title="Tickets" />
        {list.length > 0 && (
          <Group style={s.side}>
            {list.map((t) => (
              <OpenRow key={t.id} label={t.name} value={ticketRow(t, team)} onPress={tap({ k: 'ticket', t })} />
            ))}
          </Group>
        )}
        {tickets.error && !tickets.data && (
          <Pills top={false}>
            <PagePill label="Try again" onPress={tickets.reload} />
          </Pills>
        )}
        {tickets.error && <Text style={s.note}>{tickets.error.message}</Text>}
        {!readOnly && tickets.data && list.length < MAX_TICKETS && (
          <Pills top={list.length > 0}>
            <PagePill label="Add a ticket" onPress={() => setOpen({ k: 'ticket', t: null })} />
          </Pills>
        )}
        {cutoff && (
          <Group style={[s.side, s.cutoff]}>
            <OpenRow label="You decide refunds" value={cutoff} onPress={lead ? undefined : tap({ k: 'cutoff' })} />
          </Group>
        )}

        {e.coupons && priced.length > 0 && (codes.length > 0 || !!coupons.error || !readOnly) && (
          <>
            <Section title="Coupons" />
            {codes.length > 0 && (
              <Group style={s.side}>
                {codes.map((c) => (
                  <OpenRow key={c.id} label={c.code} value={couponValue(c, now)} code onPress={tap({ k: 'coupon', c })} />
                ))}
              </Group>
            )}
            {coupons.error && !coupons.data && (
              <Pills top={false}>
                <PagePill label="Try again" onPress={coupons.reload} />
              </Pills>
            )}
            {coupons.error && <Text style={s.note}>{coupons.error.message}</Text>}
            {!readOnly && coupons.data && codes.length < MAX_COUPONS && (
              <Pills top={codes.length > 0}>
                <PagePill label="Add a coupon" onPress={() => tap({ k: 'coupon', c: null })?.()} />
              </Pills>
            )}
          </>
        )}

        {e.questions && (asks.length > 0 || !readOnly) && (
          <>
            <Section title="Questions" />
            {asks.length > 0 && (
              <Group style={s.side}>
                {asks.map((q) => (
                  <OpenRow key={q.id} label={q.ask} value={questionValue(q)} long onPress={tap({ k: 'question', q })} />
                ))}
              </Group>
            )}
            {!readOnly && askedCount(asks) < MAX_QUESTIONS && (
              <Pills top={asks.length > 0}>
                <PagePill label="Add a question" onPress={() => tap({ k: 'question', q: null })?.()} />
              </Pills>
            )}
          </>
        )}

        {(actList.length > 0 || !(readOnly || started)) && <Section title="With" />}
        {actList.length > 0 && (
          <Group style={s.side}>
            {actList.map((a) => (
              <OpenRow key={a.hostId} label={actName(a)} value={a.shown ? '' : 'Not public now'} onPress={readOnly || started ? undefined : () => setOpen({ k: 'acts' })} />
            ))}
          </Group>
        )}
        {acts.error && <Text style={s.note}>{acts.error.message}</Text>}
        {!(readOnly || started) && actList.length === 0 && acts.data && (
          <Pills top={false}>
            <PagePill label="Add an act" onPress={() => setOpen({ k: 'acts' })} />
          </Pills>
        )}

        {!lead && e.status === 'published' && !ended && (
          <View style={s.cancel}>
            <PagePill label="Cancel event" onPress={() => router.push({ pathname: '/cancel', params: { id: e.id, title: e.title } })} />
          </View>
        )}
      </ScrollView>

      <View style={[s.foot, { paddingBottom: insets.bottom + 12 }]}>
        <Text style={s.line} accessibilityLiveRegion="polite">
          {line}
        </Text>
        {!lead && <Wide label={busy ? 'Publishing…' : draft ? 'Publish' : 'Published'} onPress={() => void publish()} disabled={stuck} />}
      </View>

      {open?.k === 'text' && (
        <TextSheet
          title={TEXT[open.field].title}
          value={was[open.field]}
          placeholder={TEXT[open.field].placeholder}
          maxLength={TEXT[open.field].max}
          multiline={TEXT[open.field].lines}
          number={TEXT[open.field].number}
          required={open.field === 'title'}
          onClose={close}
          onDone={(v) => commit({ [open.field]: v })}
        />
      )}
      {open?.k === 'category' && (
        <ChoiceSheet title="Category" options={categories.map((c) => ({ key: c.slug as string | null, label: c.label }))} value={was.category} onClose={close} onDone={(category) => commit({ category })} />
      )}
      {open?.k === 'age' && (
        <ChoiceSheet title="Age" options={[{ key: null, label: 'Any age' }, { key: 18, label: '18+' }, { key: 21, label: '21+' }]} value={was.minAge} onClose={close} onDone={(minAge) => commit({ minAge: minAge as 18 | 21 | null })} />
      )}
      {open?.k === 'language' && <LanguageSheet value={was.languages} onClose={close} onDone={(languages) => commit({ languages })} />}
      {open?.k === 'cutoff' && was.refundCutoffHours !== null && (
        <CutoffSheet value={was.refundCutoffHours} startsAt={e.startsAt} locked={!!e.refundCutoffLocked} onClose={close} onDone={(refundCutoffHours) => commit({ refundCutoffHours })} />
      )}
      {open?.k === 'festType' && (
        <ChoiceSheet title="Kind of fest" options={[{ key: null as string | null, label: 'None' }, ...FEST_TYPES.map((t) => ({ key: t as string | null, label: t }))]} value={was.festType} onClose={close} onDone={(festType) => commit({ festType: festType as Form['festType'] })} />
      )}
      {open?.k === 'when' && <WhenSheet startsAt={was.startsAt} minutes={was.minutes} onClose={close} onDone={(startsAt, minutes) => commit({ startsAt, minutes })} />}
      {open?.k === 'where' && <WhereSheet event={e} lead={lead} form={was} onClose={close} onDone={commit} onAsk={askVenue} onWithdraw={withdrawAsk} />}
      {open?.k === 'ticket' && (
        <TicketSheet
          ticket={open.t}
          team={team}
          fees={lead ? 'none' : money.data ? { plan: money.data.plan, included: money.data.feeIncluded } : money.error ? { retry: money.reload } : null}
          onClose={close}
          onSave={saveTicket(open.t)}
          onRemove={open.t ? () => removeTicket(open.t!) : undefined}
        />
      )}
      {open?.k === 'coupon' && (
        // As last read; one gone since stays as it opened, and its save says so.
        <CouponSheet
          coupon={codes.find((c) => c.id === open.c?.id) ?? open.c}
          types={priced}
          later={later}
          onClose={close}
          onSave={(body) => sendCoupon(open.c ? 'PATCH' : 'POST', open.c, '', body)}
          onStop={(later) => sendCoupon('POST', open.c, '/stop', { later })}
          onStart={() => sendCoupon('POST', open.c, '/start')}
          onDelete={() => sendCoupon('DELETE', open.c)}
        />
      )}
      {open?.k === 'question' && (
        // As last read; one gone since stays as it opened, and its save says so.
        <QuestionSheet question={e.questions?.find((q) => q.id === open.q?.id) ?? open.q} types={list} onClose={close} onSave={saveQuestion} />
      )}
      {open?.k === 'acts' && (
        <ActsSheet
          id={id}
          ownHostId={e.hostId}
          loaded={actList}
          onClose={close}
          onSaved={(saved) => {
            setActsSaved(saved);
            if (!saved) acts.reload();
          }}
        />
      )}
    </View>
  );
}

function Pills({ top, children }: { top: boolean; children: ReactNode }) {
  return <View style={[s.pills, top && s.pillsTop]}>{children}</View>;
}

// One of the event's two pictures, as a tile: the 4:3 beside the 3:4 poster. Tapping an empty one picks from the library;
// a filled one offers Change (and Remove, for the optional 4:3). The library crops to its shape; the API still checks it
// (3:4 or 4:3, big enough, 5 MB) and says why in words. After an upload or removal the event is read again.
function Picture({ id, shape, link, locked, write, onDone }: { id: string; shape: 'poster' | 'wide'; link: string | null; locked: boolean; write: (run: () => Promise<void>) => Promise<void>; onDone: (e: TeamEvent) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picking = useRef(false);
  const poster = shape === 'poster';
  const send = async (word: string, call: () => ReturnType<typeof api.authed>) => {
    setBusy(word);
    setError(null);
    await write(async () => {
      const r = await call();
      if (!r.ok) return setError(r.error.message);
      const fresh = await api.authed<TeamEvent>('GET', `/events/${id}`);
      if (fresh.ok) onDone(fresh.data);
    });
    setBusy(null);
  };
  const choose = async () => {
    if (busy || picking.current) return;
    picking.current = true;
    setError(null);
    try {
      await pick();
    } finally {
      picking.current = false;
    }
  };
  const pick = async () => {
    let picked: ImagePicker.ImagePickerResult;
    try {
      // Android's editor crops to `aspect`; iOS's only crops square, so there the phone cuts the shape (centreCrop) with
      // no editor rather than cutting a square the host just framed.
      const edit = Platform.OS === 'android';
      picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: edit, aspect: poster ? [3, 4] : [4, 3], quality: 0.85 });
    } catch {
      return setError('Couldn’t open your photos. Try again.');
    }
    const a = picked.canceled ? null : picked.assets[0];
    if (!a) return;
    if (a.fileSize && a.fileSize > PHOTO_MAX_BYTES) return setError('That image is over 5 MB. Choose a smaller one.');
    let uri = a.uri;
    const box = centreCrop(a.width, a.height, shape);
    if (box) {
      setBusy('Preparing…');
      try {
        const cut = await ImageManipulator.manipulate(a.uri).crop(box).renderAsync();
        uri = (await cut.saveAsync({ compress: 0.85, format: SaveFormat.JPEG })).uri;
      } catch {
        setBusy(null);
        return setError('Couldn’t crop that image. Try another.');
      }
    }
    const form = new FormData();
    // As a File: SDK 58's fetch (expo/fetch) sends a part with bytes(), not React Native's { uri, name, type }.
    form.append('image', new File(uri));
    await send('Uploading…', () => api.authed('PUT', `/events/${id}/${shape}`, form));
  };
  const press = () => {
    if (!link) return void choose();
    Alert.alert(poster ? 'Poster' : 'Picture', undefined, [
      { text: 'Change', onPress: () => void choose() },
      ...(!poster ? [{ text: 'Remove', style: 'destructive' as const, onPress: () => void send('Removing…', () => api.authed('DELETE', `/events/${id}/wide`)) }] : []),
      { text: 'Keep it', style: 'cancel' },
    ]);
  };
  // ponytail: the API needs the 3:4 poster to publish and takes the 4:3 as optional, so the captions say that, though
  // the board marks the 3:4 optional (owner, 8 Dec: "4:3 required"); swap them when the API's publish check moves.
  const spoken = link ? `${poster ? 'Poster' : 'Picture'} added. Change it` : poster ? 'Add a 3:4 poster, needed to publish' : 'Add a 4:3 picture, optional';
  return (
    <Pressable onPress={busy ? undefined : press} disabled={locked} accessibilityRole="button" accessibilityLabel={spoken} style={[poster ? s.posterTile : s.wideTile, s.tile]}>
      <View style={[s.frame, poster ? s.tall : s.wide, !link && s.drop]}>
        {link ? <Image source={{ uri: link }} style={StyleSheet.absoluteFill} alt="" /> : <Text style={s.dropText}>{busy ?? (poster ? 'Add poster' : 'Add picture')}</Text>}
        {link && busy && <Text style={[s.dropText, s.busy]}>{busy}</Text>}
      </View>
      <Text style={s.caption}>
        <Text style={s.figure}>{poster ? '3:4' : '4:3'}</Text>
        {poster ? '' : ' · optional'}
      </Text>
      {error && <Text style={s.error}>{error}</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  loading: { marginTop: 24, marginHorizontal: 20 },
  side: { marginHorizontal: 20 },
  cutoff: { marginTop: 16 },
  tiles: { marginTop: 24, marginHorizontal: 20, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tile: { gap: 8 },
  wideTile: { flex: 1, minWidth: 0 },
  posterTile: { width: 132 },
  frame: { width: '100%', borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: color.raised },
  wide: { aspectRatio: 4 / 3 },
  tall: { aspectRatio: 3 / 4 },
  drop: { borderRadius: 22, borderCurve: 'continuous', borderWidth: 1.5, borderStyle: 'dashed', borderColor: stoneAt(0.32), backgroundColor: 'transparent' },
  dropText: { fontFamily: font.label, fontSize: 14, color: color.text },
  busy: { position: 'absolute' },
  caption: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  figure: { ...ui.figures },
  error: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  note: { marginTop: 8, marginHorizontal: 20, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  pills: { marginHorizontal: 20, flexDirection: 'row' },
  pillsTop: { marginTop: 12 },
  cancel: { marginTop: 40, marginHorizontal: 20, flexDirection: 'row' },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 24, paddingHorizontal: 16, gap: 12, alignItems: 'stretch', backgroundColor: color.ground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.08) },
  line: { textAlign: 'center', fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
