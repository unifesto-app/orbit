import { useId } from "react";

// The logo, Take 4 "from the dress" (owner, 9 Dec 2026), from docs/context/artifacts/orbit-wordmark/logo/orbit-logo-take4.svg.
// Its viewBox is cropped to the letters (the file pads 300 units a side); the halo spills past it, so overflow stays
// visible. Ids are per drawing, as the header and footer both draw it. Its hex values are the art's own.

// The body's ramp, Pearl through Iris to Ink, and each letter's own light spot on it.
const BODY = [[0.0, "#f5eee0"], [0.1, "#efe8e1"], [0.2, "#ded7e3"], [0.3, "#c5bee7"], [0.4, "#aa9fde"], [0.5, "#8e7ecf"], [0.6, "#655996"], [0.7, "#453b69"], [0.8, "#372f55"], [0.9, "#2d2647"], [1.0, "#2a2342"]] as const;
const LETTERS = [
  { cx: 0.412, cy: 0.4, fx: 0.27, fy: 0.24, d: "M820.0 362.7C820.0 162.4 636.4 0.0 410.0 0.0C183.6 0.0 0.0 162.4 0.0 362.7C0.0 563.0 183.6 725.4 410.0 725.4C636.4 725.4 820.0 563.0 820.0 362.7Z" },
  { cx: 0.4, cy: 0.401, fx: 0.24, fy: 0.243, d: "M1359.1 687.4L1359.1 625.2C1359.1 544.6 1214.0 521.6 1218.6 457.1C1223.2 397.2 1331.4 383.4 1435.1 376.5C1515.6 369.6 1547.9 337.4 1547.9 263.7L1547.9 47.2C1547.9 33.3 1536.5 21.9 1522.6 21.9L1006.8 21.9C927.9 21.9 864.0 85.8 864.0 164.7L864.0 687.4C864.0 701.4 875.3 712.7 889.3 712.7L1333.7 712.7C1347.7 712.7 1359.1 701.4 1359.1 687.4Z" },
  { cx: 0.408, cy: 0.4, fx: 0.261, fy: 0.24, d: "M2361.1 420.3C2359.8 258.4 2228.2 127.8 2066.3 127.8L1995.0 127.8C1984.8 127.8 1976.5 119.6 1976.5 109.4L1976.5 35.7C1976.5 20.5 1964.2 8.1 1948.9 8.1L1619.6 8.1C1604.4 8.1 1592.0 20.5 1592.0 35.7L1592.0 687.4C1592.0 702.6 1604.4 715.0 1619.6 715.0L2066.3 715.0C2229.1 715.0 2361.1 583.0 2361.1 420.3Z" },
  { cx: 0.445, cy: 0.4, fx: 0.356, fy: 0.24, d: "M2745.8 107.1C2745.8 55.0 2669.5 12.7 2575.4 12.7C2481.3 12.7 2405.0 55.0 2405.0 107.1C2405.0 159.2 2481.3 201.5 2575.4 201.5C2669.5 201.5 2745.8 159.2 2745.8 107.1Z" },
  { cx: 0.4, cy: 0.436, fx: 0.24, fy: 0.335, d: "M2725.1 678.2L2725.1 282.1C2725.1 244.0 2694.1 213.0 2656.0 213.0L2476.4 213.0C2438.2 213.0 2407.3 244.0 2407.3 282.1L2407.3 678.2C2407.3 697.2 2422.8 712.7 2441.8 712.7L2690.5 712.7C2709.6 712.7 2725.1 697.2 2725.1 678.2Z" },
  { cx: 0.4, cy: 0.415, fx: 0.24, fy: 0.28, d: "M3381.8 685.1L3381.8 473.2C3380.3 465.9 3375.5 459.7 3368.7 456.5L3283.2 415.6C3272.6 410.6 3272.6 395.4 3283.2 390.4L3342.5 362.0C3364.3 351.6 3379.0 330.8 3381.8 307.1L3381.8 173.9C3381.8 161.2 3371.5 150.9 3358.8 150.9L3172.2 150.9C3164.6 150.9 3158.4 144.7 3158.4 137.0L3158.4 40.3C3158.4 25.1 3146.1 12.7 3130.8 12.7L2817.6 12.7C2802.4 12.7 2790.0 25.1 2790.0 40.3L2790.0 620.6C2790.0 671.5 2831.2 712.7 2882.1 712.7L3354.1 712.7C3369.4 712.7 3381.8 700.3 3381.8 685.1Z" },
];
const IRIS = "#8e7ecf"; // the halo
const LILAC = "#beb6e8"; // the rim light

export function Logo({ className, decorative }: { className?: string; decorative?: boolean }) {
  const id = useId();
  const label = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": "Orbit" };
  return (
    <svg {...label} viewBox="0 0 3381.8 725.4" className={className} overflow="visible">
      <defs>
        {LETTERS.map(({ cx, cy, fx, fy }, i) => (
          <radialGradient key={i} id={`${id}b${i}`} cx={cx} cy={cy} r="0.78" fx={fx} fy={fy}>
            {BODY.map(([at, colour]) => (
              <stop key={at} offset={at} stopColor={colour} />
            ))}
          </radialGradient>
        ))}
        <filter id={`${id}r`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation="36" result="b" />
          <feOffset in="b" dx="-40" dy="-40" result="o" />
          <feComposite in="SourceAlpha" in2="o" operator="out" result="e" />
          <feGaussianBlur in="e" stdDeviation="12" result="e2" />
          <feFlood floodColor={LILAC} floodOpacity="0.55" />
          <feComposite in2="e2" operator="in" result="c" />
          <feComposite in="c" in2="SourceAlpha" operator="in" result="rim" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="rim" />
          </feMerge>
        </filter>
        <filter id={`${id}h`} x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="90" />
        </filter>
      </defs>
      <g filter={`url(#${id}h)`} opacity="0.28" fill={IRIS}>
        {LETTERS.map(({ d }, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      {LETTERS.map(({ d }, i) => (
        <path key={i} d={d} fill={`url(#${id}b${i})`} filter={`url(#${id}r)`} />
      ))}
    </svg>
  );
}
