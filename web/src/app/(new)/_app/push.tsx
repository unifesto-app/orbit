"use client";

import { useEffect, useRef, useState } from "react";

/** The push comes up once, as its phone comes into view (phone.module.css). Without script, or when less motion is asked
 * for, it's simply there. */
export function Push({ children }: { children: React.ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  const [push, setPush] = useState<"waits" | "comes">("waits");
  useEffect(() => {
    const look = new IntersectionObserver(([e]) => e!.isIntersecting && setPush("comes"), { threshold: 0.5 });
    look.observe(at.current!);
    return () => look.disconnect();
  }, []);
  return (
    <div ref={at} data-push={push}>
      {children}
    </div>
  );
}
