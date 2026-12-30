import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface CustomSelectOption {
  value: string;
  label: string;
  dotClass?: string;
}

interface CustomSelectProps {
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  variant?: 'facet' | 'toolbar';
  align?: 'left' | 'right';
  searchable?: boolean;
  className?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Все',
  ariaLabel,
  disabled = false,
  leftIcon,
  variant = 'facet',
  align = 'left',
  searchable,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const showSearch = searchable ?? options.length > 10;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [options, query]);

  // Close when disabled becomes true
  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  // Reset search & initialize highlight when opening/closing
  useEffect(() => {
    if (!open) {
      setQuery('');
      setHighlightedIndex(-1);
      return;
    }
    const currentIdx = options.findIndex((opt) => opt.value === value);
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);

    if (showSearch) {
      window.requestAnimationFrame(() => {
        searchRef.current?.focus();
      });
    }
  }, [open, options, value, showSearch]);

  // Keep highlightedIndex in range when filtering
  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setHighlightedIndex(-1);
    } else if (highlightedIndex >= filteredOptions.length || highlightedIndex < 0) {
      setHighlightedIndex(0);
    }
  }, [filteredOptions.length, highlightedIndex, open]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const container = listRef.current;
    const item = container?.children[highlightedIndex] as HTMLElement | undefined;
    if (item) {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, open]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyNavigation = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        handleSelect(filteredOptions[highlightedIndex].value);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const isFacetActive = variant === 'facet' && !disabled && value !== '';

  const triggerClasses =
    variant === 'toolbar'
      ? `flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none ${
          open
            ? 'border-[#D93829] bg-white text-[#111318] ring-2 ring-[#D93829]/15 dark:border-[#F05243] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:ring-[#F05243]/20'
            : 'border-[#D8DCE3] bg-white text-[#111318] hover:border-[#C5CBD6] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:hover:border-[#38404F]'
        }`
      : `flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none ${
          disabled
            ? 'cursor-not-allowed border-[#D8DCE3] bg-[#F8F9FA] text-[#646B7A] opacity-55 dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#8B93A3]'
            : open
              ? 'border-[#D93829] bg-white text-[#111318] ring-2 ring-[#D93829]/15 dark:border-[#F05243] dark:bg-[#101318] dark:text-[#F3F5F8] dark:ring-[#F05243]/20'
              : isFacetActive
                ? 'border-[#D93829]/45 bg-[#D93829]/[0.04] text-[#111318] hover:border-[#D93829]/70 dark:border-[#F05243]/45 dark:bg-[#F05243]/[0.08] dark:text-[#F3F5F8] dark:hover:border-[#F05243]/70'
                : 'border-[#D8DCE3] bg-[#F8F9FA] text-[#111318] hover:border-[#C5CBD6] dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:hover:border-[#38404F]'
        }`;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyNavigation}
        className={`${triggerClasses} ${disabled ? '' : 'cursor-pointer'}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {leftIcon && (
            <span className="shrink-0 text-[#646B7A] dark:text-[#8B93A3]" aria-hidden="true">
              {leftIcon}
            </span>
          )}
          {selectedOption?.dotClass && (
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${selectedOption.dotClass}`}
            />
          )}
          <span
            className={`truncate ${
              !selectedOption || (variant === 'facet' && selectedOption.value === '')
                ? 'text-[#525866] dark:text-[#949BA8]'
                : ''
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#646B7A] transition-transform duration-150 dark:text-[#8B93A3] ${
            open ? 'rotate-180 text-[#D93829] dark:text-[#F05243]' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && !disabled && (
        <div
          className={`animate-overlay-fade absolute top-full z-40 mt-1.5 min-w-full w-max max-w-[260px] overflow-hidden rounded-xl border border-[#D8DCE3] bg-white shadow-lg shadow-black/8 dark:border-[#2A303C] dark:bg-[#15181E] dark:shadow-black/45 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {showSearch && (
            <div className="border-b border-[#ECEEF2] p-1.5 dark:border-[#232832]">
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-[#646B7A] dark:text-[#8B93A3]"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyNavigation}
                  placeholder="Поиск..."
                  className="h-8 w-full rounded-md border border-[#E4E7EC] bg-[#F8F9FA] pr-6 pl-7 text-[13px] text-[#111318] placeholder-[#646B7A] focus:border-[#D93829] focus:bg-white focus:outline-none dark:border-[#262B35] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:placeholder-[#8B93A3] dark:focus:border-[#F05243]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchRef.current?.focus();
                    }}
                    aria-label="Очистить поиск"
                    className="absolute right-1.5 flex h-4 w-4 items-center justify-center rounded text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            className="thin-scrollbar max-h-64 overflow-y-auto p-1"
          >
            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-[13px] text-[#646B7A] dark:text-[#8B93A3]">
                Ничего не найдено
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(opt.value)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors duration-100 ${
                      isSelected
                        ? 'bg-[#D93829]/10 font-semibold text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]'
                        : isHighlighted
                          ? 'bg-[#F2F4F7] text-[#111318] dark:bg-[#1E222B] dark:text-[#F3F5F8]'
                          : 'text-[#111318] dark:text-[#E5E8EE]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {opt.dotClass && (
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${opt.dotClass}`}
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
