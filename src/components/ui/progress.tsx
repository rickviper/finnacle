'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: number;
  max?: number;
  /** Classes for the filled indicator, e.g. a status colour. */
  indicatorClassName?: string;
}

/*
  The indicator is a full-width bar that slides into view (Radix's own
  technique): transform animates on the compositor, the pill shape never
  squashes, and a retargeting value glides instead of teleporting. Easing
  is linear because progress is a continuously retargeted measure, not a
  one-shot entrance. On mount it fills from zero, so the bar is never
  seen at its final width for no reason.
*/
const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  ({ className, value = 0, max = 100, indicatorClassName, ...props }, ref) => {
    const percentage = Math.min(Math.max((value / max) * 100, 0), 100);
    const [shown, setShown] = React.useState(0);

    React.useEffect(() => {
      const frame = requestAnimationFrame(() => setShown(percentage));
      return () => cancelAnimationFrame(frame);
    }, [percentage]);

    return (
      <div
        ref={ref}
        className={cn('relative h-2 w-full overflow-hidden rounded-full bg-foreground/10', className)}
        {...props}
      >
        <div
          className={cn(
            'h-full w-full rounded-full bg-primary transition-transform duration-300 ease-linear',
            indicatorClassName
          )}
          style={{ transform: `translateX(${shown - 100}%)` }}
        />
      </div>
    );
  }
);
Progress.displayName = 'Progress';

export { Progress };
