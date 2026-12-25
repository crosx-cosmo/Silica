'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface ThemedSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  dotColorClass?: string;
}

export interface ThemedSelectProps {
  value: string;
  onChange: (nextValue: string) => void;
  options: ThemedSelectOption[];
  placeholder?: string;
  themeVariant?: 'app' | 'admin-dark' | 'admin-light';
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  title?: string;
  ariaLabel?: string;
}

export const ThemedSelect = React.memo(function ThemedSelect({
  value,
  onChange,
  options,
  placeholder = 'Select an option...',
  themeVariant = 'app',
  searchable,
  searchPlaceholder = 'Filter options...',
  disabled = false,
  size = 'md',
  className = '',
  title,
  ariaLabel,
}: ThemedSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [coords, setCoords] = React.useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  }>({ top: 0, left: 0, width: 220, openUpward: false });

  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const isSearchEnabled = searchable ?? options.length > 6;

  const filteredOptions = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q))
    );
  }, [options, searchQuery]);

  const updatePosition = React.useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 224);
    const estimatedHeight = Math.min(300, filteredOptions.length * 40 + (isSearchEnabled ? 52 : 16));
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight + 16 && rect.top > estimatedHeight;

    const clampedLeft = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - menuWidth - 12)
    );

    setCoords({
      top: openUpward ? Math.max(12, rect.top - 6) : rect.bottom + 6,
      left: clampedLeft,
      width: menuWidth,
      openUpward,
    });
  }, [filteredOptions.length, isSearchEnabled]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open) {
      setSearchQuery('');
      updatePosition();
      setOpen(true);
      if (isSearchEnabled) {
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }
    } else {
      setOpen(false);
    }
  };

  React.useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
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

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePosition]);

  // Theme palette classes
  const triggerThemeClasses =
    themeVariant === 'admin-light'
      ? 'border-[#E2E5F0] bg-white text-[#141522] hover:border-[#6E63EE] focus:ring-2 focus:ring-[#6E63EE]/25'
      : themeVariant === 'admin-dark'
      ? 'border-[#2B2E47] bg-[#1A1C2E] text-[#F3F4FA] hover:border-[#8C82F9] focus:ring-2 focus:ring-[#8C82F9]/30'
      : 'border-[#E2DCF7] bg-white text-[#1D1B2B] hover:border-[#7A68F0] focus:ring-2 focus:ring-[#7A68F0]/30 dark:border-[#2E294A] dark:bg-[#1B192B] dark:text-[#F4F3FA] dark:hover:border-[#A855F7] reading:border-[#DECBB0] reading:bg-[#FBF6EC] reading:text-[#3A2814]';

  const popoverThemeClasses =
    themeVariant === 'admin-light'
      ? 'border-[#E4E7F2] bg-white text-[#141522] shadow-[0_18px_45px_rgba(20,21,46,0.14)]'
      : themeVariant === 'admin-dark'
      ? 'border-[#2B2E47] bg-[#151626] text-[#F3F4FA] shadow-[0_22px_55px_rgba(0,0,0,0.65)]'
      : 'border-[#E4DFF6] bg-white text-[#1D1B2B] shadow-[0_20px_50px_rgba(35,28,74,0.18)] dark:border-[#2E294A] dark:bg-[#171625] dark:text-[#F4F3FA] dark:shadow-[0_22px_55px_rgba(0,0,0,0.7)] reading:border-[#DECBB0] reading:bg-[#FBF6EC] reading:text-[#3A2814]';

  const searchInputThemeClasses =
    themeVariant === 'admin-light'
      ? 'border-[#E5E8F2] bg-[#F5F6FA] text-[#141522] placeholder:text-[#7E84A0]'
      : themeVariant === 'admin-dark'
      ? 'border-[#2B2E47] bg-[#1E2033] text-[#F3F4FA] placeholder:text-[#868BA6]'
      : 'border-[#ECE8FA] bg-[#F8F6FF] text-[#1D1B2B] placeholder:text-[#8E89A6] dark:border-[#2B2742] dark:bg-[#211F33] dark:text-white dark:placeholder:text-[#8E89A6] reading:border-[#E2D0B5] reading:bg-[#F4E9D5] reading:text-[#3A2814]';

  const chevronColorClass =
    themeVariant === 'admin-light'
      ? 'text-[#6E63EE]'
      : themeVariant === 'admin-dark'
      ? 'text-[#9A92FF]'
      : 'text-[#6D5CE7] dark:text-[#D9F99D] reading:text-[#8C5E24]';

  const heightClass = size === 'sm' ? 'h-[2.125rem] px-[0.6875rem]' : 'h-[2.375rem] px-[0.8125rem]';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        title={title}
        aria-label={ariaLabel || title || placeholder}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`inline-flex items-center justify-between gap-[0.5rem] rounded-xl border text-left text-[0.75rem] font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none ${heightClass} ${triggerThemeClasses} ${className}`}
      >
        <span className="flex items-center gap-[0.4375rem] min-w-0 truncate">
          {selectedOption?.dotColorClass && (
            <span
              className={`h-[0.5rem] w-[0.5rem] shrink-0 rounded-full ${selectedOption.dotColorClass}`}
            />
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.badge && (
            <span
              className={`shrink-0 rounded-md px-[0.375rem] py-[0.0625rem] font-mono text-[0.59375rem] font-bold ${
                themeVariant === 'admin-light'
                  ? 'bg-[#6E63EE]/12 text-[#5E52E0]'
                  : themeVariant === 'admin-dark'
                  ? 'bg-[#8C82F9]/18 text-[#B4ACFF]'
                  : 'bg-[#6D5CE7]/15 text-[#6D5CE7] dark:bg-[#D9F99D]/15 dark:text-[#D9F99D]'
              }`}
            >
              {selectedOption.badge}
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-[0.875rem] w-[0.875rem] shrink-0 transition-transform duration-150 ${chevronColorClass} ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={popoverRef}
                role="listbox"
                initial={{
                  opacity: 0,
                  y: coords.openUpward ? 6 : -6,
                  scale: 0.96,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                }}
                exit={{
                  opacity: 0,
                  y: coords.openUpward ? 6 : -6,
                  scale: 0.96,
                }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  top: coords.openUpward ? undefined : coords.top,
                  bottom: coords.openUpward
                    ? window.innerHeight - coords.top
                    : undefined,
                  left: coords.left,
                  width: coords.width,
                }}
                className={`fixed z-[220] overflow-hidden rounded-2xl border p-[0.375rem] backdrop-blur-md ${popoverThemeClasses}`}
              >
                {isSearchEnabled && (
                  <div className="mb-[0.375rem] px-[0.125rem] pt-[0.125rem]">
                    <div className="relative flex items-center">
                      <Search className="pointer-events-none absolute left-[0.625rem] h-[0.8125rem] w-[0.8125rem] opacity-60" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={searchPlaceholder}
                        className={`h-[2rem] w-full rounded-xl border pl-[1.875rem] pr-[0.625rem] text-[0.71875rem] font-medium focus:outline-none ${searchInputThemeClasses}`}
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-[15.5rem] overflow-y-auto space-y-[0.125rem] pr-[0.125rem]">
                  {filteredOptions.length === 0 ? (
                    <div className="px-[0.75rem] py-[0.875rem] text-center text-[0.71875rem] opacity-65">
                      No matching options
                    </div>
                  ) : (
                    filteredOptions.map((opt) => {
                      const isSelected = opt.value === value;
                      const optionItemClass = isSelected
                        ? themeVariant === 'admin-light'
                          ? 'bg-[#6E63EE] text-white font-semibold'
                          : themeVariant === 'admin-dark'
                          ? 'bg-[#7C72F6] text-white font-semibold'
                          : 'bg-[#6D5CE7] text-white font-bold dark:bg-[#D9F99D] dark:text-[#1A2E05] reading:bg-[#8C5E24] reading:text-white'
                        : themeVariant === 'admin-light'
                        ? 'text-[#242638] hover:bg-[#F3F4FA]'
                        : themeVariant === 'admin-dark'
                        ? 'text-[#E3E5F2] hover:bg-[#212338]'
                        : 'text-[#252238] hover:bg-[#F3F0FF] dark:text-[#E5E2F5] dark:hover:bg-[#242138] reading:text-[#3A2814] reading:hover:bg-[#F2E5CE]';

                      return (
                        <button
                          key={opt.value || '__empty__'}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            onChange(opt.value);
                            setOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-[0.5rem] rounded-xl px-[0.6875rem] py-[0.4375rem] text-left text-[0.75rem] transition-colors cursor-pointer ${optionItemClass}`}
                        >
                          <div className="flex items-center gap-[0.5rem] min-w-0 flex-1">
                            {opt.dotColorClass && (
                              <span
                                className={`h-[0.5rem] w-[0.5rem] shrink-0 rounded-full ${opt.dotColorClass}`}
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-[0.375rem]">
                                <span className="truncate">{opt.label}</span>
                                {opt.badge && (
                                  <span
                                    className={`shrink-0 rounded px-[0.3125rem] py-[0.0625rem] font-mono text-[0.5625rem] font-bold ${
                                      isSelected
                                        ? 'bg-white/20 text-current'
                                        : themeVariant === 'admin-light'
                                        ? 'bg-[#6E63EE]/12 text-[#5E52E0]'
                                        : themeVariant === 'admin-dark'
                                        ? 'bg-[#8C82F9]/18 text-[#B4ACFF]'
                                        : 'bg-[#6D5CE7]/15 text-[#6D5CE7] dark:bg-[#D9F99D]/15 dark:text-[#D9F99D]'
                                    }`}
                                  >
                                    {opt.badge}
                                  </span>
                                )}
                              </div>
                              {opt.sublabel && (
                                <p
                                  className={`truncate text-[0.65625rem] ${
                                    isSelected ? 'opacity-85' : 'opacity-65'
                                  }`}
                                >
                                  {opt.sublabel}
                                </p>
                              )}
                            </div>
                          </div>
                          {isSelected && (
                            <Check className="h-[0.875rem] w-[0.875rem] shrink-0" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
});
