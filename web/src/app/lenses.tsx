"use client";

import { useEffect } from "react";
import { lens } from "./lens.ts";

const GLASS = ".lq, .button";
const SVG = "http://www.w3.org/2000/svg";

// The lens on the liquid glass (WEB60): one SVG displacement filter per glass size, handed to each glass as --lens, which
// its backdrop-filter in globals.css reads. Chromium only: it is the one engine that draws an SVG filter in a
// backdrop-filter. Safari, Firefox and any page before this runs show the frosted glass from the CSS alone.
export function Lenses() {
  useEffect(() => {
    const ua = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData;
    if (!ua?.brands.some((b) => b.brand === "Chromium")) return;

    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position: absolute; width: 0; height: 0";
    const defs = svg.appendChild(document.createElementNS(SVG, "defs"));
    document.body.append(svg);
    // ponytail: filters are kept once made; a page has a handful of glass sizes.
    const made = new Set<string>();

    const fit = (el: HTMLElement, w: number, h: number) => {
      if (!w || !h) return; // hidden
      const style = getComputedStyle(el);
      const corner = style.borderTopLeftRadius; // 999px for a pill, 50% for a circle
      const r = Math.round(Math.min(corner.endsWith("%") ? (parseFloat(corner) / 100) * Math.min(w, h) : parseFloat(corner), w / 2, h / 2));
      if (!r) return; // square corners: nothing to bend
      const sq = /squircle|superellipse\(2\)/.test(style.getPropertyValue("corner-top-left-shape"));
      const id = `lens-${w}-${h}-${r}${sq ? "-sq" : ""}`;
      if (!made.has(id)) {
        made.add(id);
        defs.append(filter(id, w, h, r, sq));
      }
      el.style.setProperty("--lens", `url(#${id})`);
    };

    // Glass in a Suspense boundary can be on the page before React hydrates it, and a style set on it then is a
    // hydration mismatch. React marks each node it owns with its own key, so wait for that and look again.
    const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
    const later = new Set<Element>();
    let timer = 0;
    const retry = () => {
      timer = 0;
      for (const el of later) {
        sizes.unobserve(el);
        if (el.isConnected) sizes.observe(el); // observing again reports its size again
      }
      later.clear();
    };
    const sizes = new ResizeObserver((entries) => {
      for (const { target, borderBoxSize } of entries) {
        if (!hydrated(target)) {
          later.add(target);
          timer ||= window.setTimeout(retry, 250);
        } else fit(target as HTMLElement, Math.round(borderBoxSize[0]!.inlineSize), Math.round(borderBoxSize[0]!.blockSize));
      }
    });
    const watch = (node: Node, on: boolean) => {
      if (!(node instanceof Element)) return;
      for (const el of node.matches(GLASS) ? [node, ...node.querySelectorAll(GLASS)] : node.querySelectorAll(GLASS)) {
        if (on) sizes.observe(el);
        else sizes.unobserve(el);
      }
    };
    watch(document.body, true);
    const added = new MutationObserver((records) => {
      for (const { addedNodes, removedNodes } of records) {
        removedNodes.forEach((n) => watch(n, false));
        addedNodes.forEach((n) => watch(n, true));
      }
    });
    added.observe(document.body, { childList: true, subtree: true });

    return () => {
      clearTimeout(timer);
      added.disconnect();
      sizes.disconnect();
      svg.remove();
    };
  }, []);
  return null;
}

// The generator's filter: the map as an image the size of the glass, and the backdrop displaced by its red and green.
function filter(id: string, w: number, h: number, r: number, sq: boolean): SVGFilterElement {
  const { rgba, scale } = lens(w, h, r, sq);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  const box = { x: "0", y: "0", width: String(w), height: String(h) };
  const f = make("filter", { id, ...box, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" });
  f.append(
    make("feImage", { href: canvas.toDataURL(), ...box, preserveAspectRatio: "none", result: "map" }),
    make("feDisplacementMap", { in: "SourceGraphic", in2: "map", scale: scale.toFixed(1), xChannelSelector: "R", yChannelSelector: "G" }),
  );
  return f as SVGFilterElement;
}

function make(tag: string, attrs: Record<string, string>): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
