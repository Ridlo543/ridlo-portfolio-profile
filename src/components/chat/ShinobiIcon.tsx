// The shinobi that used to run above the name, now the still icon of the portfolio assistant.
export function ShinobiIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="2 4 37 32" className={className} aria-hidden="true" focusable="false">
      <path d="M20 23 C14 21, 9 24, 3 20 C6 25, 11 27, 19 26 Z" fill="var(--app-accent)" />
      <path d="M19 35 C19 27, 21 24, 26 24 C31 24, 33 27, 33 35 Z" fill="var(--app-text)" />
      <rect x="19.5" y="22.5" width="13" height="4" rx="2" fill="var(--app-accent)" />
      <rect x="15" y="6" width="22" height="18" rx="8.5" fill="var(--app-text)" />
      <rect x="14.5" y="10.3" width="23" height="3.6" rx="1.8" fill="var(--app-accent)" />
      <rect x="18.5" y="14.8" width="16" height="5.8" rx="2.8" fill="var(--app-surface)" />
      <ellipse cx="23.2" cy="17.7" rx="1.5" ry="1.9" fill="var(--app-text)" />
      <ellipse cx="29.8" cy="17.7" rx="1.5" ry="1.9" fill="var(--app-text)" />
    </svg>
  );
}
