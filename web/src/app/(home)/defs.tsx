import { depth } from "@orbit/tokens";

// The four lit symbols on the indigo ramp (Take 3 board, approved 10 Dec 2026), once per page. Draw one with
// <svg viewBox="0 0 100 110"><use href={`#${lit.heart}`} /></svg>. Ids start "lit-" so they never meet brand.tsx's Defs.
export const lit = { heart: "lit-heart", star: "lit-star", spark: "lit-spark", pearl: "lit-pearl" } as const;

const SHADOW = "#090811"; // the art's own: the soft shadow under each symbol

export function LitDefs() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        <radialGradient id="lit-body" cx=".4" cy=".36" r=".72" fx=".3" fy=".24">
          {depth.symbolIndigo.map(([at, colour]) => (
            <stop key={at} offset={at} stopColor={colour} />
          ))}
        </radialGradient>
        <filter id="lit-soft" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <symbol id={lit.heart} viewBox="0 0 100 110">
          <ellipse cx="50" cy="102" rx="30" ry="4" fill={SHADOW} filter="url(#lit-soft)" />
          <path d="M50 90 C22 70 6 54 6 34 C6 19 17 9 31 9 C40 9 46 14 50 21 C54 14 60 9 69 9 C83 9 94 19 94 34 C94 54 78 70 50 90Z" fill="url(#lit-body)" />
        </symbol>
        <symbol id={lit.star} viewBox="0 0 100 110">
          <ellipse cx="50" cy="102" rx="30" ry="4" fill={SHADOW} filter="url(#lit-soft)" />
          <polygon points="50,8 61.8,37.8 93.7,39.8 69,60.2 77,91.2 50,74 23,91.2 31,60.2 6.3,39.8 38.2,37.8" fill="url(#lit-body)" stroke="url(#lit-body)" strokeWidth="8" strokeLinejoin="round" />
        </symbol>
        <symbol id={lit.spark} viewBox="0 0 100 110">
          <ellipse cx="50" cy="102" rx="22" ry="3.5" fill={SHADOW} filter="url(#lit-soft)" />
          <path d="M50 6 C53 36 64 47 94 50 C64 53 53 64 50 94 C47 64 36 53 6 50 C36 47 47 36 50 6Z" fill="url(#lit-body)" />
        </symbol>
        <symbol id={lit.pearl} viewBox="0 0 100 110">
          <ellipse cx="50" cy="100" rx="26" ry="4" fill={SHADOW} filter="url(#lit-soft)" />
          <circle cx="50" cy="52" r="36" fill="url(#lit-body)" />
        </symbol>
      </defs>
    </svg>
  );
}
