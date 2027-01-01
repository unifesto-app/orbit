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

/** Filled once it's saved. */
export const StarIcon = ({ className, filled }: { className?: string; filled?: boolean }) => (
  <svg {...line} strokeWidth="1.8" fill={filled ? "currentColor" : "none"} className={className}>
    <path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" />
  </svg>
);

export const ShareIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="1.8" className={className}>
    <path d="M12 4v11M7.5 8.5 12 4l4.5 4.5" />
    <path d="M6 12.5V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-6.5" />
  </svg>
);

export const MinusIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="1.8" className={className}>
    <path d="M5 12h14" />
  </svg>
);

export const PlusIcon = ({ className }: { className?: string }) => (
  <svg {...line} strokeWidth="1.8" className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/** The host's tick, as a word in the line it ends. */
export const VerifiedIcon = ({ className }: { className?: string }) => (
  <svg role="img" aria-label="Verified" viewBox="0 0 24 24" className={className}>
    <circle cx="12" cy="12" r="10" fill="var(--orbit-accent)" />
    <path d="m7.8 12.3 2.8 2.8 5.6-5.8" fill="none" stroke="var(--orbit-ground)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
