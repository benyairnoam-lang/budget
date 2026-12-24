import { cn } from '../../lib/utils';

interface ProgressProps {
  value: number; // 0-100
  className?: string;
  barClassName?: string;
  label?: string;
}

/** פס התקדמות עם תפקיד progressbar נגיש – ערך בטווח 0-100. */
export function Progress({ value, className, barClassName, label }: ProgressProps) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn('h-2.5 overflow-hidden rounded-full bg-muted', className)}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-300', barClassName)} style={{ width: `${clamped}%` }} />
    </div>
  );
}
