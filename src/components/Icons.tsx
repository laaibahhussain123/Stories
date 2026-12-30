/** Small inline icons. Speaker = hear something. Microphone = you are recording. */
type P = { size?: number; className?: string };
const base = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const SpeakerIcon = ({ size = 22, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M11 5 6 9H3v6h3l5 4V5z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>
);
export const MicIcon = ({ size = 22, className }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </svg>
);
export const StopIcon = ({ size = 22, className }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </svg>
);
export const PlayIcon = ({ size = 22, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M7 5v14l11-7z" fill="currentColor" />
  </svg>
);
export const BookmarkIcon = ({ size = 22, className, filled }: P & { filled?: boolean }) => (
  <svg {...base(size)} className={className}>
    <path d="M6 4h12v17l-6-4-6 4z" fill={filled ? "currentColor" : "none"} />
  </svg>
);
export const StarIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z" fill="currentColor" />
  </svg>
);
export const TrashIcon = ({ size = 20, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </svg>
);
export const BackIcon = ({ size = 20, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m15 5-7 7 7 7" />
  </svg>
);
export const ForwardIcon = ({ size = 20, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m9 5 7 7-7 7" />
  </svg>
);
export const CloseIcon = ({ size = 20, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const CheckIcon = ({ size = 20, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m5 12 5 5 9-10" />
  </svg>
);

/** Small themed illustration for each story theme. */
export function ThemeIcon({ theme, size = 28 }: { theme: string; size?: number }) {
  const b = base(size);
  switch (theme) {
    case "mystery":
      return (<svg {...b}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 6 6" /></svg>);
    case "funny":
      return (<svg {...b}><circle cx="12" cy="12" r="9" /><path d="M8 14a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01" /></svg>);
    case "kindness":
      return (<svg {...b}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.600-7 10-7 10z" /></svg>);
    default:
      return (<svg {...b}><path d="M12 3v18M5 8l7-5 7 5M5 16l7 5 7-5" /></svg>);
  }
}
