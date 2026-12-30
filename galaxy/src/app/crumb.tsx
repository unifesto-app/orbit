"use client";

import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from "react";

// The name of the record a detail page shows, for the header's breadcrumb. The page hands over what it has already read:
// those reads are written to the audit log, so the breadcrumb makes none of its own.
const Name = createContext<string | null>(null);
const SetName = createContext<(name: string | null) => void>(() => {});

export const useCrumb = () => useContext(Name);

// The state lives here and not in Shell, so a new name redraws the breadcrumb alone.
export function CrumbProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState<string | null>(null);
  return (
    <SetName value={setName}>
      <Name value={name}>{children}</Name>
    </SetName>
  );
}

// Drawn by PageHeader. Next keeps the page you left mounted but hidden (Activity), which runs a layout effect's cleanup.
export function Crumb({ name }: { name: string }) {
  const setName = useContext(SetName);
  useLayoutEffect(() => {
    setName(name);
    return () => setName(null);
  }, [name, setName]);
  return null;
}
