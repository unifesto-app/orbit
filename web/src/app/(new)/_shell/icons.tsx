// The navbar's line icons, as drawn. Sizes are the drawing's pixels, in rem by the CSS that holds them.
const line = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const SearchIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="1.8" className={className}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </svg>
);

export const MenuIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="1.8" className={className}>
    <path d="M4 8h16M4 16h16" />
  </svg>
);

export const CloseIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="1.8" className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const DownIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="2.2" className={className}>
    <path d="m7 10 5 5 5-5" />
  </svg>
);
