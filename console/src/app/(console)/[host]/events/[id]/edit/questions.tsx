"use client";

import { ASK_MAX, CHOICE_MAX, MAX_QUESTIONS, QUESTION_KINDS, type TeamQuestion, type TicketType } from "@orbit/contract";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { askedCount, KIND_LABELS, listedQuestions, picksTickets, type QuestionChange, questionBody, type QuestionDraft, questionDraft, questionRow } from "../../../../../../edit";
import { count } from "../../../../../../home";
import { Choices } from "../../../counter";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { useArm } from "../../../venue/arm";
import { saveQuestion } from "../../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

type Refusal = { key: string; text: string; link?: string };

// Questions (EVENT18, ConsoleQuestions.dc.html): what buyers are asked, under Tickets and working as Tickets does: a row
// each with Edit, one form open at a time, each writing at once. The action reads the event again and makes this one
// change to its list. A refusal is held here, so one for a question gone on the re-read still shows, above the rows.
// `restLabel`: a series date that can save for the later ones too, else null. `locked`: cancelled or ended, the rows alone.
export function Questions({
  host, id, lead, questions, types, restLabel, locked,
}: { host: string; id: string; lead: boolean; questions: TeamQuestion[]; types: TicketType[]; restLabel: string | null; locked: boolean }) {
  const [open, setOpen] = useState<string | null>(null); // a question's id, or "new"
  const [said, setSaid] = useState<Refusal | null>(null);
  const [saved, setSaved] = useState<string | null>(null); // a save for the later dates says on how many
  const head = useRef<HTMLHeadingElement>(null);
  const hid = useId();
  // The button that opened a form is gone while it's open: its key is kept and taken by the button that mounts with it.
  const refocus = useRef<string | null>(null);
  const mount = (key: string) => (el: HTMLButtonElement | null) => {
    if (el && refocus.current === key) {
      refocus.current = null;
      el.focus();
    }
  };
  const list = listedQuestions(questions);
  const asked = askedCount(questions);
  // `gone`: the button to go back to won't be there (stopped, removed, or the last one that fits).
  const close = (key: string, gone = false) => {
    setOpen(null);
    if (gone) head.current?.focus({ preventScroll: true });
    else refocus.current = key;
  };
  const start = (key: string) => {
    setSaid(null);
    setSaved(null);
    setOpen(key);
  };
  const orphan = said && said.key !== "new" && !list.some((q) => q.id === said.key) ? said : null;
  const form = (key: string, was?: TeamQuestion) => (
    <QuestionForm
      key={key}
      host={host}
      id={id}
      lead={lead}
      was={was}
      types={types}
      restLabel={restLabel}
      said={said?.key === key ? said : null}
      onSaid={(s) => setSaid(s && { key, ...s })}
      onClose={() => close(key)}
      onSaved={(gone, dates) => {
        setSaved(dates ? `Saved on ${count(dates)} ${dates === 1 ? "date" : "dates"}.` : null);
        close(key, gone || (!was && asked + 1 >= MAX_QUESTIONS));
      }}
    />
  );
  if (locked && !list.length) return null;

  return (
    <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
      <div>
        <h2 id={hid} ref={head} tabIndex={-1} className={`${home.h2} ${styles.focus}`}>
          Questions {!locked && <span className={styles.opt}>optional</span>}
        </h2>
        {/* Always here, so its words are announced when they come */}
        <p role="status" className={home.small}>
          {saved && <Figs text={saved} />}
        </p>
      </div>
      {orphan && <Said said={orphan} />}
      {list.length > 0 && (
        <div className={styles.list}>
          {list.map((q) => {
            const r = questionRow(q, types);
            return open === q.id && !locked ? (
              <div key={q.id} className={styles.ruled}>
                {form(q.id, q)}
              </div>
            ) : (
              <div key={q.id} className={styles.row}>
                <span className={styles.rowText}>
                  <span className={styles.rowTitle}>{r.title}</span>
                  <span className={home.small}>{r.line}</span>
                </span>
                {!locked && (
                  <button ref={mount(q.id)} type="button" aria-label={`Edit ${q.ask}`} className={`${home.btn} ${t.go}`} onClick={() => start(q.id)}>
                    Edit
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {locked ? null : open === "new" ? (
        <div className={styles.ruled}>{form("new")}</div>
      ) : (
        asked < MAX_QUESTIONS && (
          <button ref={mount("new")} type="button" className={`${home.btn} ${home.glass} ${t.go} ${t.start}`} onClick={() => start("new")}>
            Add a question
          </button>
        )
      )}
    </section>
  );
}

function Said({ said }: { said: Omit<Refusal, "key"> }) {
  return (
    <>
      <p role="alert" className={styles.warn}>
        <Figs text={said.text} />
      </p>
      {said.link && (
        <Link href={said.link} className={`${home.small} ${styles.link}`}>
          Open that date
        </Link>
      )}
    </>
  );
}

// The board's boxes. Once someone has answered, the question, its kind and its choices are fixed (QuestionAnswered.dc.html):
// choices can be added, and Remove is Stop asking. A re-read question starts the draft again, done in render (WEB22's way).
function QuestionForm({
  host, id, lead, was, types, restLabel, said, onSaid, onClose, onSaved,
}: {
  host: string; id: string; lead: boolean; was?: TeamQuestion; types: TicketType[]; restLabel: string | null; said: Omit<Refusal, "key"> | null;
  onSaid: (s: Omit<Refusal, "key"> | null) => void; onClose: () => void; onSaved: (gone: boolean, dates?: number) => void;
}) {
  // One asked with no ticket starts again when the types load or change too, so none comes ticked by itself.
  const key = JSON.stringify([was, was?.tickets?.length === 0 && types.map((x) => x.id)]);
  const [seen, setSeen] = useState(key);
  const [d, setD] = useState<QuestionDraft>(() => questionDraft(types, was));
  if (seen !== key) {
    setSeen(key);
    setD(questionDraft(types, was));
  }
  const [qid] = useState(() => was?.id ?? crypto.randomUUID()); // a new one's, kept over a retry, so it's never added twice
  const [scope, setScope] = useState("one");
  const [tried, setTried] = useState(false);
  const { busy, run } = useWrite();
  const arm = useArm();
  const fid = useId();
  const fixed = !!was?.answered;
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const set = (o: Partial<QuestionDraft>) => {
    onSaid(null);
    setD((x) => ({ ...x, ...o }));
  };
  const made = questionBody(d, types, was);
  const why = "why" in made ? made.why : null;
  const ok = "changed" in made && made.changed && !busy;
  const touched = tried || JSON.stringify(d) !== JSON.stringify(questionDraft(types, was));
  const rest = !!restLabel && scope === "rest";

  const go = (change: QuestionChange, gone = false) =>
    run(async () => {
      const r = await tryIt(() => saveQuestion(host, id, change, rest, lead));
      if (r.ok) return onSaved(gone, "dates" in r ? r.dates : undefined);
      const on = "eventId" in r ? r.eventId : undefined;
      onSaid(on ? { text: `${r.message} No date was changed.`, link: on !== id ? `/${host}/events/${on}/edit` : undefined } : { text: r.message });
    });
  const save = () => {
    if (busy) return;
    if (!ok || !("changed" in made)) return setTried(true);
    onSaid(null);
    go({ id: qid, act: was ? "edit" : "add", set: made.set, more: made.more });
  };
  const drop = () => {
    if (busy) return;
    onSaid(null);
    if (arm.click()) go({ id: qid, act: fixed ? "stop" : "remove" }, true);
  };
  const end = fixed ? "Stop asking" : "Remove";

  return (
    <form
      className={ev.form}
      aria-label={was ? `Edit ${was.ask}` : "New question"}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className={ev.field}>
        <label htmlFor={`${fid}-ask`} className={ev.label}>
          Question
        </label>
        <input
          ref={fixed ? undefined : first}
          id={`${fid}-ask`}
          className={ev.input}
          value={d.ask}
          onChange={(e) => set({ ask: e.target.value })}
          maxLength={ASK_MAX}
          disabled={fixed}
          aria-describedby={`${fid}-line`}
          autoComplete="off"
        />
      </div>
      <div role="group" aria-label="Kind of answer" className={styles.pills}>
        {QUESTION_KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={d.kind === k} disabled={fixed} className={styles.pill} onClick={() => set({ kind: k })}>
            {KIND_LABELS[k]}
          </button>
        ))}
      </div>
      {d.kind === "choice" && (
        <div className={ev.field}>
          {fixed && <span className={styles.wrap}>{was!.choices?.join(", ")}</span>}
          <label htmlFor={`${fid}-choices`} className={ev.label}>
            {fixed ? "More choices, one a line" : "Choices, one a line"}
          </label>
          <textarea
            id={`${fid}-choices`}
            rows={3}
            className={`${ev.input} ${ev.area}`}
            value={d.choices}
            onChange={(e) => set({ choices: e.target.value })}
            maxLength={10 * (CHOICE_MAX + 1)}
          />
        </div>
      )}
      <div className={ev.btns}>
        <label className={ev.check}>
          <input ref={fixed ? first : undefined} type="checkbox" checked={d.must} onChange={(e) => set({ must: e.target.checked })} />
          Must answer
        </label>
        {picksTickets(types, d.skip, was) &&
          types.map((x) => (
            <label key={x.id} className={ev.check}>
              <input
                type="checkbox"
                checked={!d.skip.includes(x.id)}
                onChange={(e) => set({ skip: e.target.checked ? d.skip.filter((s) => s !== x.id) : [...d.skip, x.id] })}
              />
              Ask with {x.name}
            </label>
          ))}
      </div>
      <p id={`${fid}-line`} className={styles.line}>
        {fixed ? "Someone has answered this, so its words stay." : "No contacts, IDs or payment details."}
      </p>
      {restLabel && (
        <>
          <Choices
            label="Save for"
            value={scope}
            options={[["one", "This date"], ["rest", restLabel]]}
            onPick={(v) => {
              arm.disarm(); // the second click is for the dates it named
              setScope(v);
            }}
          />
          {rest && <span className={home.small}>Later dates keep only the questions listed here, set as they are here.</span>}
        </>
      )}
      {why && touched && (
        <p id={`${fid}-why`} className={styles.warn}>
          {why}
        </p>
      )}
      {said && <Said said={said} />}
      <div className={ev.btns}>
        <button type="submit" aria-disabled={!ok} aria-describedby={why && touched ? `${fid}-why` : undefined} className={`${home.btn} ${home.glass} ${t.go} ${ev.save}`}>
          {was ? "Save" : "Add"}
        </button>
        <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => !busy && onClose()}>
          Not now
        </button>
        {was && (
          <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.remove} ${ev.save}`} onClick={drop}>
            {arm.armed ? `${end}${rest ? " on later dates too" : ""}? Click again` : end}
          </button>
        )}
      </div>
    </form>
  );
}
