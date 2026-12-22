"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Logo } from "../logo";
import { NavLink } from "./nav-link";
import s from "./shell.module.css";

// The phone menu (take T1, approved 10 Dec 2026): frosted Charcoal over the page, the links large, Get the app at the
// foot. A modal <dialog> gives Esc, the focus trap and an inert page natively; as the page header is inert under it, the
// dialog draws its own header row in the same place, so the circle turns into ✕ where it was.
export function Menu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const shut = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId(); // Home's hero draws a menu too, and Next keeps a page it left in the DOM
  const close = () => dialog.current?.close();

  // Phones only: a window grown past the breakpoint shuts it.
  useEffect(() => {
    const wide = matchMedia("(min-width: 768px)");
    const on = () => wide.matches && dialog.current?.close();
    wide.addEventListener("change", on);
    return () => wide.removeEventListener("change", on);
  }, []);

  return (
    <>
      <button
        type="button"
        className={`button ${s.circle}`}
        aria-label="Menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal();
          shut.current?.focus();
          setOpen(true);
        }}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 9h16M4 15h16" />
        </svg>
      </button>
      <dialog ref={dialog} id={id} className={s.menu} aria-label="Menu" onClose={() => setOpen(false)}>
        <div className={s.header}>
          <Link href="/" aria-label="Orbit home" className={s.mark} onClick={close}>
            <Logo className={s.logo} decorative />
          </Link>
          <button ref={shut} type="button" className={`button ${s.circle}`} aria-label="Close menu" onClick={close}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <nav aria-label="Main" className={s.links}>
          <NavLink href="/explore" onClick={close}>
            Explore
          </NavLink>
          <NavLink href="/for-hosts" onClick={close}>
            For hosts
          </NavLink>
          <NavLink href="/account" prefetch={false} className={s.signIn} onClick={close}>
            Sign in
          </NavLink>
        </nav>
        <div className={s.end}>
          <Link href="/#app" className={`button ${s.wide}`} onClick={close}>
            Get the app
          </Link>
        </div>
      </dialog>
    </>
  );
}
