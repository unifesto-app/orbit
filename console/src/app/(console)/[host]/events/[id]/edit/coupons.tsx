"use client";

import {
  couponBody, type CouponDraft, couponPills, couponSeen, couponView, followDraft, fromBox, laterWord, LOCKED_NOW, MAX_COUPONS, sameSeen, startAgain, type TeamCoupon, type TicketType, toBox,
} from "@orbit/contract";
import { useEffect, useId, useRef, useState } from "react";
import { codeOf, couponRow, openCoupon } from "../../../../../../edit";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { useArm } from "../../../venue/arm";
import { removeCoupon, type Said, saveCoupon, startCoupon, stopCoupon } from "../../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

// Coupons (EVENT19, ConsoleCoupons.dc.html): codes the host shares, under Tickets and working as Tickets does: a row each
// with Edit, one form open at a time, each writing at once. One write at a time over the whole section: till it's answered
// nothing else opens, so its refusal always has its form, or shows above the rows. The rules are the contract's couponForm.ts, Event Partner's
// too. `on`: hosts can make them and a ticket has a price. `types`: the priced
// ones. `later`: how many later dates one can go to (null: not known). `locked`: cancelled or ended, the rows alone.
export function Coupons({
  host, id, lead, on, coupons, types, later, locked, now,
}: { host: string; id: string; lead: boolean; on: boolean; coupons: TeamCoupon[] | null; types: TicketType[]; later: number | null; locked: boolean; now: number }) {
  const [picked, setOpen] = useState<string | null>(null); // a coupon's id, or "new"
  const write = useWrite();
  const { busy } = write;
  const [said, setSaid] = useState<{ key: string; text: string } | null>(null);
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
  const list = coupons ?? [];
  // `gone`: the button to go back to won't be there (deleted, or the last one that fits).
  const close = (key: string, gone = false) => {
    setSaid(null);
    setOpen(null);
    if (gone) head.current?.focus({ preventScroll: true });
    else refocus.current = key;
  };
  const start = (key: string) => {
    if (busy) return;
    setSaid(null);
    setOpen(key);
  };
  const open = openCoupon(picked, coupons && list.map((c) => c.id), on && !locked);
  const orphan = said && said.key !== open ? said.text : null;
  const form = (key: string, c?: TeamCoupon) => (
    <CouponForm
      key={key}
      host={host}
      id={id}
      lead={lead}
      c={c}
      types={types}
      later={later}
      now={now}
      write={write}
      said={said?.key === key ? said.text : null}
      onSaid={(text) => setSaid(text === null ? null : { key, text })}
      onClose={() => close(key)}
      onSaved={(gone) => close(key, gone || (!c && list.length + 1 >= MAX_COUPONS))}
    />
  );
  if (!orphan && (!on || (locked && coupons && !list.length))) return null;

  return (
    <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
      <h2 id={hid} ref={head} tabIndex={-1} className={`${home.h2} ${styles.focus}`}>
        Coupons {!locked && <span className={styles.opt}>optional</span>}
      </h2>
      {orphan && (
        <p role="alert" className={styles.warn}>
          <Figs text={orphan} />
        </p>
      )}
      {on && !coupons && (
        <p role="alert" className={styles.line}>
          This didn&apos;t load. Reload to try again.
        </p>
      )}
      {on && list.length > 0 && (
        <div className={styles.list}>
          {list.map((c) => {
            const r = couponRow(c, now);
            return open === c.id ? (
              <div key={c.id} className={styles.ruled}>
                {form(c.id, c)}
              </div>
            ) : (
              <div key={c.id} className={styles.row}>
                <span className={styles.rowText}>
                  <span className={styles.rowTitle}>{r.title}</span>
                  <span className={home.small}>
                    <Figs text={r.line} />
                  </span>
                </span>
                {!locked && (
                  <button ref={mount(c.id)} type="button" aria-label={`Edit ${c.code}`} aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => start(c.id)}>
                    Edit
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {!on || locked || !coupons ? null : open === "new" ? (
        <div className={styles.ruled}>{form("new")}</div>
      ) : (
        list.length < MAX_COUPONS && (
          <button ref={mount("new")} type="button" aria-disabled={busy} className={`${home.btn} ${home.glass} ${t.go} ${t.start} ${ev.save}`} onClick={() => start("new")}>
            Add a coupon
          </button>
        )
      )}
    </section>
  );
}

const KINDS = [["percent", "Percent"], ["amount", "Amount"]] as const;
// A write's refusal in words, or null once it's done: startAgain's shape.
const refused = async (act: () => Promise<Said>) => {
  const r = await tryIt(act);
  return r.ok ? null : r.message;
};

// The board's boxes, each ticket's price after it as it's typed. Once an order was made on it (`locked`) its code and what
// it takes off are fixed, and it's stopped, never deleted. What's read again is followed in render: what was typed stays.
function CouponForm({
  host, id, lead, c, types, later, now, write: { busy, run }, said, onSaid, onClose, onSaved,
}: {
  host: string; id: string; lead: boolean; c?: TeamCoupon; types: TicketType[]; later: number | null; now: number; write: ReturnType<typeof useWrite>; said: string | null;
  onSaid: (text: string | null) => void; onClose: () => void; onSaved: (gone: boolean) => void;
}) {
  const read = couponSeen(types, c);
  const { saved, locked: fixed } = read;
  const [seen, setSeen] = useState(read);
  const [d, setD] = useState<CouponDraft>(saved);
  const [lockedNow, setLockedNow] = useState(false); // while the form was open
  if (!sameSeen(seen, read)) {
    setSeen(read);
    setD(followDraft(d, seen, read));
    if (fixed !== seen.locked) setLockedNow(fixed);
  }
  const [picking, setPicking] = useState(false); // Pick a date, with none in the box yet
  const [toLater, setToLater] = useState(true);
  const [asking, setAsking] = useState(false); // Stop, on the later dates too?
  const [tried, setTried] = useState(false);
  const stopping = useArm();
  const deleting = useArm();
  const fid = useId();
  const first = useRef<HTMLInputElement>(null);
  const ask = useRef<HTMLSpanElement>(null);
  useEffect(() => first.current?.focus(), []);
  useEffect(() => {
    if (asking) ask.current?.focus();
  }, [asking]);

  const set = (o: Partial<CouponDraft>) => {
    onSaid(null);
    setD((x) => ({ ...x, ...o }));
  };
  const dated = picking || d.endsAt !== null;
  const view = couponView(d, types, c);
  const why = view.why ?? (dated && !d.endsAt ? "Pick the day and time it ends." : null);
  const body = why ? null : couponBody(d, types, c, later !== 0 && toLater);
  const ok = !!body && !busy;
  const line = [lockedNow && !said && LOCKED_NOW, view.line].filter(Boolean).join(" ");
  const percent = d.kind === "percent";

  const go = (act: () => Promise<string | null>, gone = false) =>
    run(async () => {
      onSaid(null);
      const no = await act();
      if (no) onSaid(no);
      else onSaved(gone);
    });
  const send = () => refused(() => saveCoupon(host, id, c?.id ?? null, body, lead));
  const save = () => {
    if (busy) return;
    if (!ok) return setTried(true);
    go(send);
  };
  const stop = (rest: boolean) => !busy && go(() => refused(() => stopCoupon(host, id, c!.id, rest, lead)));
  const acts = {
    start: { label: "Start it again", click: () => go(() => startAgain(why, () => body && send(), () => refused(() => startCoupon(host, id, c!.id)))) },
    stop: { label: stopping.armed ? "Stop? Click again" : "Stop coupon", click: () => (later !== 0 ? setAsking(true) : stopping.click() && stop(false)) },
    delete: { label: deleting.armed ? "Delete? Click again" : "Delete", click: () => deleting.click() && go(() => refused(() => removeCoupon(host, id, c!.id)), true) },
  };

  return (
    <form
      className={ev.form}
      aria-label={c ? `Edit ${c.code}` : "New coupon"}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {c && fixed && (
        <p className={home.small}>
          <Figs text={couponRow(c, now).line} />
        </p>
      )}
      <div className={styles.codeRow}>
        <div className={ev.field}>
          <label htmlFor={`${fid}-code`} className={ev.label}>
            Code
          </label>
          <input
            ref={fixed ? undefined : first}
            id={`${fid}-code`}
            className={ev.input}
            value={d.code}
            onChange={(e) => set({ code: codeOf(e.target.value) })}
            maxLength={20}
            disabled={fixed}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div role="group" aria-label="What it takes off" className={styles.pills}>
          {KINDS.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={d.kind === k} disabled={fixed} className={styles.pill} onClick={() => k !== d.kind && set({ kind: k, off: k === saved.kind ? saved.off : "" })}>
              {label}
            </button>
          ))}
        </div>
        <div className={ev.field}>
          <label htmlFor={`${fid}-off`} className={ev.label}>
            {percent ? "Percent off" : "Rupees off"}
          </label>
          <input
            id={`${fid}-off`}
            className={ev.input}
            value={d.off}
            onChange={(e) => set({ off: e.target.value.replace(/\D/g, "") })}
            maxLength={percent ? 3 : 6}
            inputMode="numeric"
            placeholder={percent ? "20" : "100"}
            disabled={fixed}
            autoComplete="off"
          />
        </div>
      </div>
      <div role="group" aria-label="Tickets it works on" aria-describedby={`${fid}-line`}>
        {view.rows.map((x) => (
          <label key={x.id} className={`${ev.check} ${styles.priced}`}>
            <input type="checkbox" checked={x.on} onChange={() => set({ skip: x.on ? [...d.skip, x.id] : d.skip.filter((s) => s !== x.id) })} />
            <span>{x.name}</span>
            {x.on && x.math !== x.price && (
              <span className={styles.line}>
                <Figs text={x.math} show />
              </span>
            )}
            <span className={styles.price}>
              <Figs text={x.price} show />
            </span>
          </label>
        ))}
        {/* Always here, so its words are announced when they come */}
        <p id={`${fid}-line`} role="status" className={`${styles.line} ${styles.after}`}>
          {line && <Figs text={line} show />}
        </p>
      </div>
      <div className={ev.grid}>
        <div className={ev.field}>
          <label htmlFor={`${fid}-uses`} className={ev.label}>
            How many tickets
          </label>
          <input
            ref={fixed ? first : undefined}
            id={`${fid}-uses`}
            className={ev.input}
            value={d.uses}
            onChange={(e) => set({ uses: e.target.value.replace(/\D/g, "") })}
            maxLength={6}
            inputMode="numeric"
            placeholder="No limit"
            autoComplete="off"
          />
        </div>
        <div className={ev.field}>
          <label htmlFor={`${fid}-ends`} className={ev.label}>
            Ends
          </label>
          <select
            id={`${fid}-ends`}
            className={ev.input}
            value={dated ? "date" : "sales"}
            onChange={(e) => {
              const pick = e.target.value === "date";
              setPicking(pick);
              set({ endsAt: pick ? saved.endsAt : null });
            }}
          >
            <option value="sales">With ticket sales</option>
            <option value="date">Pick a date</option>
          </select>
        </div>
        {dated && (
          <div className={ev.field}>
            <label htmlFor={`${fid}-at`} className={ev.label}>
              Ends at
            </label>
            <input
              id={`${fid}-at`}
              type="datetime-local"
              className={ev.input}
              value={toBox(d.endsAt ?? undefined)}
              onChange={(e) => {
                const at = Date.parse(fromBox(e.target.value) ?? "");
                setPicking(true); // cleared, it's still a date to pick
                set({ endsAt: at ? new Date(at).toISOString() : null }); // written as the API writes it
              }}
            />
          </div>
        )}
      </div>
      {!c && later !== 0 && (
        <label className={ev.check}>
          <input type="checkbox" checked={toLater} onChange={(e) => setToLater(e.target.checked)} />
          <span>
            <Figs text={`${laterWord(later)} too`} />
          </span>
          <span className={styles.line}>Each counts its own</span>
        </label>
      )}
      {tried && why && why !== view.line && (
        <p id={`${fid}-why`} className={styles.warn}>
          {why}
        </p>
      )}
      {said && (
        <p role="alert" className={styles.warn}>
          <Figs text={said} show />
        </p>
      )}
      {stopping.armed && <p className={home.small}>{KEEPS}</p>}
      {asking && c ? (
        <div className={styles.sure}>
          <span ref={ask} tabIndex={-1} className={`${styles.rowText} ${styles.focus}`}>
            <span>
              <Figs text={`Stop ${c.code} on ${laterWord(later).replace("The", "the")} too?`} />
            </span>
            <span className={home.small}>{KEEPS}</span>
          </span>
          <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => stop(false)}>
            Only this date
          </button>
          <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => stop(true)}>
            Later dates too
          </button>
          <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => {
              if (busy) return;
              setAsking(false);
              first.current?.focus(); // this button goes with the prompt
            }}
          >
            Not now
          </button>
        </div>
      ) : (
        <div className={ev.btns}>
          <button type="submit" aria-disabled={!ok} aria-describedby={tried && why && why !== view.line ? `${fid}-why` : undefined} className={`${home.btn} ${home.glass} ${t.go} ${ev.save}`}>
            {c ? "Save" : "Add"}
          </button>
          <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => !busy && onClose()}>
            Not now
          </button>
          {couponPills(c ?? null, later).map((k, i) => (
            <button key={k} type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save} ${i ? "" : ev.remove}`} onClick={() => !busy && acts[k].click()}>
              {acts[k].label}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

const KEEPS = "Anyone already paying keeps their price.";
