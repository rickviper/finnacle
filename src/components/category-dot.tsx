'use client';

import { categoryColorForTheme, cn } from '@/lib/utils';
import { useIsDark } from '@/hooks/use-is-dark';

/** A category swatch that stays legible on the current theme's ground. */
export function CategoryDot({
  color,
  className,
  'aria-hidden': ariaHidden = true,
}: {
  color?: string | null;
  className?: string;
  'aria-hidden'?: boolean;
}) {
  const isDark = useIsDark();
  return (
    <span
      className={cn('inline-block shrink-0 rounded-full', className)}
      style={{ backgroundColor: color ? categoryColorForTheme(color, isDark) : 'var(--muted-foreground)' }}
      aria-hidden={ariaHidden}
    />
  );
}
