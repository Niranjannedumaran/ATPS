import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { filterSuggestions, type SuggestionOption } from '@/lib/domain/suggestions';

interface SuggestInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Called when the user picks a suggestion. Falls back to onChange(option.value). */
  onSelect?: (option: SuggestionOption) => void;
  suggestions: SuggestionOption[];
  placeholder?: string;
  className?: string;
  wrapperClassName?: string;
  maxSuggestions?: number;
  /** Show top matches as soon as the field is focused even when empty. */
  showOnFocus?: boolean;
  emptyText?: string;
  title?: string;
  ariaLabel?: string;
  id?: string;
}

/**
 * Lightweight accessible autocomplete input.
 * Keeps free-text entry intact while showing ranked contextual suggestions.
 */
export const SuggestInput: React.FC<SuggestInputProps> = ({
  value,
  onChange,
  onSelect,
  suggestions,
  placeholder,
  className,
  wrapperClassName,
  maxSuggestions = 8,
  showOnFocus = true,
  emptyText = 'No matching suggestions',
  title,
  ariaLabel,
  id,
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const matches = useMemo(
    () => filterSuggestions(suggestions, value, maxSuggestions),
    [suggestions, value, maxSuggestions]
  );

  const shouldShow =
    open && (value.trim().length > 0 || (showOnFocus && suggestions.length > 0));

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value, open]);

  const choose = (option: SuggestionOption) => {
    if (onSelect) onSelect(option);
    else onChange(option.value);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!shouldShow) {
        setOpen(true);
        return;
      }
      e.preventDefault();
      setActiveIndex((i) => (matches.length === 0 ? -1 : (i + 1) % matches.length));
    } else if (e.key === 'ArrowUp') {
      if (!shouldShow) return;
      e.preventDefault();
      setActiveIndex((i) =>
        matches.length === 0 ? -1 : i <= 0 ? matches.length - 1 : i - 1
      );
    } else if (e.key === 'Enter' && shouldShow && activeIndex >= 0 && matches[activeIndex]) {
      e.preventDefault();
      choose(matches[activeIndex]);
    } else if (e.key === 'Escape') {
      if (shouldShow) {
        e.preventDefault();
        e.stopPropagation();
      }
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', wrapperClassName)}>
      <input
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        title={title}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={shouldShow}
        autoComplete="off"
        className={cn(
          'w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20 disabled:opacity-60 disabled:bg-subtle transition-colors',
          className
        )}
      />
      {shouldShow && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto rounded-lg border border-line-strong bg-surface shadow-xl py-1"
        >
          {matches.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-ink-muted">{emptyText}</div>
          ) : (
            matches.map((option, idx) => (
              <button
                key={`${option.value}-${option.id ?? idx}`}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(option)}
                className={cn(
                  'w-full text-left px-3 py-1.5 flex flex-col gap-0.5 cursor-pointer transition-colors',
                  idx === activeIndex ? 'bg-gold-soft/70' : 'hover:bg-subtle'
                )}
              >
                <span className="text-xs font-medium text-ink truncate">
                  {option.label ?? option.value}
                </span>
                {option.hint && (
                  <span className="text-[10.5px] text-ink-muted truncate">{option.hint}</span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
