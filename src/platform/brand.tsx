import { useId } from 'react';

/** The Panocraft mark: an orb with a compass needle — explore every angle. */
export function PanocraftMark({ size = 34, className }: { size?: number; className?: string }) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Panocraft"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={gradientId} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#49efcb" />
          <stop offset="0.55" stopColor="#27c4e8" />
          <stop offset="1" stopColor="#6d8bff" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="14" fill="#08192b" />
      <rect x="1" y="1" width="46" height="46" rx="14" fill="none" stroke="#ffffff" strokeOpacity="0.14" />
      <circle cx="24" cy="24" r="13.2" fill="none" stroke={`url(#${gradientId})`} strokeWidth="2.6" />
      <ellipse cx="24" cy="24" rx="6.2" ry="13.2" fill="none" stroke="#f6f3ea" strokeOpacity="0.55" strokeWidth="1.8" />
      <path d="M4.5 24h39" stroke="#f6f3ea" strokeOpacity="0.35" strokeWidth="1.7" />
      <path d="M31.8 16.2 27.2 27.2 16.2 31.8 20.8 20.8Z" fill="#f6f3ea" stroke="#08192b" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="2.1" fill={`url(#${gradientId})`} />
      <circle cx="38.6" cy="9.6" r="2.4" fill="#ffc857" />
    </svg>
  );
}

export function PanocraftLogo({ tone = 'dark', subtitle = '360° PLATFORM' }: { tone?: 'dark' | 'light'; subtitle?: string }) {
  return (
    <span className={`pc-logo pc-logo-${tone}`}>
      <PanocraftMark size={36} />
      <span className="pc-logo-copy">
        <span className="pc-logo-name">Panocraft</span>
        <span className="pc-logo-sub">{subtitle}</span>
      </span>
    </span>
  );
}
