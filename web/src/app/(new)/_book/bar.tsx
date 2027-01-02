import { useEffect, useState } from "react";
import bar from "../_event/bar.module.css";
import glass from "../_shell/glass.module.css";
import s from "./book.module.css";
import { PAY } from "./sum";

/** On a phone the total is in a bar at the foot of the window until the sum is on screen. It leads down to the sum, and never
 * pays. The footer makes room for it. */
export function Bar({ price, line, label }: { price: string; line: string; label: string }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const row = document.getElementById(PAY);
    if (!row) return;
    const look = new IntersectionObserver((all) => setAway(all.at(-1)!.boundingClientRect.bottom > window.innerHeight + 1 && matchMedia("(width < 700px)").matches), { threshold: [0, 0.25, 0.5, 0.75, 0.9, 1] });
    look.observe(row);
    return () => {
      look.disconnect();
      setAway(false); // Next keeps a page that was left, and its bar would go on making room under the next one's footer
    };
  }, []);
  return (
    <div role="region" aria-label="Order total" className={`${glass.btn} ${bar.bar} ${s.bar}`} data-on={away ? "" : undefined} inert={!away}>
      <p className={bar.words}>
        <span className={bar.top}>
          <span className="num">{price}</span>
        </span>
        <span className={bar.when}>{line}</span>
      </p>
      <button
        type="button"
        className={`${glass.btn} ${glass.bright}`}
        onClick={() => {
          const row = document.getElementById(PAY);
          row?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          // Pay, or why it's off
          (row?.querySelector<HTMLElement>("button:enabled") ?? row?.parentElement?.querySelector<HTMLElement>("[data-why]"))?.focus({ preventScroll: true });
        }}
      >
        {label}
      </button>
    </div>
  );
}
