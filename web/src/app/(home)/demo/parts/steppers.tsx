"use client";

import { useState } from "react";
import { Stepper } from "../../stepper";

/** A stepper that counts, for the states page: it starts at `from`. */
export function Counting({ from, max, label }: { from: number; max: number; label?: string }) {
  const [n, setN] = useState(from);
  return <Stepper value={n} min={0} max={max} onChange={setN} label={label} />;
}
