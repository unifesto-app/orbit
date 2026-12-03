"use client";

import { type InputHTMLAttributes, useRef } from "react";

// A search box that searches as you type (owner, 3 Dec 2026: "replace all search buttons with live search"): its form
// is sent a moment after the last key, once what's typed is valid (minLength), so no Search button. The form decides
// where it goes: a next/form address for searches that may ride in it, a Server Action for phones and emails, which
// never do. `onEmpty`: what clearing the box does instead of sending an empty search (the Users list comes back).
const PAUSE = 400; // ms: a search per pause in typing, not per key (each search may be written to the audit log)

export function LiveSearch({ onEmpty, ...input }: InputHTMLAttributes<HTMLInputElement> & { onEmpty?: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <input
      {...input}
      type="search"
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
