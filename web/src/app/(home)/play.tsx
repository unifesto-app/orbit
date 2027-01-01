import s from "./play.module.css";

/** A place's 4:3 tile: its banner, else its name in Resolution on Ink. Explore sizes it with `className` (plan F48 W15). */
export function Tile({ name, banner, className }: { name: string; banner: string | null; className?: string }) {
  const more = className ? ` ${className}` : "";
  return banner ? (
    <span className={`${s.tile}${more}`}>
      {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={banner} alt="" width={400} height={300} loading="lazy" decoding="async" />
    </span>
  ) : (
    <span
      aria-hidden="true"
      className={`${s.tile} ${s.named}${more}`}
      style={{ "--n": Math.max(...name.split(/\s+/).map((w) => w.length)) } as React.CSSProperties}
    >
      <span>{name}</span>
    </span>
  );
}
