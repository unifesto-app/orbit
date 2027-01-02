import { type Answer, ANSWER_MAX, MAX_NAME, TEAM_NAME_MAX } from "@orbit/contract";
import glass from "../_shell/glass.module.css";
import s from "./book.module.css";
import { answerTo, type Asked, choicesOf, withAnswer } from "./names";

const BOX = `${glass.blur} ${glass.paint} ${glass.clear} ${s.box}`;

/** A field in its glass. */
export const Box = ({ className = "", ...input }: React.ComponentProps<"input">) => (
  <span className={`${BOX} ${className}`}>
    <input autoComplete="off" {...input} />
  </span>
);

/** A name for each of the others, where a fest asks: the host sees them, and the ticket prints them. */
export const Names = ({ count, typed, off, onType }: { count: number; typed: string[]; off: boolean; onType: (to: string[]) => void }) => (
  <section data-ask="names">
    <h2 className={s.head}>Their names</h2>
    <ul role="list" aria-describedby="names-note" className={s.names}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <span aria-hidden="true">{i + 2}</span>
          <Box
            aria-label={`Person ${i + 2}’s name`}
            placeholder="Name"
            value={typed[i] ?? ""}
            onChange={(e) => onType(Array.from({ length: Math.max(typed.length, i + 1) }, (_, k) => (k === i ? e.target.value : (typed[k] ?? ""))))}
            maxLength={MAX_NAME}
            required
            readOnly={off}
          />
        </li>
      ))}
    </ul>
    <p id="names-note" className={s.small}>
      The host sees these names. They’re deleted 30 days after the event.
    </p>
  </section>
);

/** What a hackathon's team is called. */
export const Team = ({ typed, off, onType }: { typed: string; off: boolean; onType: (to: string) => void }) => (
  <section data-ask="team">
    <h2 className={s.head}>Your team</h2>
    <div className={s.asks}>
      <label>
        <span className={s.ask}>
          <b>Team name</b>
        </span>
        <Box value={typed} onChange={(e) => onType(e.target.value)} maxLength={TEAM_NAME_MAX} required readOnly={off} />
      </label>
    </div>
  </section>
);

/** What the host asks of the picked type: a field, or its choices as pills, where the picked one again clears it. */
export const Asks = ({ host, asked, told, off, onTell }: { host: string; asked: Asked[]; told: Answer[]; off: boolean; onTell: (to: (all: Answer[]) => Answer[]) => void }) => (
  <section>
    <h2 className={s.head}>From the host</h2>
    <div className={s.asks} aria-describedby="asks-note" role="group" aria-label={`${host}’s questions`}>
      {asked.map((q) => (
        <Ask key={q.id} q={q} answer={answerTo(q, told)} off={off} onChange={(to) => onTell((all) => withAnswer(all, q, to))} />
      ))}
      <p id="asks-note" className={s.small}>
        Only {host}’s team sees this. Deleted 30 days after the event.
      </p>
    </div>
  </section>
);

function Ask({ q, answer, off, onChange }: { q: Asked; answer: string; off: boolean; onChange: (to: string) => void }) {
  const choices = choicesOf(q);
  const head = (
    <span id={`ask-${q.id}`} className={s.ask}>
      <b>{q.ask}</b>{" "}
      {!q.must ? <span>Optional</span> : choices && !answer && <span className={s.now}>Pick one</span>}
    </span>
  );
  if (!choices)
    return (
      <label data-ask={q.id}>
        {head}
        <Box value={answer} onChange={(e) => onChange(e.target.value)} maxLength={ANSWER_MAX} required={q.must} readOnly={off} />
      </label>
    );
  return (
    <div role="radiogroup" aria-labelledby={`ask-${q.id}`} aria-required={q.must} data-ask={q.id}>
      {head}
      <div className={s.choices}>
        {choices.map((c) => (
          <label key={c} className={`${glass.btn} ${c === answer ? glass.bright : glass.clear} ${s.choice}`}>
            {/* All on click: one picked before the page woke up is checked already, so it never changes again */}
            <input type="radio" className="sr-only" name={q.id} checked={c === answer} onChange={() => {}} onClick={() => onChange(c === answer ? "" : c)} disabled={off} />
            {q.kind === "yesno" ? (c === "yes" ? "Yes" : "No") : c}
          </label>
        ))}
      </div>
    </div>
  );
}
