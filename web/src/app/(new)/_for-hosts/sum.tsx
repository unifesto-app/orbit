"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import glass from "../_shell/glass.module.css";
import { caretAt, commas, MOST, type Plan, plans, sells, typed } from "./rules";
import s from "./sum.module.css";

/** What you'd make: how many tickets, at what price, and what comes to you on each of the two fee plans, as you type. A
 * blank being emptied keeps the last sum, and gets its number back once you leave it. */
export function Sum() {
  const [tickets, setTickets] = useState(80);
  const [rupees, setRupees] = useState(1200);
  const [picked, setPicked] = useState<string>(); // pressed: the other steps back
  const both = plans(tickets, rupees);
  const title = useId();
  return (
    <section aria-labelledby={title} className={s.sum}>
      <h2 id={title}>What you’d make</h2>
      <div className={s.say}>
        <p>
          I’ll sell
          <Blank label="How many tickets" n={tickets} ok={(x) => x >= 1} most={MOST.tickets} onChange={setTickets} />
          tickets
        </p>
        <p>
          at
          <Blank label="Your ticket price in rupees" n={rupees} ok={sells} most={MOST.rupees} rupees onChange={setRupees} />
          each
        </p>
      </div>
      {both ? (
        <>
          <ul role="list" className={s.plans} data-picked={both.some((p) => p.plan === picked) ? "" : undefined}>
            {both.map((p) => (
              <li key={p.plan}>
                <button type="button" aria-pressed={p.plan === picked} onClick={() => setPicked(p.plan === picked ? undefined : p.plan)}>
                  <Follows text={p.get} />
                  <span className={s.fee}>
                    {p.buyer}
                    <br />
                    {p.you}
                  </span>
                  <span className={s.each}>Each person pays {p.each}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className={s.small}>
            You start on the first, and can switch in the app. Payments go through Razorpay, and you can ask for your money from 3 days after each event or
            slot ends.
          </p>
        </>
      ) : (
        <div className={s.free}>
          <Follows text="No fee" />
          <p>Free events have no fee, for them or for you.</p>
        </div>
      )}
      <Heard both={both} />
    </section>
  );
}

/** A number in the sentence. Its commas come and go as it's typed, and the caret stays by its digit. */
function Blank({ label, n, ok, most, rupees, onChange }: { label: string; n: number; ok: (n: number) => boolean; most: number; rupees?: boolean; onChange: (n: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number>(null); // how many digits and points stand before it
  const [text, setText] = useState(commas(n));
  const [, again] = useState(0);
  useLayoutEffect(() => {
    if (caret.current === null) return;
    const at = caretAt(text, caret.current);
    caret.current = null;
    input.current?.setSelectionRange(at, at);
  });
  const read = (raw: string) => {
    const now = typed(raw, most, rupees);
    setText(now.text);
    again((x) => x + 1); // drawn even when it comes to the same text (a comma deleted), or the caret would go to the end
    if (now.n !== null && ok(now.n)) onChange(now.n);
  };
  // Typed before the page's script loaded: it's in the field, and nobody heard
  const first = useRef(read);
  useEffect(() => {
    if (input.current!.value !== input.current!.defaultValue) first.current(input.current!.value);
  }, []);
  return (
    <label className={`${glass.paint} ${glass.blur} ${s.blank}`} style={{ "--n": text.length + (rupees ? 1 : 0) } as React.CSSProperties} data-rupees={rupees ? "" : undefined}>
      {rupees && <span aria-hidden="true">₹</span>}
      <input
        ref={input}
        inputMode={rupees ? "decimal" : "numeric"}
        autoComplete="off"
        aria-label={label}
        value={text}
        onChange={(e) => {
          const el = e.target;
          caret.current = el.value.slice(0, el.selectionStart ?? el.value.length).replace(rupees ? /[^\d.]/g : /\D/g, "").length;
          read(el.value);
        }}
        onBlur={() => setText(commas(n))}
      />
    </label>
  );
}

/** A number that changed: the old one leaves upward and the new one comes up after it. */
function Follows({ text }: { text: string }) {
  const [is, setIs] = useState<{ text: string; was?: string }>({ text });
  if (is.text !== text) setIs({ text, was: is.text });
  return (
    <span className={s.get} data-long={text.length > 11 ? "" : undefined}>
      {is.was && (
        <span key={`was ${is.was}`} aria-hidden="true" className={s.was}>
          {is.was}
        </span>
      )}
      <span key={text} className={is.was && s.now}>
        {text}
      </span>
    </span>
  );
}

/** Said aloud once the typing stops, not at every digit. */
function Heard({ both }: { both: Plan[] | null }) {
  const says = both ? `You’d make ${both.map((p) => p.get).join(" or ")}` : "No fee";
  const first = useRef(says);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (says === first.current) return;
    first.current = ""; // from now on every change is said
    const wait = setTimeout(() => setSaid(says), 900);
    return () => clearTimeout(wait);
  }, [says]);
  return (
    <p role="status" className="sr-only">
      {said}
    </p>
  );
}
