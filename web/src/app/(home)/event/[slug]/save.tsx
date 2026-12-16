"use client";

import { createContext, use } from "react";
import { Icon } from "../../../icons";
import { useToggle } from "../../../toggle";
import { savedNow, setSaved } from "./actions";

// The star beside Share, filled once saved (toggle.ts: when it asks, and signed out). The page draws it twice, by the
// status on a phone and beside Book on a desktop (plan F51 W24), so Saves holds the one state both read: one ask, and
// a tap on either shows on both.
const Saved = createContext<ReturnType<typeof useToggle> | null>(null);

export function Saves({ eventId, children }: { eventId: string; children: React.ReactNode }) {
  return <Saved value={useToggle(eventId, savedNow, setSaved)}>{children}</Saved>;
}

export function Save({ className, errorClassName }: { className: string; errorClassName: string }) {
  const { on, ready, error, tap } = use(Saved)!;
  return (
    <>
      <button type="button" className={className} aria-label="Save" aria-pressed={on} disabled={!ready} onClick={tap}>
        <Icon name="star" filled={on} />
      </button>
      {error && (
        <p role="alert" className={errorClassName}>
          {error}
        </p>
      )}
    </>
  );
}
