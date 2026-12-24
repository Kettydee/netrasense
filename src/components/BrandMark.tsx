/** The NetraSense eye: brass brackets framing a blue iris. */
export function BrandMark({ className = "size-11" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      fill="none"
      role="img"
      aria-label="NetraSense"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="brand-brass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F6D365" />
          <stop offset="100%" stopColor="#C58A27" />
        </linearGradient>
        <linearGradient id="brand-iris" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="50%" stopColor="#0369A1" />
          <stop offset="100%" stopColor="#075985" />
        </linearGradient>
      </defs>

      <path
        d="M 12 30 V 16 A 4 4 0 0 1 16 12 H 30"
        stroke="url(#brand-brass)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M 88 30 V 16 A 4 4 0 0 0 84 12 H 70"
        stroke="url(#brand-brass)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M 12 70 V 84 A 4 4 0 0 0 16 88 H 30"
        stroke="url(#brand-brass)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M 88 70 V 84 A 4 4 0 0 1 84 88 H 70"
        stroke="url(#brand-brass)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />

      <ellipse
        cx="50"
        cy="50"
        rx="42"
        ry="29"
        stroke="url(#brand-brass)"
        strokeWidth="3"
        fill="none"
        opacity="0.85"
      />
      <path
        d="M 14 50 Q 50 18 86 50 Q 50 82 14 50 Z"
        fill="url(#brand-iris)"
        stroke="#0284C7"
        strokeWidth="2"
      />
      <circle cx="50" cy="50" r="18" fill="none" stroke="url(#brand-brass)" strokeWidth="3" />
      <circle cx="50" cy="50" r="13" fill="#032B44" />
      <circle cx="55" cy="45" r="4.5" fill="#FFFFFF" />
    </svg>
  );
}
