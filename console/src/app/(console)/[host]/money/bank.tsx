"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { type BankFields, bankForm, type BankKind } from "../../../../money";
import { Figs } from "../figs";
import home from "../home.module.css";
import { setAccount } from "./actions";
import styles from "./money.module.css";

// Where you get paid, and the bank form opened in its place (Event Partner's Bank.dc.html: the same fields, checks and
// words). `held`: why it can't be added or changed now and from when (EVENT27), in place of the button. A block's Add bank account or Replace opens it from the hero (OpenBank). The numbers stay in this form's
// state and go only to setAccount; done, the page reads again and the row reads Checking.

const OPEN = "orbit:bank";
const EMPTY: BankFields = { holder: "", account: "", again: "", ifsc: "", upi: "" };
const FAILED = "Couldn't save. Try again.";

export function OpenBank({ label }: { label: string }) {
  return (
    <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} onClick={() => window.dispatchEvent(new Event(OPEN))}>
      {label}
    </button>
  );
}

export function Bank({ host, line, state, act, replacing, held }: { host: string; line: string; state: string; act: string; replacing: string | null; held: string | null }) {
  const [open, setOpen] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const actBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  // Focus follows the form: onto its heading when it opens (which scrolls it into view), back onto Add or Replace once
  // it closes, saved or cancelled.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) head.current?.focus();
    else if (wasOpen.current) actBtn.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const close = () => setOpen(false);

  return (
    <section className={home.list}>
      <h2 className={`${home.h2} ${home.listHead}`}>Where you get paid</h2>
      {open && !held ? (
        <Form host={host} replacing={replacing} head={head} onClose={close} />
      ) : (
        <>
          <div className={styles.acct}>
            <span className={styles.payoutText}>
              <span className={styles.title}>
                <Figs text={line} />
              </span>
              <span className={home.small}>
                <Figs text={state} />
              </span>
            </span>
            {!held && (
              <button ref={actBtn} type="button" className={`${home.btn} ${home.glass}`} onClick={() => setOpen(true)}>
                {act}
              </button>
            )}
          </div>
          {held && (
            <span className={home.small}>
              <Figs text={held} />
            </span>
          )}
          <span className={`${home.small} ${styles.under}`}>Orbit pays by bank transfer and sends you the UTR.</span>
        </>
      )}
    </section>
  );
}

function Form({
  host, replacing, head, onClose,
}: { host: string; replacing: string | null; head: React.RefObject<HTMLHeadingElement | null>; onClose: () => void }) {
  const [kind, setKind] = useState<BankKind>("bank");
  const [f, setF] = useState<BankFields>(EMPTY);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const id = useId();
  const v = bankForm(kind, f, !!replacing);
  const set = (k: keyof BankFields) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    setF((x) => ({ ...x, [k]: e.target.value }));
  };
  const field = (label: string, k: keyof BankFields, mode: "text" | "numeric" | "email", placeholder: string, caps = "off") => (
    <div key={k} className={styles.frow}>
      <label htmlFor={`${id}-${k}`} className={styles.flabel}>
        {label}
      </label>
      <input
        id={`${id}-${k}`}
        className={styles.finput}
        value={f[k]}
        onChange={set(k)}
        inputMode={mode}
        autoComplete="off"
        autoCapitalize={caps}
        spellCheck={false}
        placeholder={placeholder}
      />
    </div>
  );

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.ok) return;
    setError("");
    start(async () => {
      let r;
      try {
        r = await setAccount(host, v.input);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false as const, message: FAILED };
      }
      if (r.ok) onClose();
      else setError(r.message);
    });
  };

  const says = error || v.says;
  return (
    <form className={styles.form} onSubmit={send}>
      <h3 ref={head} tabIndex={-1} className={styles.formHead}>
        {replacing ? "Replace bank account" : "Add bank account"}
      </h3>
      {replacing && (
        <span className={home.small}>
          <Figs text={`Replacing ${replacing}`} />
        </span>
      )}
      <div role="group" aria-label="Pay to" className={styles.kinds}>
        {(
          [
            ["bank", "Bank account"],
            ["upi", "UPI ID"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => (setError(""), setKind(k))}>
            {label}
          </button>
        ))}
      </div>
      <div className={styles.fields}>
        {kind === "upi"
          ? [field("UPI ID", "upi", "email", "name@okaxis"), field("Holder", "holder", "text", "As the bank has it", "words")]
          : [
              field("Account holder", "holder", "text", "As the bank has it", "words"),
              field("Account number", "account", "numeric", "9 to 18 digits"),
              field("Number again", "again", "numeric", "To be sure"),
              field("IFSC", "ifsc", "text", "HDFC0001234", "characters"),
            ]}
        {kind === "bank" && (
          <div className={styles.frow}>
            <span className={styles.flabel}>Bank</span>
            <span className={v.bank ? undefined : home.dim}>{v.bank ?? "From the IFSC"}</span>
          </div>
        )}
      </div>
      <p role="status" className={error || v.warn ? home.warn : home.small}>
        <Figs text={says} />
      </p>
      <div className={home.btns}>
        <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy || !v.ok}>
          <span>
            <Figs text={v.label} />
          </span>
        </button>
      </div>
    </form>
  );
}
