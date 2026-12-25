// Simple Search Console and Analytics marks for the client boxes.
type Props = { size?: number; className?: string };

export function GscLogo({ size = 30, className }: Props) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className ?? "flex-none"}>
      <rect x="2" y="3" width="20" height="16" rx="3" fill="#fff" />
      <rect x="2" y="3" width="20" height="4" rx="2" fill="#bdc1c6" />
      <rect x="5" y="13" width="2.5" height="4" fill="#34a853" />
      <rect x="9" y="10" width="2.5" height="7" fill="#fbbc04" />
      <circle cx="16" cy="13" r="4.2" fill="none" stroke="#4285f4" strokeWidth="2.2" />
      <path d="M19 16l3.5 4" stroke="#4285f4" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function GaLogo({ size = 30, className }: Props) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className ?? "flex-none"}>
      <rect x="15" y="2" width="6" height="20" rx="3" fill="#f9ab00" />
      <rect x="9" y="9" width="6" height="13" rx="3" fill="#e37400" />
      <circle cx="6" cy="19" r="3" fill="#e37400" />
    </svg>
  );
}
