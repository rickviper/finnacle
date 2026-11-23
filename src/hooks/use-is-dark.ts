'use client';

import { useSyncExternalStore } from 'react';

/*
  One MutationObserver for the whole app: the theme is a class on <html>, so
  every dot and chart slice that needs the current theme subscribes to the
  same store instead of observing the document independently.
*/
const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;

function getSnapshot(): boolean {
  return document.documentElement.classList.contains('dark');
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  if (!observer) {
    observer = new MutationObserver(() => {
      listeners.forEach((notify) => notify());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = null;
    }
  };
}

export function useIsDark(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
