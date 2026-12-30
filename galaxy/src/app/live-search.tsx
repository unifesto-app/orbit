"use client";

import { type FormEvent, type InputHTMLAttributes, startTransition, useEffect, useEffectEvent, useRef } from "react";

// A search box that searches as you type (owner, 3 Dec 2026: "replace all search buttons with live search"): its form
// is sent a moment after the last key, once what's typed is valid (minLength), so no Search button. The form decides
// where it goes: a next/form address for searches that may ride in it, a Server Action for phones and emails, which
// never do. `onEmpty`: what clearing the box does instead of sending an empty search (the Users list comes back).
const PAUSE = 400; // ms: a search per pause in typing, not per key (each search may be written to the audit log)

export function LiveSearch({ onEmpty, ...input }: InputHTMLAttributes<HTMLInputElement> & { onEmpty?: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Leaving the page (or Next hiding it) drops a search still waiting to go.
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <input
      {...input}
      type="search"
      // Enter sends the form now: the search waiting for the pause would only send it again.
      onKeyDown={(e) => e.key === "Enter" && clearTimeout(timer.current)}
      onChange={(e) => {
        const box = e.currentTarget;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          if (!box.value.trim() && onEmpty) onEmpty();
          else if (box.checkValidity()) box.form?.requestSubmit();
        }, PAUSE);
      }}
    />
  );
}

// onSubmit for a form whose action is a Server Action from useActionState. React resets a form's fields when its action
// finishes, which would throw away what was typed while the search ran; sent from here, in a transition, it doesn't.
// Keep action={…} on the form as well, so before hydration it still posts, and nothing typed goes in an address.
export const sendKeeping = (send: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  startTransition(() => send(f));
};

// The other half of sendKeeping: a ref for the form, emptied once for each answer that `clears` it (the change was made),
// and not again when Next shows a kept page, which runs effects anew and would drop what was typed since.
export function useCleared<S>(state: S, clears: (s: S) => unknown) {
  const form = useRef<HTMLFormElement>(null);
  const told = useRef(state);
  const clear = useEffectEvent(() => clears(state) && form.current?.reset());
  useEffect(() => {
    if (told.current === state) return;
    told.current = state;
    clear();
  }, [state]);
  return form;
}
