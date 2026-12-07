import { depth, palette, role } from "@orbit/tokens";
import { useId } from "react";

// The brand kit's pieces (https://claude.ai/artifact/R9S2HUVQ9q4PAHC9YPPBQ2), drawn inline so nothing is a file to load:
// the wordmark, the symbols' body, the pearl, the 3D type and the one shading they share.

const stops = (ramp: typeof depth.symbol | typeof depth.wordmark) =>
  ramp.map(([at, colour]) => <stop key={at} offset={at} stopColor={colour} />);

// The 3D look: a body lit from the top-left, a raw gloss (never smoothed) and a soft Night shadow. `bevel` is the
// gloss blur: 2.9 for the one line of type (the kit's own value).
function Shade({ id, bevel, drop, blur = drop }: { id: string; bevel: number; drop: number; blur?: number }) {
  return (
    <filter id={id} x="-50%" y="-50%" width="200%" height="220%" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation={bevel} result="height" />
      <feSpecularLighting in="height" surfaceScale="8" specularConstant="1.2" specularExponent="26" lightingColor={palette.stone} result="spec">
        <feDistantLight azimuth={depth.light.azimuth} elevation={depth.light.elevation} />
      </feSpecularLighting>
      <feComposite in="spec" in2="SourceAlpha" operator="in" result="gloss" />
      <feOffset in="SourceAlpha" dy={drop} result="drop" />
      <feGaussianBlur in="drop" stdDeviation={blur} result="dropBlur" />
      <feFlood floodColor={role.shadow} floodOpacity={depth.shadowOpacity} result="ink" />
      <feComposite in="ink" in2="dropBlur" operator="in" result="shadow" />
      <feMerge>
        <feMergeNode in="shadow" />
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="gloss" />
      </feMerge>
    </filter>
  );
}

// Once per page: the symbols' body and the filters, which CSS can point at too (the line of type).
export function Defs() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        <radialGradient id="body" cx="0.36" cy="0.3" r="0.8">
          {stops(depth.symbol)}
        </radialGradient>
        <Shade id="type3d" bevel={2.9} drop={5.6} />
      </defs>
    </svg>
  );
}

// The one line of type in 3D: the wordmark's lighter ramp, clipped to the letters.
export const deepType = `linear-gradient(175deg, ${depth.wordmark.map(([at, colour]) => `${colour} ${at * 100}%`).join(", ")})`;

// The pearl in CSS (the contents list's current section, set as --pearl by the (site) layout): the symbols' body, lit
// from the top-left.
export const pearl = `radial-gradient(circle at 34% 30%, ${depth.symbol.map(([at, colour]) => `${colour} ${at * 100}%`).join(", ")})`;

// ORBIT in 3D, as on the kit's cover (owner, 18 Nov 2026: "for orbit logo, use not nrml one"). The filter is in the
// drawing's own units, so the gloss and shadow scale with the logo. The kit keeps it flat under 48 px; the owner chose 3D.
// Its ids are per drawing, as a page can carry two; `decorative` hides a second one from screen readers.
export function Wordmark({ className, decorative }: { className?: string; decorative?: boolean }) {
  const id = useId();
  const label = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": "Orbit" };
  return (
    <svg {...label} viewBox="36 -742 5431 802" className={className} overflow="visible">
      <defs>
        <radialGradient id={`${id}b`} cx="0.36" cy="0.3" r="0.85">
          {stops(depth.wordmark)}
        </radialGradient>
        <filter id={`${id}f`} x="-10%" y="-40%" width="120%" height="200%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation="42" result="height" />
          <feSpecularLighting in="height" surfaceScale="8" specularConstant="1.2" specularExponent="26" lightingColor={palette.stone} result="spec">
            <feDistantLight azimuth={depth.light.azimuth} elevation={depth.light.elevation} />
          </feSpecularLighting>
          <feComposite in="spec" in2="SourceAlpha" operator="in" result="gloss" />
          <feOffset in="SourceAlpha" dy="67.2" result="drop" />
          <feGaussianBlur in="drop" stdDeviation="58.8" result="dropBlur" />
          <feFlood floodColor={role.shadow} floodOpacity={depth.shadowOpacity} result="ink" />
          <feComposite in="ink" in2="dropBlur" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="gloss" />
          </feMerge>
        </filter>
      </defs>
      <g fill={`url(#${id}b)`} filter={`url(#${id}f)`}>
        <path d="M855 0C1052 0 1185 -149 1185 -341C1185 -536 1054 -682 855 -682H365C167 -682 36 -539 36 -341C36 -148 170 0 365 0ZM786 -300C786 -164 750 -118 668 -118H532C456 -118 422 -165 422 -300V-409C422 -530 453 -565 532 -565H668C755 -565 786 -532 786 -409Z" />
        <path transform="translate(1266,0)" d="M1236 0C1248 0 1254 -8 1254 -16C1254 -21 1252 -28 1247 -32L971 -315C1078 -331 1166 -395 1166 -508C1166 -611 1075 -682 954 -682H80C62 -682 53 -673 53 -656V-27C53 -9 62 0 80 0H423C441 0 450 -9 450 -27V-565H673C736 -565 768 -541 768 -498C768 -455 736 -430 673 -430H536C518 -430 510 -421 510 -404V-373C510 -355 516 -347 527 -336L828 -27C846 -8 869 0 894 0Z" />
        <path transform="translate(2575,0)" d="M913 0C1083 0 1157 -104 1157 -205C1157 -305 1093 -368 1050 -382C1078 -396 1129 -427 1129 -510C1129 -617 1062 -682 930 -682H62C45 -682 36 -673 36 -656V-27C36 -9 45 0 62 0ZM656 -313C731 -313 763 -282 763 -217C763 -153 731 -118 656 -118H421V-565H673C739 -565 760 -538 760 -498C760 -458 739 -430 673 -430H510C493 -430 484 -421 484 -404V-339C484 -322 493 -313 510 -313Z" />
        <path transform="translate(3820,0)" d="M429 0C446 0 455 -9 455 -27V-656C455 -673 446 -682 429 -682H84C67 -682 58 -673 58 -656V-27C58 -9 67 0 84 0Z" />
        <path transform="translate(4379,0)" d="M698 0C710 0 716 -4 716 -13V-565H1009C1022 -565 1028 -568 1028 -576V-669C1028 -678 1022 -682 1009 -682H28C15 -682 9 -678 9 -669V-576C9 -568 15 -565 28 -565H320V-13C320 -4 326 0 339 0Z" />
      </g>
    </svg>
  );
}
