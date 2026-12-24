import * as React from 'react';
import { cn } from '../../lib/utils';

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <section ref={ref} className={cn('rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5', className)} {...props} />
  ),
);
Card.displayName = 'Card';

const CardTitle = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('text-sm font-semibold text-muted-foreground', className)} {...props} />
  ),
);
CardTitle.displayName = 'CardTitle';

export { Card, CardTitle };
