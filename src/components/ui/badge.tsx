'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = {
  default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/80',
  secondary: 'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
  destructive: 'border-transparent bg-pill-negative-bg text-pill-negative-ink hover:bg-pill-negative-bg/80',
  outline: 'text-foreground',
  success: 'border-transparent bg-pill-positive-bg text-pill-positive-ink hover:bg-pill-positive-bg/80',
  warning: 'border-transparent bg-pill-warning-bg text-pill-warning-ink hover:bg-pill-warning-bg/80',
  /* "Recurring" and friends are facts, not money states: a neutral grey pill. */
  info: 'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
};

const Badge = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement> & { variant?: keyof typeof badgeVariants }>(
  ({ className, variant = 'default', ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
          badgeVariants[variant],
          className
        )}
        {...props}
      />
    );
  }
);
Badge.displayName = 'Badge';

export { Badge, badgeVariants };