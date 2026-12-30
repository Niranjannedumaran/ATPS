import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { STAR_MAX, normalizeStars } from '@/lib/domain/customerRatings';

interface StarRatingProps {
  value?: number;
  /** Interactive picker when true; otherwise read-only display. */
  editable?: boolean;
  onChange?: (value: number) => void;
  size?: 'xs' | 'sm' | 'md';
  /** Show "3/5" or "Unrated" text next to the stars. */
  showValue?: boolean;
  allowClear?: boolean;
  className?: string;
}

const SIZE_CLASS: Record<NonNullable<StarRatingProps['size']>, string> = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-5 h-5',
};

/**
 * 1–5 star display/picker. Clicking the current value again clears it to 0
 * (unrated) when `allowClear` is set.
 */
export const StarRating: React.FC<StarRatingProps> = ({
  value,
  editable = false,
  onChange,
  size = 'sm',
  showValue = false,
  allowClear = true,
  className,
}) => {
  const current = normalizeStars(value);
  const [hover, setHover] = useState(0);
  const shown = editable && hover > 0 ? hover : current;

  const handleClick = (star: number) => {
    if (!editable || !onChange) return;
    if (allowClear && star === current) onChange(0);
    else onChange(star);
  };

  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span
        className="inline-flex items-center gap-0.5"
        onMouseLeave={() => editable && setHover(0)}
        role={editable ? 'radiogroup' : 'img'}
        aria-label={`${current} of ${STAR_MAX} stars`}
      >
        {Array.from({ length: STAR_MAX }, (_, i) => i + 1).map((star) => {
          const active = star <= shown;
          const icon = (
            <Star
              className={cn(
                SIZE_CLASS[size],
                active ? 'fill-amber-400 text-amber-500' : 'fill-transparent text-slate-300',
                editable && 'transition-transform duration-100 group-hover:scale-110'
              )}
              strokeWidth={1.75}
            />
          );
          if (!editable) {
            return (
              <span key={star} aria-hidden>
                {icon}
              </span>
            );
          }
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={current === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              title={`${star} / ${STAR_MAX}`}
              onClick={() => handleClick(star)}
              onMouseEnter={() => setHover(star)}
              onFocus={() => setHover(star)}
              onBlur={() => setHover(0)}
              className="group p-0 border-0 bg-transparent cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
            >
              {icon}
            </button>
          );
        })}
      </span>
      {showValue && (
        <span className="text-[11px] font-medium tabular-nums text-ink-secondary whitespace-nowrap">
          {current > 0 ? `${current}/${STAR_MAX}` : 'Unrated'}
        </span>
      )}
    </span>
  );
};
