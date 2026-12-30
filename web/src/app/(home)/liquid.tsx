import liquidPhone1x from "./hero-liquid-phone-1x.webp";
import liquidPhone from "./hero-liquid-phone.webp";
import liquid1x from "./hero-liquid-1x.webp";
import liquid from "./hero-liquid.webp";

/** The liquid glass, art-directed for phones, below the fold; the caller's class places and masks it (the hero's Blank). */
export function Liquid({ className }: { className: string }) {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={`${liquidPhone1x.src} 390w, ${liquidPhone.src} 780w`} sizes="100vw" />
      <img
        className={className}
        srcSet={`${liquid1x.src} 1440w, ${liquid.src} 2880w`}
        src={liquid.src}
        sizes="100vw"
        loading="lazy"
        alt=""
        width={liquid.width}
        height={liquid.height}
        fetchPriority="low"
        decoding="async"
      />
    </picture>
  );
}
