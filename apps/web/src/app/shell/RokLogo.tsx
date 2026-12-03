/** The Rok mascot: a chunky lime rook with cyan eyes. Decorative unless given a `title`. */
export function RokLogo({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 60 66"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path
        d="M10 6 h9 v7 h7 v-7 h8 v7 h7 v-7 h9 v16 l-5 5 v24 l6 6 v7 h-48 v-7 l6 -6 v-24 l-5 -5 z"
        fill="#b8ff3c"
        stroke="#0b0520"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <rect x="18" y="30" width="24" height="12" rx="6" fill="#0b0520" />
      <circle cx="25" cy="36" r="3" fill="#3ce0ff" />
      <circle cx="35" cy="36" r="3" fill="#3ce0ff" />
      <path d="M15 58 h30" stroke="#0b0520" strokeWidth="4" strokeLinecap="round" opacity="0.35" />
    </svg>
  );
}
