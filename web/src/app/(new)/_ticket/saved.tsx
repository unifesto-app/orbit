"use client";

import { useEffect, useState } from "react";
import { Mine, Plain } from "../_shell/plain";
import { load } from "./keep";
import s from "./nothing.module.css";
import { nextAt, type Shown } from "./rules";
import { View } from "./view";
import { Blocks } from "./waiting";

/** A ticket kept on this device, without signal. The worker answers a ticket's own address with this page (worker.ts), so
 * which ticket it is comes from there. The clock is this device's, as there's no other to ask. It never loads itself again:
 * the code may be in front of a scanner. */
export function Saved() {
  const [got, setGot] = useState<{ ticket: Shown; signedIn: boolean; now: number } | null>(null);
  useEffect(() => {
    const link = /^\/t\/([A-Za-z0-9_-]{32})$/.exec(location.pathname)?.[1];
    if (!link) return location.replace("/"); // opened by its own address, where there's no ticket
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const show = async () => {
      clearTimeout(timer);
      const now = Date.now();
      const copy = await load(link, now);
      if (!live) return;
      if (!copy) return location.reload(); // its door has closed, or it's been taken away: the browser says there's no signal
      setGot({ ...copy, now });
      const next = nextAt(copy.ticket, now);
      if (next !== null) timer = setTimeout(show, next - now + 50);
    };
    const back = () => document.visibilityState === "visible" && void show();
    void show();
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);
  return (
    <Plain main={s.room} corner={<Mine signedIn={got?.signedIn} />}>
      {got ? <View t={got.ticket} now={got.now} signedIn={got.signedIn} again={() => location.reload()} /> : <Blocks />}
    </Plain>
  );
}
