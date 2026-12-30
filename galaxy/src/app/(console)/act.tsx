"use client";

import { unstable_rethrow } from "next/navigation";
import { createContext, type ReactNode, useActionState, useContext, useEffect, useEffectEvent, useRef, useState } from "react";
import { dropKey, type Keyed, keyFor, keyTarget } from "../../key";
import { REPEAT } from "@orbit/contract";
import { Icon } from "../icons";
import { sendKeeping, useCleared } from "../live-search";
import { ui } from "../ui";
import type { Done } from "./actions";
import styles from "./act.module.css";

// The press is over and its key with it: done now or earlier (a repeat), or refused as keyUsed, one sent already with
// other details.
const spent = (d: Done) => Boolean(d.ok) || d.code === "keyUsed";

// A risky action on its way, and its answer. `onOk` runs once the API has made the change, never on a repeat.
function useAct(action: (prev: Done, form: FormData) => Promise<Done>, onOk: () => void, keyed?: Keyed) {
  const [state, submit, pending] = useActionState(async (prev: Done, f: FormData): Promise<Done> => {
    try {
      const d = await action(prev, f);
      if (keyed && spent(d)) dropKey(keyTarget(keyed, f)); // spent: the next press is a new one
      return d;
    } catch (e) {
      unstable_rethrow(e); // Next's redirect (signed out) and navigation errors pass through
      return { error: "Couldn't reach Orbit. Try again." };
    }
  }, {});
  const ok = useEffectEvent(onOk);
  useEffect(() => {
    if (state.ok && !state.repeat) ok();
  }, [state.ok, state.repeat]);
  return [state, submit, pending] as const;
}

// A detail page's actions, one row under its facts. An Act's form opens under the whole row, so no button moves, and
// opening one closes the others (the browser's own, by the name they share).
const Group = createContext<string | undefined>(undefined);
export function Actions({ children }: { children: ReactNode }) {
  return (
    <Group value="actions">
      <div className={styles.actions}>{children}</div>
    </Group>
  );
}

// One risky action: a button that opens its form, any fields of its own, the reason (which the other side sees) and
// the action itself. It closes once the API has made the change; the API's message shows when it says no. `onDone`
// is for results the page holds itself (People search), which the server's refresh doesn't reach. `keyed` (money
// writes, API28) sends the waiting `key` of what the press is for (key.ts: the payment, or the payout's event or host and
// amount, read from the form at press time), kept in the tab till the API says done (or keyUsed: it went on other
// details), so a press after a lost answer, even after leaving the page and coming back, gets the first one back
// instead of doing it twice. A thrown action (the network dropped, a deploy) is an error like the API's: the key stays.
// A repeat (done earlier, API33) stays open saying so (REPEAT): nothing new was made.
// A refusal keeps what was typed. What spends the key empties the form, and so does a keyed one's `left` changing (the
// page read again): the next press would be a new refund or payout, so its amount is typed anew. Autofill is off for
// the same reason: a browser may put a lost press's amount back on a reload, beside a new key.
export function Act({
  label,
  action,
  hidden,
  who,
  children,
  onDone,
  optional,
  note,
  keyed,
  title,
  confirm = label,
}: {
  label: string;
  action: (prev: Done, form: FormData) => Promise<Done>;
  hidden: Record<string, string>;
  who: string; // who sees the reason, e.g. "They see this"
  children?: ReactNode;
  onDone?: () => void;
  optional?: boolean; // the reason may be left empty, and nobody is emailed (Reports)
  note?: string; // what happens with the reason, when it isn't the email to the feature's holders
  keyed?: Keyed;
  title?: string; // what it acts on, where several buttons say the same: heads the open form and names both buttons
  confirm?: string; // the words on the button that does it, when they say more than the one that opens the form
}) {
  const box = useRef<HTMLDetailsElement>(null);
  const [state, submit, pending] = useAct(
    action,
    () => {
      if (box.current) box.current.open = false;
      onDone?.();
    },
    keyed,
  );
  // Another in its row may have been opened, closing this one, while it was on its way: the answer brings it back. Once
  // for each answer, not again when Next shows a kept page.
  const told = useRef(state);
  useEffect(() => {
    if (told.current === state) return;
    told.current = state;
    if (box.current && (state.error || state.repeat)) box.current.open = true;
  }, [state]);
  const form = useCleared(state, spent);
  const send = keyed
    ? (f: FormData) => {
        f.set("key", keyFor(keyTarget(keyed, f)));
        submit(f);
      }
    : submit;
  // Off while the action is on its way: it can't be called back. Closed from inside, so focus goes back to the button that opened it rather than being lost with the form.
  const notNow = () => {
    if (!box.current) return;
    box.current.open = false;
    box.current.querySelector("summary")?.focus();
  };

  return (
    <details ref={box} className={styles.act} name={useContext(Group)}>
      <summary className={ui.btn} aria-label={title}>{label}</summary>
      <form key={keyed && hidden.left} autoComplete={keyed && "off"} ref={form} action={send} onSubmit={sendKeeping(send)} className={styles.form}>
        {title && <p className={styles.title}>{title}</p>}
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {children}
        <label className={styles.label}>
          {optional ? "Note (optional)" : "Reason"}
          <textarea name="reason" className={styles.reason} required={!optional} minLength={optional ? undefined : 3} maxLength={optional ? 1000 : 500} placeholder={who} />
        </label>
        <p className={`${ui.secondary} ${styles.note}`}>{note ?? (optional ? "Logged." : "Logged, and everyone with this access is emailed.")}</p>
        {state.error && (
          <p role="alert" className={styles.alert}>
            {state.error}
          </p>
        )}
        {state.repeat && (
          <p role="status" className={ui.secondary}>
            {REPEAT}
          </p>
        )}
        <div className={ui.row}>
          <button className={`${ui.btn} ${ui.primary}`} aria-label={title} disabled={pending}>
            {confirm}
          </button>
          <button type="button" className={ui.btnLink} onClick={notNow} disabled={pending}>
            Not now
          </button>
        </div>
      </form>
    </details>
  );
}

// A risky action with more to fill in than fits under its button (Staff's Change roles and Invite): the same form as Act's
// in a side panel, a sheet on a phone. Rendered while it's open, so it opens fresh each time; `onClose` drops it. The
// title and the foot stay put and `children` scroll between them, the reason after them, or in the foot with
// `reasonBelow`. `line` says what the press will do. The browser traps the focus, gives it back and takes Esc.
export function Panel({
  title,
  label,
  action,
  ready,
  line,
  reasonBelow,
  children,
  onClose,
}: {
  title: string;
  label: string;
  action: (prev: Done, form: FormData) => Promise<Done>;
  ready: boolean; // its own fields are filled; the reason is checked here
  line: ReactNode;
  reasonBelow?: boolean;
  children: ReactNode;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const pressed = useRef(false); // the press began on the backdrop: text dragged over the edge to select it closes nothing
  const leaving = useRef(false);
  const [reason, setReason] = useState("");
  const close = () => box.current?.close(); // its close event calls onClose
  const [state, submit, pending] = useAct(action, close);
  // Closed on the way out as well: Next keeps a page left with Back, hidden, and an open one would hold the page over it.
  useEffect(() => {
    const d = box.current;
    leaving.current = false;
    d?.showModal();
    return () => {
      leaving.current = true;
      d?.close();
    };
  }, []);
  const why = (
    <label className={styles.label}>
      Reason
      <textarea name="reason" className={styles.reason} rows={2} required minLength={3} maxLength={500} placeholder="Why this changes" value={reason} onChange={(e) => setReason(e.target.value)} />
    </label>
  );

  return (
    <dialog
      ref={box}
      className={styles.panel}
      aria-label={title}
      onClose={(e) => {
        // A second Esc closes it whatever onCancel says (Chrome): back up while a save is on its way, for its answer.
        if (pending && !leaving.current) e.currentTarget.showModal();
        else if (!e.currentTarget.open) onClose(); // open again already: React's second run of the effect in development
      }}
      onCancel={(e) => {
        if (pending) e.preventDefault(); // on its way: it can't be called back
      }}
      onMouseDown={(e) => {
        pressed.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressed.current && e.target === e.currentTarget && !pending) close();
      }}
    >
      {/* sendKeeping: a refusal keeps what was typed and ticked. */}
      <form action={submit} onSubmit={sendKeeping(submit)}>
        <div className={styles.panelHead}>
          <h2>{title}</h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={close} disabled={pending}>
            <Icon name="close" />
          </button>
        </div>
        <div className={styles.panelBody}>
          {children}
          {!reasonBelow && why}
        </div>
        <div className={styles.panelFoot}>
          {reasonBelow && why}
          <p role="status" className={`${ui.secondary} ${styles.note}`}>
            {line}
          </p>
          {state.error && (
            <p role="alert" className={styles.alert}>
              {state.error}
            </p>
          )}
          <div className={ui.row}>
            <button className={`${ui.btn} ${ui.primary}`} disabled={pending || !ready || reason.trim().length < 3}>
              {label}
            </button>
            <button type="button" className={ui.btnLink} onClick={close} disabled={pending}>
              Not now
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

// An id and a button that copies it. Here, not in ui.tsx: it needs the browser, and ui.tsx is the server's too.
export function Copy({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className={styles.copy}>
      <span className="num">{value}</span>
      <button type="button" aria-label={`Copy ${value}`} onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => setCopied(false))} onBlur={() => setCopied(false)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="8" y="8" width="12" height="12" rx="3" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
        </svg>
      </button>
      <span role="status" className={styles.copied}>
        {copied && "Copied"}
      </span>
    </span>
  );
}

// A page opened at one of its rows (/rooms/[id]#memberId): the rows stream in after the browser and Next have looked for
// it, so it's found again here, once for each address. Draws nothing.
export function ToHash() {
  const been = useRef("");
  useEffect(() => {
    if (been.current === location.hash) return;
    been.current = location.hash;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" });
  }, []);
  return null;
}
