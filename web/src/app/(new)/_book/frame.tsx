"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { Close } from "../_shell/plain";

const Here = () => <Close href={`/event/${useParams<{ slug: string }>().slug}`} label="Back to the event" />;
/** The corner's way back to the event, before the event is read. Its address isn't known while the page is made ahead. */
export const Back = () => (
  <Suspense fallback={<Close href="/" />}>
    <Here />
  </Suspense>
);
