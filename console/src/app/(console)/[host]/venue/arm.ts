"use client";

import { useEffect, useRef, useState } from "react";

// Two clicks for what can't be undone (Archive, Decline, Let go): the first arms it for 3 seconds ("… Click again"); a
// second within 400 ms of the first is the same click (as WEB24's Withdraw). `click` answers true when it should go.
export function useArm() {
  const [armed, setArmed] = useState(false);
  const at = useRef(0);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  const click = () => {
    if (!armed) {
      at.current = Date.now();
      setArmed(true);
      return false;
    }
    if (Date.now() - at.current < 400) return false;
    setArmed(false);
    return true;
  };
  return { armed, click, disarm: () => setArmed(false) };
}
