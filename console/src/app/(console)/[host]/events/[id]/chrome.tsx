"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";

// The event's header and tabs, on every tab but Edit (WEB19), which draws its own header and has no tabs.
export function NotOnEdit({ children }: { children: ReactNode }) {
  return useSelectedLayoutSegment() === "edit" ? null : children;
}
