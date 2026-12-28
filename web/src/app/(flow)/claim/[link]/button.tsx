"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { claim } from "./actions";
import s from "./claim.module.css";

export function ClaimButton({ link, team }: { link: string; team: boolean }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        type="button"
        className={`button ${s.go}`}
        disabled={busy}
        onClick={() =>
          start(async () => {
            setError(undefined);
            const r = await claim(link).catch((e) => {
              unstable_rethrow(e); // Next moves to the page itself
              return { error: "That didn’t go through. Check your connection and try again." };
            });
            setError(r?.error);
          })
        }
      >
        {team ? (busy ? "Joining…" : "Join the team") : busy ? "Claiming…" : "Claim my ticket"}
      </button>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
    </div>
  );
}
