import { CODE_MAX, CODE_MIN, codeOf, formatPrice } from "@orbit/contract";
import Link from "next/link";
import glass from "../_shell/glass.module.css";
import { Box } from "./asks";
import s from "./book.module.css";
import { Fresh } from "./moves";
import type { Sum } from "./rules";

/** The sum's button: once it has scrolled by, a phone's bar leads back to it. */
export const PAY = "pay";

/** A coupon's row: the way to add one, its field, or the one that's on. */
export type Coupon = { open: boolean; code: string; said: string | null; busy: boolean; show: () => void; type: (to: string) => void; apply: () => void; remove: () => void };

/** What's paid, in rows that keep their room, so the total and its button stay at one height whatever is picked. `sum` null:
 * none picked. `short`: nothing more can come into it, whatever is picked, so no room is kept. The total's place and its button are its children. */
export function Sums({ name, n, sum, free, rate, coupon, off, short, children }: { name?: string; n: number; sum: Sum | null; free: boolean; rate: { note?: string; words: string } | null; coupon: Coupon | null; off?: boolean; short?: boolean; children: React.ReactNode }) {
  const row = (what: React.ReactNode, amount: React.ReactNode, quiet?: boolean) => (
    <div className={s.row}>
      <span>{what}</span>
      <span className={s.amount} data-quiet={quiet ? "" : undefined}>
        {amount}
      </span>
    </div>
  );
  return (
    <section aria-label="What you pay" className={s.sum}>
      <div className={s.rows} data-short={short ? "" : undefined}>
        {!sum || !name ? (
          <>
            {row("Ticket", "Not picked", true)}
            {rate && row(<>Booking fee{rate.note && <small>{rate.note}</small>}</>, rate.words)}
          </>
        ) : free ? (
          <>
            {row(name, `${n} ${n === 1 ? "ticket" : "tickets"}`)}
            {row("Booking fee", "None", true)}
          </>
        ) : (
          <>
            {row(<>{name}{n > 1 && <small>{n} × {formatPrice(sum.unit)}</small>}</>, formatPrice(sum.full))}
            {sum.off ? (
              <Fresh key={sum.off.code}>{(on) => <Applied on={on} off={sum.off!} remove={coupon?.remove} busy={!!off || !!coupon?.busy} />}</Fresh>
            ) : (
              coupon && <Code c={coupon} off={!!off} />
            )}
            {sum.total === 0
              ? row("Booking fee", "None", true)
              : sum.fee.paise === null
                ? row(<>Booking fee<small>{sum.fee.note}</small></>, "Included")
                : row(<>Booking fee{sum.fee.note && <small>{sum.fee.note} of {formatPrice(sum.full - (sum.off?.paise ?? 0))}</small>}</>, formatPrice(sum.fee.paise))}
          </>
        )}
      </div>
      {children}
    </section>
  );
}

/** The code that's on, what it takes off, and the way to take it off. */
const Applied = ({ on, off, remove, busy }: { on: "" | undefined; off: NonNullable<Sum["off"]>; remove?: () => void; busy: boolean }) => (
  <div data-fresh={on} className={s.row}>
    <span>
      {off.code}
      <small>{off.note}</small>
      {remove && (
        <button type="button" className={`${s.link} ${s.remove}`} aria-label={`Remove ${off.code}`} disabled={busy} onClick={remove}>
          <span>Remove</span>
        </button>
      )}
    </span>
    <span className={s.amount}>− {formatPrice(off.paise)}</span>
  </div>
);

function Code({ c, off }: { c: Coupon; off: boolean }) {
  if (!c.open)
    return (
      <div className={s.coupon} data-off={off ? "" : undefined}>
        <button type="button" className={s.link} disabled={off} onClick={c.show}>
          <span>Add a coupon</span>
        </button>
      </div>
    );
  return (
    <>
      <form
        className={s.code}
        onSubmit={(e) => {
          e.preventDefault();
          if (c.code.length >= CODE_MIN && !off) c.apply();
        }}
      >
        <Box
          data-code=""
          value={c.code}
          onChange={(e) => c.type(codeOf(e.target.value).slice(0, CODE_MAX))}
          aria-label="Coupon code"
          aria-describedby="code-said"
          aria-invalid={!!c.said || undefined}
          autoCapitalize="characters"
          spellCheck={false}
          readOnly={off || c.busy}
        />
        <button type="submit" className={`${glass.btn} ${glass.clear} ${s.apply}`} disabled={off || c.code.length < CODE_MIN} aria-disabled={c.busy || undefined}>
          Apply
        </button>
      </form>
      <p id="code-said" role="alert" className={s.said}>
        {c.said}
      </p>
    </>
  );
}

/** The total, with its button beside it. A new total rolls in. */
export const Total = ({ words, label, children }: { words: string; label: string; children: React.ReactNode }) => (
  <>
    <div id={PAY} className={s.total}>
      <Fresh key={words}>{(on) => <span data-fresh={on}>{words}</span>}</Fresh>
      {children}
    </div>
    <p className={s.label}>{label}</p>
  </>
);

/** The money that went back, or an order nobody here knows the sums of: words where the total was. */
export const Instead = ({ words, children }: { words: string; children?: React.ReactNode }) => (
  <div className={s.total} data-words="">
    <span>{words}</span>
    {children}
  </div>
);

/** What paying agrees to, and who decides a refund: the contract's own line. */
export const Terms = ({ refunds, free }: { refunds: string | null; free: boolean }) => (
  <div className={s.terms}>
    {!free && refunds && <p>{refunds}</p>}
    <p>
      {free ? "By booking you agree to Orbit’s " : "Paid through Razorpay. By paying you agree to Orbit’s "}
      <Link href="/terms">Terms</Link>.
    </p>
  </div>
);
