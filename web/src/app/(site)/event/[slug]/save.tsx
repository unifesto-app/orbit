"use client";

import { Icon } from "../../../icons";
import { useToggle } from "../../../toggle";
import { savedNow, setSaved } from "./actions";

// The star beside Share, filled once saved (toggle.ts: when it asks, and signed out).
export function Save({ eventId, className, errorClassName }: { eventId: string; className: string; errorClassName: string }) {
  const { on, ready, error, tap } = useToggle(eventId, savedNow, setSaved);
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
