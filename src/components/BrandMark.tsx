import { useState } from 'react';
import { safeImageUrl } from '../lib/storefront';

export function MoonStarMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M17.8 4.2A9.8 9.8 0 1 0 23.8 18.7a8.1 8.1 0 0 1-10.3-10.3c0-1.5.4-3 1-4.2Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21.2 5.2l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7Z"
        fill="#A68B5B"
      />
    </svg>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle = 'Lunéa Joias',
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);
  const validSrc = safeImageUrl(src);

  if (!validSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#F3EFE8] via-[#FAF8F4] to-[#EAF3F3] text-[#68645D] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <MoonStarMark className="w-8 h-8 text-[#A68B5B]" />
        <span className="font-serif text-lg tracking-wide text-[#242321]/80">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
}
