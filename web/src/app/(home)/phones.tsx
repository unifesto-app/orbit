import { depth, role } from "@orbit/tokens";
import s from "./hero.module.css";

// The hero's two phones (Take 3 and Mobile boards, approved 10 Dec 2026; ported from gen/phones3.py's markup). Each is
// drawn at device size and scaled whole, because clip-path: path() doesn't scale with its box. Decoration only: the
// whole block is aria-hidden, with nothing focusable in it.

// The art's own shades, not tokens: the phone body, its side keys and the Dynamic Island. The shadow is role.shadow.
const BODY = "#0B0A10";
const KEY = "#3A3159";
const SHADOW = role.shadow;
const ISLAND = "#000";
const shades = { "--key": KEY, "--shadow": SHADOW, "--island": ISLAND } as React.CSSProperties;

// Squircles at smoothing 0.6, from docs/context/artifacts/orbit-home/gen/squircle.py: the body is
// squircle(bw - 3.5, bh - 3.5, 62 + 16 - 1.75, x0=1.75, y0=1.75), the screen squircle(w, h, 62). Same as the boards'.
const PRO = {
  w: 402,
  h: 874,
  keys: [[190, 50], [272, 88], [380, 88]],
  keysR: [[300, 140], [560, 70]],
  body: "M310.25 1.75 c42.70 0.00 64.06 0.00 80.37 8.31 a76.25 76.25 0 0 1 33.32 33.32 c8.31 16.31 8.31 37.66 8.31 80.37 L432.25 782.25 c0.00 42.70 0.00 64.06 -8.31 80.37 a76.25 76.25 0 0 1 -33.32 33.32 c-16.31 8.31 -37.66 8.31 -80.37 8.31 L123.75 904.25 c-42.70 0.00 -64.06 0.00 -80.37 -8.31 a76.25 76.25 0 0 1 -33.32 -33.32 c-8.31 -16.31 -8.31 -37.66 -8.31 -80.37 L1.75 123.75 c0.00 -42.70 0.00 -64.06 8.31 -80.37 a76.25 76.25 0 0 1 33.32 -33.32 c16.31 -8.31 37.66 -8.31 80.37 -8.31 Z",
  screen: "M302.80 0.00 c34.72 0.00 52.08 0.00 65.35 6.76 a62.00 62.00 0 0 1 27.09 27.09 c6.76 13.26 6.76 30.62 6.76 65.35 L402.00 774.80 c0.00 34.72 0.00 52.08 -6.76 65.35 a62.00 62.00 0 0 1 -27.09 27.09 c-13.26 6.76 -30.62 6.76 -65.35 6.76 L99.20 874.00 c-34.72 0.00 -52.08 0.00 -65.35 -6.76 a62.00 62.00 0 0 1 -27.09 -27.09 c-6.76 -13.26 -6.76 -30.62 -6.76 -65.35 L0.00 99.20 c0.00 -34.72 0.00 -52.08 6.76 -65.35 a62.00 62.00 0 0 1 27.09 -27.09 c13.26 -6.76 30.62 -6.76 65.35 -6.76 Z",
};
const PRO_MAX = {
  w: 440,
  h: 956,
  keys: [[207, 55], [297, 96], [414, 96]],
  keysR: [[327, 153], [611, 76]],
  body: "M348.25 1.75 c42.70 0.00 64.06 0.00 80.37 8.31 a76.25 76.25 0 0 1 33.32 33.32 c8.31 16.31 8.31 37.66 8.31 80.37 L470.25 864.25 c0.00 42.70 0.00 64.06 -8.31 80.37 a76.25 76.25 0 0 1 -33.32 33.32 c-16.31 8.31 -37.66 8.31 -80.37 8.31 L123.75 986.25 c-42.70 0.00 -64.06 0.00 -80.37 -8.31 a76.25 76.25 0 0 1 -33.32 -33.32 c-8.31 -16.31 -8.31 -37.66 -8.31 -80.37 L1.75 123.75 c0.00 -42.70 0.00 -64.06 8.31 -80.37 a76.25 76.25 0 0 1 33.32 -33.32 c16.31 -8.31 37.66 -8.31 80.37 -8.31 Z",
  screen: "M340.80 0.00 c34.72 0.00 52.08 0.00 65.35 6.76 a62.00 62.00 0 0 1 27.09 27.09 c6.76 13.26 6.76 30.62 6.76 65.35 L440.00 856.80 c0.00 34.72 0.00 52.08 -6.76 65.35 a62.00 62.00 0 0 1 -27.09 27.09 c-13.26 6.76 -30.62 6.76 -65.35 6.76 L99.20 956.00 c-34.72 0.00 -52.08 0.00 -65.35 -6.76 a62.00 62.00 0 0 1 -27.09 -27.09 c-6.76 -13.26 -6.76 -30.62 -6.76 -65.35 L0.00 99.20 c0.00 -34.72 0.00 -52.08 6.76 -65.35 a62.00 62.00 0 0 1 27.09 -27.09 c13.26 -6.76 30.62 -6.76 65.35 -6.76 Z",
};

type Model = typeof PRO;

export function Phones() {
  return (
    <div aria-hidden="true" className={s.phones} style={shades}>
      <svg viewBox="0 0 480 520" className={`${s.lines} ${s.linesDesk}`}>
        <ellipse cx="250" cy="270" rx="270" ry="92" transform="rotate(-18 250 270)" />
        <ellipse cx="240" cy="260" rx="230" ry="70" transform="rotate(38 240 260)" />
      </svg>
      <svg viewBox="0 0 390 460" className={`${s.lines} ${s.linesPhone}`}>
        <ellipse cx="200" cy="236" rx="220" ry="74" transform="rotate(-18 200 236)" />
        <ellipse cx="192" cy="228" rx="188" ry="56" transform="rotate(38 192 228)" />
      </svg>
      <Phone model={PRO} className={s.back}>
        <div className={s.title}>Tonight</div>
        <div className={s.poster}>
          <span className={s.res} style={{ fontSize: "19cqw" }}>laughs</span>
        </div>
        <div className={s.name}>Late Laughs: open mic</div>
        <div className={`${s.meta} ${s.mute}`}>
          <span className="num">Sat · 8 PM</span> · from <span className="num">₹299</span>
        </div>
        <div className={s.heading}>Also tonight</div>
        <Item art="var(--orbit-iris)" name="Acoustic jam" when="9 PM" where="Loft 21" />
        <Item art="var(--orbit-pearl)" name="Board game night" when="7 PM" where="Dice Den" />
        <div className={s.tabs}>
          <span className={s.glass}>
            <span>Home</span>
            <span className={s.mute}>Search</span>
          </span>
          <Orb />
        </div>
      </Phone>
      <Phone model={PRO_MAX} className={s.front}>
        <div className={s.cover}>
          <span className="num" style={{ fontSize: "40cqw", lineHeight: 0.86 }}>48h</span>
        </div>
        <span className={`${s.glass} ${s.backBtn}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </span>
        <div className={s.details}>
          <div>Ship It: 48-hour hackathon</div>
          {/* Board had "Sat 9 Jan · 10 AM · Hall 2, HITEC City": copy names no place and no date that ages (owner, Q11, 10 Dec 2026) */}
          <div className={s.mute} style={{ marginTop: 8 }}>
            <span className="num">Sat · 10 AM</span> · Hall 2
          </div>
          <div className={s.host}>
            <span>
              <span />
              Ship It Club
            </span>
            <span className={`${s.glass} ${s.follow}`}>Follow</span>
          </div>
          <div className={s.mute} style={{ marginTop: 18, lineHeight: 1.5 }}>Teams of up to four. Food, desks and Wi-Fi all weekend.</div>
        </div>
        <div className={`${s.glass} ${s.bar}`}>
          <span style={{ lineHeight: 1.2 }}>
            <b>
              <span className="num">₹499</span>
            </b>
            <span className={s.mute} style={{ fontSize: 13 }}>a person</span>
          </span>
          <span className={s.book}>Book</span>
        </div>
      </Phone>
    </div>
  );
}

function Phone({ model, className, children }: { model: Model; className: string; children: React.ReactNode }) {
  const bw = model.w + 32;
  const bh = model.h + 32;
  return (
    <div className={`${s.phone} ${className}`} style={{ width: bw, height: bh }}>
      {model.keys.map(([top, height]) => <span key={top} className={`${s.key} ${s.keyL}`} style={{ top, height }} />)}
      {model.keysR.map(([top, height]) => <span key={top} className={`${s.key} ${s.keyR}`} style={{ top, height }} />)}
      <svg width={bw} height={bh} className={s.body}>
        <path d={model.body} fill={BODY} stroke="var(--orbit-indigo)" strokeWidth="3.5" />
      </svg>
      <div className={s.screen} style={{ width: model.w, height: model.h, clipPath: `path('${model.screen}')` }}>
        <Status side={(model.w - 126) / 2} />
        <span className={s.island} />
        <span className={s.indicator} />
        {children}
      </div>
    </div>
  );
}

// 9:41 left of the island, signal and battery right of it
function Status({ side }: { side: number }) {
  return (
    <div className={s.status}>
      <span className="num" style={{ width: side }}>9:41</span>
      <span style={{ width: side }}>
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" width="3" height="12" rx="1" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x=".5" y=".5" width="23" height="12" rx="3.5" stroke="currentColor" opacity=".4" />
          <rect x="2" y="2" width="20" height="9" rx="2" fill="currentColor" />
          <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" fill="currentColor" opacity=".4" />
        </svg>
      </span>
    </div>
  );
}

function Item({ art, name, when, where }: { art: string; name: string; when: string; where: string }) {
  return (
    <div className={s.item}>
      <span style={{ background: art }} />
      <span>
        <b>{name}</b>
        <span className={s.mute}>
          <span className="num">{when}</span> · {where}
        </span>
      </span>
    </div>
  );
}

// The lit chat orb, with its own gradient id so it never leans on another component's defs
function Orb() {
  return (
    <svg viewBox="0 0 100 100" width="62" height="62">
      <defs>
        <radialGradient id="hero-orb" cx=".4" cy=".36" r=".72" fx=".3" fy=".24">
          {depth.symbol.map(([at, colour]) => (
            <stop key={at} offset={at} stopColor={colour} />
          ))}
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="url(#hero-orb)" />
    </svg>
  );
}
