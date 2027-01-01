"use client";

import Link from "next/link";
import s from "./navbar.module.css";
import { useMe } from "./who";

/** The navbar's last link: Sign in, or the person's initials once they are. Its slot keeps Sign in's width, the circle at
 * its end, so nothing beside it moves. */
export function SignIn({ className }: { className: string }) {
  const mine = useMe();
  return (
    <Link href="/account" prefetch={false} aria-label={mine ? "Your account" : undefined} className={className}>
      Sign in
      {mine && (
        <span className={s.face}>
          {mine.initials ?? (
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="8.5" r="3.5" />
              <path d="M5 19c1-3.5 3.7-5 7-5s6 1.5 7 5" />
            </svg>
          )}
        </span>
      )}
    </Link>
  );
}

/** The menu's: a word either way. */
export function SignInWord({ onClick }: { onClick: () => void }) {
  return (
    <Link href="/account" prefetch={false} onClick={onClick}>
      {useMe() ? "Account" : "Sign in"}
    </Link>
  );
}
