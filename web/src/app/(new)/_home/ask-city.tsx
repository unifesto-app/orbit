"use client";

import { useAskCity } from "../../city";

/** Home's one question about where they are (city.tsx). On Home itself, so no other page ever asks, and coming to Home
 * from another page does. */
export function AskCity() {
  useAskCity();
  return null;
}
