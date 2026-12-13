"use client";

export function UfuqLogo({
  size = 32,
  showWordmark = true,
  compact = false,
}: {
  size?: number;
  showWordmark?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ufuq-amber" x1="4" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fbbf24" />
            <stop offset="0.55" stopColor="#f59e0b" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <rect
          x="1.5"
          y="1.5"
          width="37"
          height="37"
          rx="10"
          fill="#0b1019"
          stroke="url(#ufuq-amber)"
          strokeWidth="1.5"
        />
        {/* Orbital horizon arc */}
        <path
          d="M7 23.5C11.5 16.5 16 14 20 14C24 14 28.5 16.5 33 23.5"
          stroke="url(#ufuq-amber)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Cinema horizon line */}
        <line
          x1="6.5"
          y1="25.5"
          x2="33.5"
          y2="25.5"
          stroke="#e2e8f0"
          strokeOpacity="0.85"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        {/* Aperture core */}
        <circle cx="20" cy="20.2" r="2.6" fill="#f59e0b" />
        {/* Telemetry ticks */}
        <path
          d="M11 30H16M24 30H29"
          stroke="#22d3ee"
          strokeOpacity="0.75"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className="text-base font-bold tracking-tight text-white">
            أُفُق
            <span className="mr-1.5 text-[11px] font-mono font-semibold tracking-widest text-amber-400">
              UFUQ
            </span>
          </span>
          {!compact && (
            <span className="mt-0.5 text-[10px] text-slate-400 font-medium">
              محرك المحاكاة والإنتاج السينمائي
            </span>
          )}
        </div>
      )}
    </div>
  );
}
