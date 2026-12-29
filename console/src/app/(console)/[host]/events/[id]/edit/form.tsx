"use client";

import {
  categories, type EventRow, type EventStats, type FeePlan, FEST_TYPES, type HostEventMoney, LANGUAGES, NO_WORDS, type PlaceCard, pricedTypes, PUBLISH_MISSING, type PublishMissing, REFUND_CUTOFF_WORDS, REFUND_CUTOFFS, type TeamAct, type TeamCoupon,
  type TeamEvent, type TicketType, toggleLanguage,
} from "@orbit/contract";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  type Before, bodyOf, canCancel, checklist, couponLater, cutoffLine, detailFields, type Form, formOf, LAST_DAY, LASTS, lastsLabel, laterDates, leadProblem, moveStep, ONE_DATE, datesWord, restMoveStep,
  publishedLine, repeatBody, repeatDirty, repeatOf, repeatPreview, saveProblem, seriesMade, startsOf, ticketCount, VENUE_REPEAT,
} from "../../../../../../edit";
import { eventLink, repeatsOf, teamOf, ticketsLocked } from "../../../../../../event";
import { count } from "../../../../../../home";
import { CITY_NAMES } from "../../../../../../hostpage";
import { planLabel } from "../../../../../../money";
import { previewOf } from "../../../../../../preview";
import { Choices } from "../../../counter";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { publishEvent, type Said, saveEvent, saveRest, setRepeat } from "../../actions";
import ev from "../event.module.css";
import { Acts } from "./acts";
import { Cancel } from "./cancel";
import { Coupons } from "./coupons";
import styles from "./edit.module.css";
import { Pictures } from "./pictures";
import { Preview } from "./preview";
import { Questions } from "./questions";
import { Repeat, SeriesBlock } from "./repeat";
import { Tickets } from "./tickets";
import { tryIt, useWrite } from "./try";
import { Venue } from "./venue";

const AGES = [
  [null, "None"],
  [18, "18+"],
  [21, "21+"],
] as const;
const CUTOFFS = REFUND_CUTOFFS.map((h) => [h, `${REFUND_CUTOFF_WORDS[h]} before`] as const);
const SPOKEN = [...LANGUAGES, NO_WORDS].map((l) => [l.slug, l.label] as const);

export type EditProps = {
  host: string;
  hostName: string;
  // Its Event lead (WEB21 part B): no Orbit venue ask, fee plan, Cancel, checklist or Publish, and Save off for what the
  // API keeps for an Admin. Anything Admin-only added here later goes behind this too.
  lead: boolean;
  oneSeat: boolean; // a lead of no other event here
  e: TeamEvent;
  tickets: TicketType[] | null;
  coupons: TeamCoupon[] | null;
  acts: TeamAct[] | null;
  stats: EventStats | null;
  fees: { plan: FeePlan; feeIncluded: boolean } | null;
  money: HostEventMoney | undefined;
  missing: PublishMissing[] | null;
  places: PlaceCard[];
  // An Admin's series date (WEB26): the series' other dates from the host's events read; null for a lead, a lone event, or
  // a read that failed.
  seriesRows: EventRow[] | null;
  now: number;
};

// Edit (EditEvent.dc.html): Basics, Where (with an Orbit venue's ask), Details, then the parts that write at once
// (Pictures, Tickets, Coupons, Questions, With, Cancel), and the aside: the draft's checklist and Publish, or the published line, then Save,
// then the app's card as it's typed (WEB48).
// Save sends only what changed. The draft re-syncs from a re-read event in render (WEB22's way). Cancelled: read-only,
// no Save, no pills. Ended: only About, Details, Age and Language change (the API locks the date, place and tickets). Each write
// goes once (useWrite), however fast the clicks.
// A series (WEB26): a draft's Repeats save with Save draft, after its PATCH (the repeat counts from the saved start); a
// published date saves for this date or the rest; the aside's Add dates.
export function EditForm({ host, hostName, lead, oneSeat, e, tickets, coupons, acts, stats, fees, money, missing, places, seriesRows, now }: EditProps) {
  const was = formOf(e);
  const key = JSON.stringify(was);
  const [seen, setSeen] = useState(key);
  const [f, setF] = useState<Form>(was);
  const [pubMissing, setPubMissing] = useState<PublishMissing[] | null>(null);
  const [step, setStep] = useState(false); // Save's extra step: a sold event's day, time or place
  const [scope, setScope] = useState<"one" | "rest">("one"); // Save for this date or the rest
  if (seen !== key) {
    setSeen(key);
    setF(was);
    setPubMissing(null);
    setStep(false); // the body it asked about is gone with the old form
    setScope("one");
  }
  // The repeat under its own key: a PATCH's re-read mustn't wipe unsaved repeat picks.
  const repWas = repeatOf(e.series);
  const repKey = JSON.stringify(repWas);
  const [repSeen, setRepSeen] = useState(repKey);
  const [rep, setRep] = useState(repWas);
  if (repSeen !== repKey) {
    setRepSeen(repKey);
    setRep(repWas);
  }
  // `link`: a rest refusal on another date, "Open that date".
  const [note, setNote] = useState<{ text: string; warn: boolean; link?: string } | null>(null);
  const [message, setMessage] = useState(false); // after that step: the link to Messages
  const [pubSaid, setPubSaid] = useState<string | null>(null);
  const [justPublished, setJustPublished] = useState<number | null>(null); // how many dates went out
  const [cancelledNow, setCancelledNow] = useState<Before | null>(null);
  const [cancelSaid, setCancelSaid] = useState<string | null>(null); // held here: a refusal can end the Cancel section
  const saving = useWrite();
  const publishing = useWrite();
  const busy = saving.busy || publishing.busy;
  const fid = useId();
  const stepRef = useRef<HTMLSpanElement>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const checkRef = useRef<HTMLHeadingElement>(null);
  const pubRef = useRef<HTMLSpanElement>(null);
  const after = useRef<"note" | "save" | "check" | "published" | null>(null);
  useEffect(() => {
    if (step) stepRef.current?.focus();
  }, [step]);
  // After a write whose button went away, focus goes to what took its place, once that has mounted (Published comes
  // with the re-read event, a render after the write).
  useEffect(() => {
    const to = after.current;
    const el = to === "note" ? noteRef.current : to === "save" ? saveRef.current : to === "check" ? checkRef.current : to === "published" ? pubRef.current : null;
    if (!el) return;
    after.current = null;
    el.focus({ preventScroll: to === "note" || to === "published" });
  });

  const draft = e.status === "draft";
  const cancelled = e.status === "cancelled";
  const ended = e.status === "published" && !!e.endsAt && Date.parse(e.endsAt) <= now;
  const started = !!e.startsAt && Date.parse(e.startsAt) <= now;
  const heldLive = e.status === "published" && e.venueAsk?.status === "held";
  const fixed = ended || heldLive; // the day, hours and place can't change
  // The refund cut-off (EVENT21): an Admin's, until someone pays. Off, it shows and sends what's stored, whatever was
  // picked before it locked.
  const cutoffOff = lead || cancelled || ended || !!e.refundCutoffLocked;
  const cutoff = cutoffOff ? was.refundCutoffHours : f.refundCutoffHours;
  const body = bodyOf({ ...f, refundCutoffHours: cutoff }, was);
  // A date Orbit sent back to draft while its series' others are out: it publishes alone, and its repeat can't change (API39).
  const alone = draft && !!seriesRows?.some((r) => r.id !== e.id);
  const repeatable = draft && !lead && !alone;
  const repDirty = repeatable && repeatDirty(rep, repWas);
  const dirty = Object.keys(body).length > 0 || repDirty;
  const preview = repeatable ? repeatPreview(f, rep) : null;
  const repProblem = dirty && preview && "problem" in preview ? preview.problem : null;
  const problem = saveProblem(f, was) ?? (lead ? leadProblem(e, body) : null) ?? repProblem;
  const canSave = dirty && !problem && !busy;
  // Save for this date or the rest: a published series date not ended, with later dates (or none known: a lead's).
  const later = laterDates(seriesRows, e, now);
  const forRest = !!e.series && e.status === "published" && !ended && later !== 0;
  const rest = forRest && scope === "rest";
  const restLabel = later === null ? "This and every later date" : `This and ${count(later)} later ${later === 1 ? "date" : "dates"}`;
  // Stats that didn't load on a published event: taken as sold, so a move never skips its step. The rest's later dates
  // have holders of their own, and are weighed each on its own (restMoveStep).
  const sold = stats ? stats.types.reduce((n, x) => n + x.sold, 0) : draft ? 0 : null;
  const moveLine = rest ? restMoveStep(e, body) : moveStep(e, body, sold);
  const list = missing ?? pubMissing; // the re-read `missing` once there; publish's 409 only when that read failed
  const checks = draft && list ? checklist(alone ? { ...e, series: null } : e, list, tickets ?? [], now) : null;
  const left = !!checks?.rows.some((r) => !r.done);
  const made = alone ? null : seriesMade(e);
  const pubWhy = dirty ? "Save your changes first." : made !== null && made < 2 ? ONE_DATE : null;
  const canPublish = !left && !pubWhy && !busy;
  const venueLive = e.venueAsk?.status === "asked" || e.venueAsk?.status === "held";
  const savedRule = draft && lead ? repeatPreview(was, repWas) : null; // a lead's draft: the saved rule, read-only

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setNote(null);
    setStep(false);
    setMessage(false);
    setF((x) => ({ ...x, [k]: v }));
  };
  const text = (k: keyof Form) => (x: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, x.target.value as never);

  const editRep = (r: typeof rep) => {
    setNote(null);
    setStep(false);
    setMessage(false);
    setRep(r);
  };

  // The body first (the repeat counts from the saved start), then the repeat; a refusal at either stops there, and what
  // was saved stays saved.
  const commit = (fromStep: boolean) => {
    const moved = !!moveLine;
    const sendBody = Object.keys(body).length > 0;
    const rule = repDirty ? repeatBody(rep) : undefined;
    const toRest = rest;
    saving.run(async () => {
      let r: Said & { dates?: number; eventId?: string } = { ok: true };
      if (sendBody) r = await tryIt(() => (toRest ? saveRest(host, e.id, body, lead) : saveEvent(host, e.id, body)));
      const bodySaved = sendBody && r.ok;
      if (r.ok && rule !== undefined) r = await tryIt(() => setRepeat(host, e.id, rule));
      setStep(false);
      // One done line at a time: the latest write's.
      setPubSaid(null);
      setJustPublished(null);
      if (r.ok) {
        setScope("one"); // a refused rest save keeps the rest picked
        setNote({ text: toRest && r.dates ? `Saved on ${count(r.dates)} ${r.dates === 1 ? "date" : "dates"}.` : "Saved.", warn: false });
        setMessage(moved);
      } else if ("eventId" in r && r.eventId)
        setNote({ text: `${r.message} No date was changed.`, warn: true, link: r.eventId !== e.id ? `/${host}/events/${r.eventId}/edit` : undefined });
      else setNote({ text: bodySaved ? `${r.message} Your other changes were saved.` : r.message, warn: true });
      after.current = fromStep || !r.ok ? "note" : null;
    });
  };
  const save = () => {
    if (!canSave) return;
    if (moveLine && !step) return setStep(true);
    commit(step);
  };
  // Keep as it was: the day, start, length and place go back; any other edit stays.
  const keep = () => {
    if (busy) return;
    setF((x) => ({ ...x, day: was.day, time: was.time, minutes: was.minutes, venue: was.venue, address: was.address, area: was.area, city: was.city }));
    setStep(false);
    after.current = "save";
  };
  const publish = () => {
    if (!canPublish) return;
    publishing.run(async () => {
      setPubSaid(null);
      setNote(null); // one done line at a time: the latest write's
      setMessage(false);
      const r = await tryIt(() => publishEvent(host, e.id));
      if (r.ok) {
        setJustPublished(made ?? 1);
        after.current = "published";
        return;
      }
      // What the checklist knows redraws it; anything else (or nothing) is the API's line.
      const known = ("missing" in r && r.missing ? r.missing : []).filter((m): m is PublishMissing => (PUBLISH_MISSING as readonly string[]).includes(m));
      if (known.length) {
        setPubMissing(known);
        after.current = "check";
      }
      if (!("missing" in r && r.missing) || known.length < r.missing.length || !known.length) setPubSaid(r.message);
    });
  };

  const input = (
    k: Exclude<keyof Form, "geo">,
    label: string,
    o: { max?: number | string; placeholder?: string; type?: string; min?: string; off?: boolean; list?: string; mode?: "numeric" } = {},
  ) => (
    <div className={ev.field}>
      <label htmlFor={`${fid}-${k}`} className={ev.label}>
        {label}
      </label>
      <input
        id={`${fid}-${k}`}
        type={o.type ?? "text"}
        className={ev.input}
        value={f[k] as string}
        onChange={text(k)}
        maxLength={typeof o.max === "number" ? o.max : undefined}
        min={o.min}
        max={typeof o.max === "string" ? o.max : undefined}
        placeholder={o.placeholder}
        disabled={o.off}
        list={o.list}
        inputMode={o.mode}
        autoComplete="off"
      />
    </div>
  );
  // A list as `value`: several can be pressed.
  const pills = <V,>(legend: string, options: readonly (readonly [V, string])[], value: V | readonly V[], pick: (v: V) => void, off = false) => (
    <fieldset className={styles.group} disabled={off}>
      <legend>{legend}</legend>
      <div className={styles.pills}>
        {options.map(([v, label]) => (
          <button key={String(v)} type="button" aria-pressed={Array.isArray(value) ? value.includes(v) : v === value} className={styles.pill} onClick={() => pick(v)}>
            <Figs text={label} />
          </button>
        ))}
      </div>
    </fieldset>
  );

  const today = new Date(now + 19_800_000).toISOString().slice(0, 10);
  const lasts: [number, string][] = LASTS.map((m) => [m, lastsLabel(m)]);
  if (f.minutes && !LASTS.includes(f.minutes)) lasts.push([f.minutes, lastsLabel(f.minutes)]);
  const fields = detailFields(f.category);
  const hasDetails = fields.length > 0 || f.category === "fests";
  const priced = pricedTypes(tickets ?? []);
  const ticketsOff = cancelled ? "A cancelled event can't be edited." : ticketsLocked(e, now);

  return (
    <div className={styles.cols}>
      <div className={styles.main}>
        <fieldset disabled={cancelled} className={styles.fieldset}>
          <section className={styles.section} aria-labelledby={`${fid}-basics`}>
            <h2 id={`${fid}-basics`} className={home.h2}>
              Basics
            </h2>
            {ended && <p className={styles.line}>It has ended: only About, Details, Age and Language change.</p>}
            {input("title", "Title", { max: 120, off: ended })}
            {pills(
              "Category",
              categories.map((c) => [c.slug as string, c.label] as const),
              f.category ?? "",
              (v) => set("category", v),
              ended,
            )}
            <div className={styles.pair}>
              {input("day", "Day", { type: "date", min: draft ? today : undefined, max: LAST_DAY, off: fixed })}
              {input("time", "Starts at", { type: "time", off: fixed })}
            </div>
            {pills("How long", lasts, f.minutes ?? 0, (v) => set("minutes", v), fixed)}
            {repeatable ? (
              <Repeat value={rep} onChange={editRep} preview={preview} min={f.day || today} venueLine={venueLive ? VENUE_REPEAT : null} pills={pills} />
            ) : (
              e.series && (
                <p className={styles.line}>
                  <Figs text={`Repeats · ${repeatsOf(e)}${savedRule && "line" in savedRule ? ` · ${savedRule.total > 104 ? "over 104" : savedRule.total} dates` : ""}`} />
                </p>
              )
            )}
          </section>

          <section className={styles.section} aria-labelledby={`${fid}-where`}>
            <h2 id={`${fid}-where`} className={home.h2}>
              Where
            </h2>
            {e.online && !e.place && f.venue === "" && <p className={styles.line}>Online</p>}
            {input("venue", "Venue", { max: 120, off: fixed })}
            {input("address", "Address", { max: 300, off: fixed })}
            <div className={styles.pair}>
              {input("area", "Area", { max: 80, off: fixed })}
              {input("city", "City", { off: fixed, list: `${fid}-cities` })}
            </div>
            <datalist id={`${fid}-cities`}>
              {CITY_NAMES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {!cancelled && !lead && <Venue host={host} e={e} typed={f.venue} dirty={dirty} places={places} now={now} />}
            <div className={ev.field}>
              <label htmlFor={`${fid}-about`} className={ev.label}>
                About
              </label>
              <textarea id={`${fid}-about`} rows={4} className={`${ev.input} ${ev.area}`} value={f.about} onChange={text("about")} maxLength={5000} placeholder="What happens, who it’s for" />
            </div>
          </section>

          <section className={styles.section} aria-labelledby={`${fid}-details`}>
            <h2 id={`${fid}-details`} className={home.h2}>
              Details <span className={styles.opt}>optional</span>
            </h2>
            {hasDetails && (
              <div className={styles.details}>
                {f.category === "fests" && (
                  <div className={ev.field}>
                    <label htmlFor={`${fid}-festType`} className={ev.label}>
                      Kind of fest
                    </label>
                    <select id={`${fid}-festType`} className={ev.input} value={f.festType ?? ""} onChange={(x) => set("festType", (x.target.value || null) as Form["festType"])}>
                      <option value="">None</option>
                      {FEST_TYPES.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {fields.map((d) =>
                  d.lines ? (
                    <div key={d.key} className={ev.field}>
                      <label htmlFor={`${fid}-${d.key}`} className={ev.label}>
                        {d.label}
                      </label>
                      <textarea id={`${fid}-${d.key}`} rows={3} className={`${ev.input} ${ev.area}`} value={f[d.key]} onChange={text(d.key)} maxLength={d.max} placeholder={d.placeholder} />
                    </div>
                  ) : (
                    <div key={d.key}>{input(d.key, d.label, { max: d.max, placeholder: d.placeholder, mode: d.number ? "numeric" : undefined })}</div>
                  ),
                )}
              </div>
            )}
            {f.category === "meetups" && (
              <label className={ev.check}>
                <input type="checkbox" checked={f.inRoom} disabled={started && !draft} onChange={(x) => set("inRoom", x.target.checked)} />
                Let checked-in guests meet
              </label>
            )}
            {pills("Age", AGES, f.minAge, (v) => set("minAge", v))}
            {pills("Language", SPOKEN, f.languages, (v) => set("languages", toggleLanguage(f.languages, v)))}
            {/* Typed before languages were picked, and still on its page until one is */}
            {!f.languages.length && f.category === "comedy" && e.details?.language && <p className={styles.line}>Its page says “{e.details.language}”.</p>}
          </section>
        </fieldset>

        <Pictures host={host} id={e.id} wide={e.wide} poster={e.poster} locked={cancelled || ended} />
        <Tickets host={host} id={e.id} types={tickets} team={teamOf(e)} locked={ticketsOff} />
        {/* Always here: it shows nothing while off, but a refusal that came as it went off still shows */}
        <Coupons
          host={host} id={e.id} lead={lead} on={!!e.coupons && priced.length > 0} coupons={coupons} types={priced} later={couponLater(e, later, { ended, oneSeat })} locked={!!ticketsOff} now={now}
        />
        {e.questions && <Questions host={host} id={e.id} lead={lead} questions={e.questions} types={tickets ?? []} restLabel={forRest ? restLabel : null} locked={!!ticketsOff} />}
        {cutoff !== null && priced.length > 0 && (
          <div className={`${styles.section} ${styles.tight}`}>
            {pills("You decide refunds", CUTOFFS, cutoff, (v) => set("refundCutoffHours", v), cutoffOff)}
            {(e.refundCutoffLocked || !cutoffOff) && (
              <p className={styles.line}>{cutoffLine(startsOf(f), cutoff, !!e.refundCutoffLocked, now)}</p>
            )}
          </div>
        )}
        <Acts host={host} id={e.id} ownHostId={e.hostId} acts={acts} locked={cancelled || ended || started} />

        {!lead && (
          <section className={`${styles.section} ${styles.tight}`} aria-labelledby={`${fid}-fee`}>
            <h2 id={`${fid}-fee`} className={home.h2}>
              Orbit’s fee on paid tickets
            </h2>
            {fees ? (
              <div className={styles.fee}>
                <span className={styles.rowText}>
                  <span>
                    <Figs text={`${planLabel(fees.plan)}${fees.feeIncluded ? ", included in the price" : ""}`} />
                  </span>
                  <span className={home.small}>{hostName}’s plan for every event. Free tickets pay nothing.</span>
                </span>
                <Link href={`/${host}/money`} className={styles.link}>
                  Change in Money
                </Link>
              </div>
            ) : (
              <p role="alert" className={styles.line}>
                This didn&apos;t load. Reload to try again.
              </p>
            )}
          </section>
        )}

        {lead ? null : canCancel(e, now) || cancelled ? (
          <Cancel host={host} e={e} stats={stats} plan={fees?.plan ?? null} money={money} now={now} onDone={setCancelledNow} said={cancelSaid} setSaid={setCancelSaid} />
        ) : (
          cancelSaid && (
            <section className={`${styles.section} ${styles.tight}`} aria-labelledby={`${fid}-cancel`}>
              <h2 id={`${fid}-cancel`} className={home.h2}>
                Cancel event
              </h2>
              <p role="alert" className={styles.warn}>
                <Figs text={cancelSaid} />
              </p>
            </section>
          )
        )}
      </div>

      <aside className={styles.aside}>
        {draft && lead && <p className={home.small}>An Admin publishes it.</p>}
        {draft && !lead && (
          <div className={styles.publish}>
            {checks && (
              <div id={`${fid}-checks`} className={styles.checks}>
                <h2 ref={checkRef} tabIndex={-1} className={`${home.h2} ${styles.checkHead}`}>
                  {checks.head}
                </h2>
                {checks.rows.map((r) => (
                  <div key={r.key} className={styles.check} data-done={r.done ? "" : undefined}>
                    <span aria-hidden="true" className={styles.dot} />
                    <span className={styles.rowText}>
                      <span className={styles.checkLabel}>
                        {r.label}
                        <span className={t.hidden}>{r.done ? ", done" : ", needed"}</span>
                      </span>
                      <span className={home.small}>
                        <Figs text={r.note} />
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {pubWhy && (
              <p id={`${fid}-pubwhy`} className={home.small}>
                {pubWhy}
              </p>
            )}
            <button
              type="button"
              aria-disabled={!canPublish}
              aria-describedby={pubWhy ? `${fid}-pubwhy` : left ? `${fid}-checks` : undefined}
              className={`${home.btn} ${home.glass} ${styles.big} ${styles.off}`}
              onClick={publish}
            >
              {publishing.busy ? "Publishing…" : made && made > 1 ? `Publish ${made} dates` : "Publish"}
            </button>
            <span className={home.small}>Publishing can’t be undone: after it you cancel.</span>
          </div>
        )}
        {!draft && (
          <div className={styles.done}>
            <span ref={pubRef} tabIndex={-1} role={justPublished ? "status" : undefined} className={`${styles.rowTitle} ${styles.focus}`}>
              <Figs
                text={
                  cancelled
                    ? cancelledNow?.tickets
                      ? `Cancelled · ${ticketCount(cancelledNow.tickets)} refunded${cancelledNow.dates ? ` on ${datesWord(cancelledNow.dates)}` : ""}`
                      : "Cancelled"
                    : justPublished
                      ? justPublished > 1
                        ? `Published ${justPublished} dates. They’re on Orbit now.`
                        : "Published. It’s on Orbit now."
                      : stats
                        ? publishedLine(stats.types)
                        : "Published"
                }
              />
            </span>
            {e.status === "published" && <span className={`${home.small} ${styles.wrap}`}>{eventLink(e.slug)}</span>}
          </div>
        )}
        {e.series && e.status === "published" && !lead && <SeriesBlock host={host} e={e} rows={seriesRows} now={now} />}
        {pubSaid && (
          <p role="alert" className={styles.warn}>
            <Figs text={pubSaid} />
          </p>
        )}
        {!cancelled && (
          <div className={styles.bar}>
            {step ? (
              <>
                <span ref={stepRef} tabIndex={-1} className={`${styles.line} ${styles.focus}`}>
                  <Figs text={moveLine ?? ""} />
                </span>
                <span className={home.btns}>
                  <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${styles.off}`} onClick={keep}>
                    Keep as it was
                  </button>
                  <button type="button" aria-disabled={busy} className={`${home.btn} ${home.glass} ${t.go} ${styles.off}`} onClick={() => !busy && commit(true)}>
                    {saving.busy ? "Saving…" : "Save anyway"}
                  </button>
                </span>
              </>
            ) : (
              <>
                {forRest && (
                  <>
                    <Choices
                      label="Save for"
                      value={scope}
                      options={[
                        ["one", "This date"],
                        ["rest", restLabel],
                      ]}
                      onPick={(v) => {
                        setNote(null);
                        setStep(false);
                        setScope(v as "one" | "rest");
                      }}
                    />
                    {rest && <span className={home.small}>What you change here goes to the later dates, the place and details whole. A new day or time moves each by as much.</span>}
                  </>
                )}
                {problem && (
                  <p id={`${fid}-why`} className={styles.warn}>
                    <Figs text={problem} />
                  </p>
                )}
                {!dirty && (
                  <span id={`${fid}-why`} className={t.hidden}>
                    Nothing changed yet.
                  </span>
                )}
                <button
                  ref={saveRef}
                  type="button"
                  aria-disabled={!canSave}
                  aria-describedby={problem || !dirty ? `${fid}-why` : undefined}
                  className={`${home.btn} ${styles.big} ${styles.off}`}
                  onClick={save}
                >
                  {saving.busy ? "Saving…" : draft ? "Save draft" : "Save changes"}
                </button>
              </>
            )}
            {note && (
              <p ref={noteRef} tabIndex={-1} role={note.warn ? "alert" : "status"} className={`${note.warn ? styles.warn : home.small} ${styles.focus}`}>
                <Figs text={note.text} />
              </p>
            )}
            {note?.link && (
              <Link href={note.link} className={`${home.small} ${styles.link}`}>
                Open that date
              </Link>
            )}
            {message && (
              <Link href={`/${host}/events/${e.id}/messages`} className={`${home.small} ${styles.link}`}>
                Message ticket holders
              </Link>
            )}
          </div>
        )}
        {e.status === "published" && (
          <a href={`https://heyorbit.in/event/${e.slug}`} target="_blank" rel="noopener noreferrer" className={`${home.small} ${styles.center} ${styles.link}`}>
            See it as people will
          </a>
        )}
        {/* Not cancelled or ended: neither shows in the app's lists. */}
        {!cancelled && !ended && <Preview card={previewOf(f, e, tickets)} />}
      </aside>
    </div>
  );
}
