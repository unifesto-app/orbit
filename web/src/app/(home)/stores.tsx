import { STORES } from "../site";
import appStore from "./app-store.svg";
import googlePlay from "./google-play.svg";
import s from "./stores.module.css";

// The official App Store and Google Play badges (W14, 11 Dec 2026), as Apple and Google draw them, 48 tall. Each badge
// is its link, and its words are the link's name. The caller lays the two out. `links` is Orbit's by default; For hosts
// passes a host app's (HOST_STORES, W20).
type Store = (typeof STORES)[number][0];
const BADGES: Record<Store, { src: string; width: number; height: number }> = {
  "App Store": appStore,
  "Google Play": googlePlay,
};

export function Stores({ className, links = STORES }: { className?: string; links?: readonly (readonly [Store, string, string])[] }) {
  return (
    <div className={className}>
      {links.map(([name, label, url]) => {
        const badge = BADGES[name];
        return (
          <a key={name} href={url} target="_blank" rel="noopener noreferrer" className={s.badge}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={badge.src} alt={label} height={48} width={Math.round((badge.width * 48) / badge.height)} />
          </a>
        );
      })}
    </div>
  );
}
