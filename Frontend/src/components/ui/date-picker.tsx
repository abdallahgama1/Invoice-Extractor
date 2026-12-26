import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const parseIsoDate = (iso: string): { year: number; month: number; day: number } | null => {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
};

const toIsoDate = (year: number, month: number, day: number): string => {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
};

const formatDisplayDate = (iso: string): string => {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso || '';
  const dd = String(parsed.day).padStart(2, '0');
  const mm = String(parsed.month + 1).padStart(2, '0');
  return `${dd}/${mm}/${parsed.year}`;
};

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  disabled = false,
  placeholder = 'Select date...',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const parsedValue = useMemo(() => parseIsoDate(value), [value]);

  const now = new Date();
  const [viewYear, setViewYear] = useState<number>(() => parsedValue?.year ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => parsedValue?.month ?? now.getMonth());
  const [popoverAlignRight, setPopoverAlignRight] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      const target = parseIsoDate(value);
      if (target) {
        setViewYear(target.year);
        setViewMonth(target.month);
      }
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setPopoverAlignRight(rect.left + 276 > window.innerWidth - 12);
      }
    }
  }, [isOpen, value]);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const calendarDays = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{ year: number; month: number; day: number; outside: boolean }> = [];

    // Leading days from previous month
    const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
    for (let i = firstDow - 1; i >= 0; i--) {
      cells.push({ year: prevY, month: prevM, day: prevMonthDays - i, outside: true });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ year: viewYear, month: viewMonth, day: d, outside: false });
    }

    // Trailing days from next month to fill 42 cells (6 rows)
    const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    let nextDay = 1;
    while (cells.length < 42) {
      cells.push({ year: nextY, month: nextM, day: nextDay++, outside: true });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(y => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(y => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const handlePick = (y: number, m: number, d: number) => {
    onChange(toIsoDate(y, m, d));
    setIsOpen(false);
  };

  const handleToday = () => {
    const t = new Date();
    const iso = toIsoDate(t.getFullYear(), t.getMonth(), t.getDate());
    onChange(iso);
    setViewYear(t.getFullYear());
    setViewMonth(t.getMonth());
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(o => !o)}
        className={cn(
          'w-full h-9 px-3 rounded-xl bg-background border border-input text-xs font-medium flex items-center justify-between gap-2 transition-colors shadow-xs cursor-pointer',
          disabled ? 'opacity-50 cursor-not-allowed bg-muted' : 'hover:border-ring/50',
          isOpen && 'ring-2 ring-ring/35 border-ring'
        )}
      >
        <span className={cn('font-mono tabular-nums', value ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>

        <div className="flex items-center gap-1 shrink-0 text-muted-foreground">
          {value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 hover:text-foreground rounded cursor-pointer"
              title="Clear date"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <Calendar className={cn('w-3.5 h-3.5', isOpen ? 'text-primary' : 'text-muted-foreground')} />
        </div>
      </button>

      {isOpen && (
        <div
          className={cn(
            'absolute top-full mt-1.5 z-50 w-[268px] rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl p-3 select-none',
            popoverAlignRight ? 'right-0' : 'left-0'
          )}
        >
          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between mb-2.5 px-0.5">
            <button
              type="button"
              onClick={goPrevMonth}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-foreground">
                {MONTH_NAMES[viewMonth]}
              </span>
              <span className="text-xs font-mono font-semibold text-muted-foreground">
                {viewYear}
              </span>
            </div>

            <button
              type="button"
              onClick={goNextMonth}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="h-7 flex items-center justify-center text-[10px] font-semibold text-muted-foreground uppercase"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* 6x7 Day Grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {calendarDays.map((cell) => {
              const iso = toIsoDate(cell.year, cell.month, cell.day);
              const isSelected = iso === value;
              const isToday = iso === todayIso;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handlePick(cell.year, cell.month, cell.day)}
                  className={cn(
                    'h-8 w-full rounded-lg text-xs font-mono tabular-nums flex items-center justify-center cursor-pointer transition-colors',
                    isSelected
                      ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                      : isToday
                      ? 'ring-1 ring-primary/60 text-primary font-semibold hover:bg-primary/15'
                      : cell.outside
                      ? 'text-muted-foreground/35 hover:bg-accent/60 hover:text-muted-foreground'
                      : 'text-foreground hover:bg-accent'
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer Quick Actions */}
          <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-border/70 px-1">
            <button
              type="button"
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
              className="text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
