'use client';

import { toast as sonnerToast } from 'sonner';

interface ToastInput {
  title?: React.ReactNode;
  description?: React.ReactNode;
  variant?: 'default' | 'destructive';
}

/*
  Sonner owns rendering, stacking, swipe and motion. This adapter keeps the
  app's call shape (`toast({ title, description, variant })`) so no call site
  changes. It is module-level on purpose: pages put `toast` in useCallback
  dependency arrays, so a new function identity per render would refetch
  data in a loop.
*/
export const toast = ({ title, description, variant }: ToastInput) => {
  const message = typeof title === 'string' && title.length > 0 ? title : 'Done';
  const options = { description };
  if (variant === 'destructive') {
    sonnerToast.error(message, options);
  } else {
    sonnerToast(message, options);
  }
};

export function useToast() {
  return { toast };
}
