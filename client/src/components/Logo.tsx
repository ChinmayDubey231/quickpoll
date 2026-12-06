// Reusable logo mark: stepped result bars on the brand orange, with the top
// (leading) bar ending in a dot, the next vote landing. Dark ink rather than
// white keeps it crisp at favicon size (about 6:1 on the orange vs 3:1).
// Decorative: every usage sits beside the "QuickPoll" wordmark, which carries the name.
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="#FF5B1F" />
      <rect x="6" y="6.6" width="10.4" height="3.4" rx="1.7" fill="#170800" />
      <circle cx="20.3" cy="8.3" r="2.5" fill="#170800" />
      <rect x="6" y="12.3" width="8.2" height="3.4" rx="1.7" fill="#170800" />
      <rect x="6" y="18" width="5" height="3.4" rx="1.7" fill="#170800" />
    </svg>
  );
}
