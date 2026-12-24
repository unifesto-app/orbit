"use client";

import { categories, type EventStats, type FeePlan, FEST_TYPES, type HostEventMoney, type PlaceCard, type PublishMissing, type TeamAct, type TeamEvent, type TicketType } from "@orbit/contract";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  type Before, bodyOf, canCancel, checklist, detailFields, type Form, formOf, LASTS, lastsLabel, movedOnSold, publishedLine, saveProblem,
} from "../../../../../../edit";
import { eventLink, ticketsLocked } from "../../../../../../event";
import { CITY_NAMES } from "../../../../../../hostpage";
import { planLabel } from "../../../../../../money";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { publishEvent, saveEvent } from "../../actions";
import ev from "../event.module.css";
import { Acts } from "./acts";
import { Cancel } from "./cancel";
import styles from "./edit.module.css";
import { Pictures } from "./pictures";
import { Tickets } from "./tickets";
import { tryIt } from "./try";
import { Venue } from "./venue";

const AGES = [
  [null, "None"],
  [18, "18+"],
  [21, "21+"],
] as const;
const ticketsWord = (n: number) => `${n} ${n === 1 ? "ticket is" : "tickets are"}`;

export type EditProps = {
  host: string;
  hostName: string;
  e: TeamEvent;
  tickets: TicketType[] | null;
  acts: TeamAct[] | null;
  stats: EventStats | null;
  fees: { plan: FeePlan; feeIncluded: boolean } | null;
  money: HostEventMoney | undefined;
  missing: PublishMissing[] | null;
  places: PlaceCard[];
  now: number;
};

// Edit (EditEvent.dc.html): Basics, Where (with an Orbit venue's ask), Details, then the parts that write at once
// (Pictures, Tickets, With, Cancel), and the aside: the draft's checklist and Publish, or the published line, then Save.
// Save sends only what changed. The draft re-syncs from a re-read event in render (WEB22's way). Cancelled: read-only,
// no Save, no pills. Ended: only About, Details and Age change (the API locks the date, place and tickets).
export function EditForm({ host, hostName, e, tickets, acts, stats, fees, money, missing, places, now }: EditProps) {
  const was = formOf(e);
  const key = JSON.stringify(was);
  const [seen, setSeen] = useState(key);
  const [f, setF] = useState<Form>(was);
  const [pubMissing, setPubMissing] = useState<string[] | null>(null);
  if (seen !== key) {
    setSeen(key);
    setF(was);
    setPubMissing(null);
  }
  const [note, setNote] = useState<{ text: string; warn: boolean } | null>(null);
  const [step, setStep] = useState(false); // Save's extra step: a sold event's day, time or place
  const [message, setMessage] = useState(false); // after that step: the link to Messages
  const [pubSaid, setPubSaid] = useState<string | null>(null);
  const [justPublished, setJustPublished] = useState(false);
  const [cancelledNow, setCancelledNow] = useState<Before | null>(null);
  const [busy, start] = useTransition();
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
  // After a write whose button went away, focus goes to what took its place.
  useEffect(() => {
    const to = after.current;
    after.current = null;
    if (to === "note") noteRef.current?.focus({ preventScroll: true });
    else if (to === "save") saveRef.current?.focus();
    else if (to === "check") checkRef.current?.focus();
    else if (to === "published") pubRef.current?.focus({ preventScroll: true });
  });

  const draft = e.status === "draft";
  const cancelled = e.status === "cancelled";
  const ended = e.status === "published" && !!e.endsAt && Date.parse(e.endsAt) <= now;
  const started = !!e.startsAt && Date.parse(e.startsAt) <= now;
  const heldLive = e.status === "published" && e.venueAsk?.status === "held";
  const fixed = ended || heldLive; // the day, hours and place can't change
  const body = bodyOf(f, was);
  const dirty = Object.keys(body).length > 0;
  const problem = saveProblem(f, was);
  const canSave = dirty && !problem && !busy;
  const sold = stats ? stats.types.reduce((n, x) => n + x.sold, 0) : 0;
  const list = (pubMissing as PublishMissing[] | null) ?? missing;
  const checks = draft && list ? checklist(e, list, tickets ?? [], now) : null;
  const left = !!checks?.rows.some((r) => !r.done);
  const pubWhy = dirty ? "Save your changes first." : null;
  const canPublish = !left && !dirty && !busy;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setNote(null);
    setStep(false);
    setMessage(false);
    setF((x) => ({ ...x, [k]: v }));
  };
  const text = (k: keyof Form) => (x: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, x.target.value as never);

  const commit = (fromStep: boolean) => {
    const moved = movedOnSold(body, sold);
    start(async () => {
      const r = await tryIt(() => saveEvent(host, e.id, body));
      setStep(false);
      if (r.ok) {
        setNote({ text: "Saved.", warn: false });
        setMessage(moved);
      } else setNote({ text: r.message, warn: true });
      after.current = fromStep || !r.ok ? "note" : null;
    });
  };
  const save = () => {
    if (!canSave) return;
    if (movedOnSold(body, sold) && !step) return setStep(true);
    commit(step);
  };
  const keep = () => {
    if (busy) return;
    setF(was);
    setStep(false);
    after.current = "save";
  };
  const publish = () => {
    if (!canPublish) return;
    start(async () => {
      setPubSaid(null);
      const r = await tryIt(() => publishEvent(host, e.id));
      if (r.ok) {
        setJustPublished(true);
        after.current = "published";
      } else if ("missing" in r && r.missing) {
        setPubMissing(r.missing);
        after.current = "check";
      } else setPubSaid(r.message);
    });
  };

  const input = (k: keyof Form, label: string, o: { max?: number; placeholder?: string; type?: string; min?: string; off?: boolean; list?: string; mode?: "numeric" } = {}) => (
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
        maxLength={o.max}
        min={o.min}
        placeholder={o.placeholder}
        disabled={o.off}
        list={o.list}
        inputMode={o.mode}
        autoComplete="off"
      />
    </div>
  );
  const pills = <V,>(legend: string, options: readonly (readonly [V, string])[], value: V, pick: (v: V) => void, off = false) => (
    <fieldset className={styles.group} disabled={off}>
      <legend>{legend}</legend>
      <div className={styles.pills}>
        {options.map(([v, label]) => (
          <button key={String(v)} type="button" aria-pressed={v === value} className={styles.pill} onClick={() => pick(v)}>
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
  const ticketsOff = cancelled ? "A cancelled event can't be edited." : ticketsLocked(e, now);

  return (
    <div className={styles.cols}>
      <div className={styles.main}>
        <fieldset disabled={cancelled} className={styles.fieldset}>
          <section className={styles.section} aria-labelledby={`${fid}-basics`}>
            <h2 id={`${fid}-basics`} className={home.h2}>
              Basics
            </h2>
            {input("title", "Title", { max: 120, off: ended })}
            {pills(
              "Category",
              categories.map((c) => [c.slug as string, c.label] as const),
              f.category ?? "",
              (v) => set("category", v),
              ended,
            )}
            <div className={styles.pair}>
              {input("day", "Day", { type: "date", min: draft ? today : undefined, off: fixed })}
              {input("time", "Starts at", { type: "time", off: fixed })}
            </div>
            {pills("How long", lasts, f.minutes ?? 0, (v) => set("minutes", v), fixed)}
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
            {!cancelled && <Venue host={host} e={e} typed={f.venue} dirty={dirty} places={places} now={now} />}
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
          </section>
        </fieldset>

        <Pictures host={host} id={e.id} wide={e.wide} poster={e.poster} locked={cancelled || ended} />
        <Tickets host={host} id={e.id} types={tickets} locked={ticketsOff} />
        <Acts host={host} id={e.id} ownHostId={e.hostId} acts={acts} locked={cancelled || ended || (started && !draft)} />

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
              <Link href={`/${host}/money`}>Change in Money</Link>
            </div>
          ) : (
            <p role="alert" className={styles.line}>
              This didn&apos;t load. Reload to try again.
            </p>
          )}
        </section>

        {(canCancel(e, now) || cancelled) && (
          <Cancel host={host} e={e} stats={stats} plan={fees?.plan ?? null} money={money} now={now} onDone={setCancelledNow} />
        )}
      </div>

      <aside className={styles.aside}>
        {draft && (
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
              {busy ? "Publishing…" : "Publish"}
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
                      ? `Cancelled · ${cancelledNow.tickets} tickets refunded`
                      : "Cancelled"
                    : justPublished
                      ? "Published. It’s on Orbit now."
                      : stats
                        ? publishedLine(stats.types)
                        : "Published"
                }
              />
            </span>
            {e.status === "published" && <span className={`${home.small} ${styles.wrap}`}>{eventLink(e.slug)}</span>}
          </div>
        )}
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
                  <Figs text={`${ticketsWord(sold)} sold. Orbit doesn’t tell ticket holders about a new day, time or place. Message them.`} />
                </span>
                <span className={home.btns}>
                  <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${styles.off}`} onClick={keep}>
                    Keep as it was
                  </button>
                  <button type="button" aria-disabled={busy} className={`${home.btn} ${home.glass} ${t.go} ${styles.off}`} onClick={() => !busy && commit(true)}>
                    {busy ? "Saving…" : "Save anyway"}
                  </button>
                </span>
              </>
            ) : (
              <>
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
                  {busy && dirty ? "Saving…" : draft ? "Save draft" : "Save changes"}
                </button>
              </>
            )}
            {note && (
              <p ref={noteRef} tabIndex={-1} role={note.warn ? "alert" : "status"} className={`${note.warn ? styles.warn : home.small} ${styles.focus}`}>
                <Figs text={note.text} />
              </p>
            )}
            {message && (
              <Link href={`/${host}/events/${e.id}/messages`} className={home.small}>
                Message ticket holders
              </Link>
            )}
          </div>
        )}
        {e.status === "published" && (
          <a href={`https://heyorbit.in/event/${e.slug}`} target="_blank" rel="noopener noreferrer" className={`${home.small} ${styles.center}`}>
            See it as people will
          </a>
        )}
      </aside>
    </div>
  );
}
