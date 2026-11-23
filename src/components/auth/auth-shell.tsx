import { ReactNode } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * The auth gate, composed like the inside page of a printed statement: a
 * solid ink leaf on the left carrying the product's own figures, and the
 * paper side on the right where you sign.
 *
 * The leaf states what is true before anyone signs in: the ledger is empty,
 * and it stays on this machine. It is the product's own interface, so it
 * carries `data-ui` and real (zero) figures rather than invented ones.
 */
interface AuthShellProps {
  /** The screen's one h1: what this page is. Two words where possible. */
  title: string;
  /** One sentence under the title, directly saying what to do. */
  intro: string;
  children: ReactNode;
  /** A quiet line under the form, usually the other way in. */
  footer?: ReactNode;
}

export function AuthShell({ title, intro, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[minmax(0,42fr)_minmax(0,58fr)]">
      <aside
        data-ui
        className="flex flex-col bg-ink-block p-6 text-ink-block-foreground sm:p-10 lg:min-h-screen lg:p-12"
      >
        <div className="auth-rise flex items-center justify-between gap-6">
          <Link
            href="/"
            className="font-mono text-lg font-semibold tracking-tight transition-opacity duration-150 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-block-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-ink-block"
            translate="no"
          >
            finnacle
          </Link>
          <Link
            href="/"
            className="text-sm text-ink-block-muted transition-colors duration-150 hover:text-ink-block-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-block-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-ink-block"
          >
            Home
          </Link>
        </div>

        <div className="mt-10 lg:mt-auto lg:pt-24">
          <p className="auth-rise max-w-[16ch] text-2xl font-medium leading-tight tracking-[-0.02em] [animation-delay:80ms] sm:text-3xl">
            Your ledger starts at zero.
          </p>
          <p className="auth-rise mt-3 max-w-[36ch] text-sm leading-relaxed text-ink-block-muted [animation-delay:140ms] sm:text-base">
            Every figure is the sum of its rows, and every row stays on this
            machine.
          </p>

          <dl className="auth-rise mt-10 hidden gap-y-3 text-sm [animation-delay:200ms] lg:grid">
            <div className="flex items-baseline justify-between gap-6">
              <dt className="text-ink-block-muted">Accounts</dt>
              <dd className="money">0</dd>
            </div>
            <div className="flex items-baseline justify-between gap-6">
              <dt className="text-ink-block-muted">Transactions</dt>
              <dd className="money">0</dd>
            </div>
            <div className="flex items-baseline justify-between gap-6">
              <dt className="text-ink-block-muted">Balance</dt>
              <dd className="money">₹0.00</dd>
            </div>
          </dl>
        </div>

        <p className="auth-rise mt-10 hidden text-[13px] leading-relaxed text-ink-block-muted [animation-delay:260ms] lg:block">
          Local-first. Two-factor ready. No third-party feed.
        </p>
      </aside>

      <main className="flex flex-col px-6 py-12 sm:px-10 lg:px-16 lg:py-[max(5rem,calc((100dvh-42rem)/2))]">
        <div className="mx-auto w-full max-w-sm lg:mx-0">
          <h1 className="text-[clamp(2.5rem,4.4vw,3.5rem)] font-semibold leading-[0.95] tracking-[-0.045em]">
            <span className="-my-[0.1em] block overflow-hidden py-[0.1em]">
              <span className="auth-line block">{title}</span>
            </span>
          </h1>
          <p className="auth-rise mt-5 max-w-[36ch] text-pretty text-lg leading-relaxed text-muted-foreground [animation-delay:120ms]">
            {intro}
          </p>

          <div className="auth-rise mt-10 [animation-delay:220ms]">{children}</div>

          {footer && (
            <div className="auth-rise mt-8 text-sm text-muted-foreground [animation-delay:300ms]">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/**
 * A quiet inline notice. Errors use the negative pill pair so the text stays
 * readable in both themes; confirmations stay neutral.
 */
export function AuthNotice({
  variant = 'error',
  children,
  ...props
}: {
  variant?: 'error' | 'confirmed';
  children: ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-md px-3 py-2.5 text-sm leading-relaxed',
        variant === 'error'
          ? 'bg-pill-negative-bg text-pill-negative-ink'
          : 'bg-secondary text-secondary-foreground'
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/** The one link style on the gate: ink, underlined, quiet on hover. */
export const authLinkClass =
  'font-medium text-foreground underline decoration-1 underline-offset-4 transition-colors duration-150 hover:decoration-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
