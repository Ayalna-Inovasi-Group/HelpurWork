export default function BrandMark({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="none">
      <path d="M4.5 27V17.5a11.5 11.5 0 0 1 23 0V27" stroke="currentColor" strokeWidth="1.6" opacity="0.35" strokeLinecap="round" />
      <path d="M16 8.2a7.6 7.6 0 0 1 7.6 7.6H8.4A7.6 7.6 0 0 1 16 8.2Z" fill="#E8C9CF" />
      <rect x="8.4" y="18.2" width="15.2" height="2.4" rx="1.2" fill="#A25524" />
      <rect x="8.4" y="22.6" width="10" height="2.4" rx="1.2" fill="currentColor" opacity="0.75" />
    </svg>
  );
}
