'use client';

import { SessionProvider as NextAuthSessionProvider } from 'next-auth/react';
import { ReactNode, useEffect, useState } from 'react';
import { Toaster as SonnerToaster } from 'sonner';

/*
  Sonner's `theme` prop is a fixed choice, but the app's theme is a cookie
  plus a system-following script that toggles the `dark` class on <html>.
  Watching that class keeps toasts on the right scheme without a second
  theme source of truth.
*/
function AppToaster() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const update = () => setDark(root.classList.contains('dark'));
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return (
    <SonnerToaster
      theme={dark ? 'dark' : 'light'}
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            'rounded-lg border border-border bg-popover text-popover-foreground shadow-lg',
          title: 'text-sm font-medium',
          description: 'text-sm opacity-80',
        },
      }}
    />
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  return (
    <NextAuthSessionProvider>
      {children}
      <AppToaster />
    </NextAuthSessionProvider>
  );
}
