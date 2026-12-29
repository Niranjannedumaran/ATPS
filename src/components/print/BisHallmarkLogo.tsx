import React from 'react';

interface BisHallmarkLogoProps {
  className?: string;
  showLabel?: boolean;
  /** Kept for compatibility with existing callers; logo renders on clean white card. */
  inverted?: boolean;
}

/**
 * Renders the official BIS Hallmark logo provided by the shop owner.
 * Stored locally in /public/bis-hallmark-logo.png so it always prints sharply offline.
 */
export const BisHallmarkLogo: React.FC<BisHallmarkLogoProps> = ({
  className = 'w-14 h-12',
  showLabel = false,
}) => {
  return (
    <div className="inline-flex flex-col items-center justify-center shrink-0">
      <img
        src="/bis-hallmark-logo.png"
        alt="BIS Hallmark Logo (Bureau of Indian Standards)"
        className={`${className} object-contain`}
      />
      {showLabel && (
        <span className="text-[8px] font-bold tracking-wider uppercase text-slate-600 mt-0.5 leading-none">
          BIS Hallmark (916)
        </span>
      )}
    </div>
  );
};
