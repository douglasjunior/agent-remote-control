/** The ARC mark: the same drawing as the app icon, as inline SVG so it needs no request. */
export function ArcLogo({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={className}>
      <rect width="512" height="512" rx="112" fill="#090b0c" />
      <path d="M256 406A150 150 0 1 1 406 256" fill="none" stroke="#34c6ba" strokeWidth="56" strokeLinecap="round" />
      <circle cx="362" cy="362" r="40" fill="#f7b83d" />
    </svg>
  );
}
