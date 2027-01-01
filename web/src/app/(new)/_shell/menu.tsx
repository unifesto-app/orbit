"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import glass from "./glass.module.css";
import { CloseIcon } from "./icons";
import s from "./menu.module.css";
import { NavLink } from "./nav-link";
import bar from "./navbar.module.css";
import { Opal } from "./opal";
import { SignInWord } from "./sign-in";

// The phone's menu: the whole window in Indigo, its words large. A modal <dialog> gives Esc, the focus trap and an inert
// page natively, and draws the navbar's own row again in the same place, so Menu turns into ✕ where it was.
export function Menu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const shut = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const close = () => dialog.current?.close();

  // Shut when the page is left with it open (the browser's Back): Next keeps the page, and it would come back stuck
  useLayoutEffect(() => {
    const el = dialog.current;
    return () => el?.close();
  }, []);

  // Phones only: a window grown past them shuts it
  useEffect(() => {
    const wide = matchMedia("(width >= 700px)");
    const on = () => wide.matches && dialog.current?.close();
    wide.addEventListener("change", on);
    return () => wide.removeEventListener("change", on);
  }, []);

  return (
    <>
      <button
        type="button"
        className={`${bar.icon} ${bar.more} ${glass.blur}`}
        aria-label="Menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal();
          shut.current?.focus();
          setOpen(true);
        }}
      />
      <dialog ref={dialog} id={id} className={s.menu} aria-label="Menu" onClose={() => setOpen(false)}>
        <div className={s.head}>
          <Link href="/" aria-label="Orbit, home" className={s.mark} onClick={close}>
            <Opal tone="white" size="s" />
            <span data-tap="" className={bar.tap} />
          </Link>
          <button ref={shut} type="button" className={`${bar.icon} ${bar.shut} ${s.shut} ${glass.paint} ${glass.clear}`} aria-label="Close menu" onClick={close}>
            <CloseIcon />
          </button>
        </div>
        <nav aria-label="Main" className={s.links}>
          <NavLink href="/explore" onClick={close}>
            Explore
          </NavLink>
          <NavLink href="/for-hosts" onClick={close}>
            For hosts
          </NavLink>
          <SignInWord onClick={close} />
          <Link href="/careers" onClick={close}>
            Careers
          </Link>
        </nav>
        <div className={s.foot}>
          <Link href="/#app" className={`${glass.btn} ${glass.ink}`} onClick={close}>
            Get the app
          </Link>
        </div>
      </dialog>
    </>
  );
}
