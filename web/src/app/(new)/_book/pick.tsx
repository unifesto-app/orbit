import { formatPrice } from "@orbit/contract";
import s from "./book.module.css";
import type { Tier } from "./tiers";

/** The ticket types, in the host's own order: one a booking. A type that can't be picked stays listed, dimmed, with why. Real
 * radios, so arrow keys and screen readers work as on any. */
export function Pick({ title, tiers, picked, off, onPick }: { title: string | null; tiers: Tier[]; picked?: string; off: boolean; onPick: (id: string) => void }) {
  return (
    <section data-ask="pick">
      {title && <h2 className={s.head}>{title}</h2>}
      <div role="radiogroup" aria-label="Which ticket" className={s.types} data-first={title ? undefined : ""}>
        {tiers.map((t) => (
          <label key={t.id} className={s.type} data-off={t.off ? "" : undefined} data-held={t.held ? "" : undefined}>
            <input type="radio" name="ticket" value={t.id} checked={t.id === picked} disabled={t.off || off} autoComplete="off" onChange={() => onPick(t.id)} className="sr-only" />
            <i className={s.dot} />
            <span className={s.kind}>
              {t.name}
              {t.note && <span>{t.note}</span>}
            </span>
            <span className={s.price}>{formatPrice(t.pricePaise)}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
