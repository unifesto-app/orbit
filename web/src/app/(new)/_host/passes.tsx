"use client";

import { ViewTransition } from "react";

// When a show is over the page asks for itself again (_event/clock.tsx), and what was next takes its place: each row moves up
// and grows into its new size (host-motion, "A date passes"). A browser without view transitions just gets the page.
const MOVE = `::view-transition-group(.passes){animation-duration:380ms;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
::view-transition-old(.passes),::view-transition-new(.passes){animation-duration:240ms}
@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}`;

/** A night that can move up. Only that moves it: not opening the page, nor leaving it. */
export const Passes = ({ children }: { children: React.ReactNode }) => (
  <ViewTransition default="none" update="passes">
    {children}
  </ViewTransition>
);

export const PassesStyle = () => <style href="passes" precedence="default">{MOVE}</style>;
