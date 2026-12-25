// Hide amounts (pattern 33): a switch on Money that hides every ₹ amount in the Console, for this browser. An attribute on
// <html>, set before the first paint by a script in the root layout, picks which of an amount's two forms shows
// (figs.tsx draws both, globals.css picks), so no page waits for it or knows of it.
const KEY = "console.hideAmounts";
const ATTR = "data-hide-amounts";
// Runs in <head>; other tabs follow the switch too.
export const HIDE_SCRIPT = `(function(){function f(){try{document.documentElement.toggleAttribute("${ATTR}",localStorage.getItem("${KEY}")==="1")}catch(e){}}f();addEventListener("storage",f)})()`;

export const amountsHidden = () => document.documentElement.hasAttribute(ATTR);
export function hideAmounts(on: boolean) {
  document.documentElement.toggleAttribute(ATTR, on);
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {} // no storage: hidden until the page is loaded again
}
export function onAmounts(changed: () => void) {
  const o = new MutationObserver(changed);
  o.observe(document.documentElement, { attributeFilter: [ATTR] });
  return () => o.disconnect();
}
