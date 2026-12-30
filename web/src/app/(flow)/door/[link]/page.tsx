import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { tell } from "../../../../account";
import { apiFetch, type Result } from "../../../../session";
import { now } from "../../../(home)/event/[slug]/event";
import s from "../../event/[slug]/book/book.module.css";
import { readDoor } from "./ask.ts";
import { DOWN, GONE } from "./door.ts";
import { Door, Shut } from "./view";

// What a walk-in's phone opens from the Door's QR, heyorbit.in/door/<link> (EVENT15; the Event Partner canvas's Take 28,
// 30 Dec 2026): what it is and what it costs, before signing in, then Pay, or Get ticket on a free one. Loading it only
// reads: the first order takes the QR, and one is made only on a tap (view.tsx). Whoever has the link can take it, so
// it's treated as a claim link: out of search, out of the logs, and to the API only in a body. proxy.ts renews a session
// that needs it and lets a signed-out visitor in.

export const metadata: Metadata = { title: "Pay at the door", robots: { index: false, follow: false }, referrer: "strict-origin-when-cross-origin" };

export default function DoorScreen({ params }: PageProps<"/door/[link]">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <DoorPage params={params} />
    </Suspense>
  );
}

const call = async <T,>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T> | null> => {
  const r = await tell<T>(method, path, body);
  return r === "out" ? null : r;
};

async function DoorPage({ params }: { params: PageProps<"/door/[link]">["params"] }) {
  const { link } = await params;
  await connection();
  const v = await readDoor(call, (path, body) => apiFetch("POST", path, { body }), link, now());
  if (!v || v === "gone") return <Shut link={link} shut={v ? GONE : DOWN} />;
  return <Door key={v.me?.id ?? "out"} link={link} v={v} />;
}
