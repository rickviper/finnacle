'use client';

import Link from 'next/link';
import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { Button } from '@/components/ui/button';

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** The twelve seeded categories double as the marquee copy. */
const CATEGORIES = [
  'Income',
  'Housing',
  'Transportation',
  'Food',
  'Utilities',
  'Healthcare',
  'Entertainment',
  'Shopping',
  'Personal',
  'Education',
  'Savings',
  'Other',
];

/**
 * A tiny, honest rendering of the product's own ledger: every bar is a
 * month, every number is tabular. No screenshots, no fake logos.
 */
function LedgerPanel() {
  const months = [
    { label: 'Jun', income: 62, expense: 41 },
    { label: 'Jul', income: 58, expense: 55 },
    { label: 'Aug', income: 64, expense: 38 },
    { label: 'Sep', income: 60, expense: 49 },
    { label: 'Oct', income: 68, expense: 35 },
    { label: 'Nov', income: 71, expense: 30 },
  ];

  return (
    <div className="flex h-full flex-col justify-between gap-8">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium text-muted-foreground">Net flow, last 6 months</p>
        <p className="font-mono text-2xl font-medium tabular-nums">+$2,180.00</p>
      </div>
      <div className="flex flex-1 items-end gap-3" aria-hidden="true">
        {months.map((m) => (
          <div key={m.label} className="flex flex-1 flex-col items-center gap-2">
            <div className="flex h-40 w-full items-end justify-center gap-1 sm:h-48">
              <div
                className="w-1/2 rounded-t-sm bg-foreground"
                style={{ height: `${m.income}%` }}
              />
              <div
                className="w-1/2 rounded-t-sm bg-foreground/25"
                style={{ height: `${m.expense}%` }}
              />
            </div>
            <span className="text-xs text-muted-foreground">{m.label}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-foreground" aria-hidden="true" />
          Income
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-foreground/25" aria-hidden="true" />
          Expenses
        </span>
      </div>
    </div>
  );
}

export default function HomePage() {
  const container = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      // All scroll motion is gated behind a reduced-motion check; without it
      // the page renders fully composed and static.
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // Hero entrance: one authored moment, rise from the composed state.
        // Everything is server-visible before this runs, and no blur filter
        // is animated: filter cost is high and the rise is the statement.
        gsap.from('[data-hero-line]', {
          y: 20,
          opacity: 0,
          duration: 0.7,
          ease: 'power3.out',
          stagger: 0.09,
        });

        // Desire 1: scrubbing statement , words rise from 0.15 to full ink.
        gsap.fromTo(
          '[data-scrub-word]',
          { opacity: 0.15 },
          {
            opacity: 1,
            stagger: 0.08,
            ease: 'none',
            scrollTrigger: {
              trigger: '[data-statement]',
              start: 'top 75%',
              end: 'center 45%',
              scrub: true,
            },
          }
        );

        // Desire 2: image scale + fade as the tall card travels through.
        gsap.fromTo(
          '[data-bento-image] img',
          { scale: 1.08 },
          {
            scale: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: '[data-bento-image]',
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          }
        );
      });
    },
    { scope: container }
  );

  return (
    <div ref={container} className="min-h-screen bg-background text-foreground">
      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <nav
          className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6"
          aria-label="Main"
        >
          <Link
            href="/"
            className="font-mono text-lg font-semibold tracking-tight"
            translate="no"
          >
            finnacle
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/auth/signin">Sign In</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/auth/signup">Start Free</Link>
            </Button>
          </div>
        </nav>
      </header>

      <main id="main-content" className="overflow-x-hidden">
        {/* Attention , cinematic center, full-bleed image under a radial wash */}
        <section className="relative overflow-hidden">
          <div data-hero-image className="absolute inset-0" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://picsum.photos/seed/finnacle-peak/2400/1400"
              alt=""
              width={2400}
              height={1400}
              fetchPriority="high"
              className="h-full w-full object-cover grayscale contrast-125"
            />
            <div className="absolute inset-0 bg-linear-to-b from-background/70 via-background/85 to-background" />
          </div>

          <div className="relative mx-auto max-w-6xl px-4 py-32 text-center sm:px-6 md:py-48">
            <h1
              data-hero-line
              className="mx-auto max-w-6xl text-balance text-5xl font-bold tracking-[-0.03em] sm:text-6xl md:text-7xl"
            >
              Your money,{' '}
              <span
                className="mx-1 inline-block h-[0.72em] w-[1.6em] translate-y-[0.08em] rounded-full bg-cover bg-center align-baseline grayscale"
                style={{ backgroundImage: 'url(https://picsum.photos/seed/finnacle-peak/240/96)' }}
                aria-hidden="true"
              />{' '}
              in clear view.
            </h1>
            <p
              data-hero-line
              className="mx-auto mt-8 max-w-2xl text-pretty text-lg text-muted-foreground"
            >
              Finnacle tracks every account, budget, and recurring payment in one
              private ledger. Your data stays on your machine, and the math always
              balances.
            </p>
            <div data-hero-line className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" className="w-full sm:w-auto" asChild>
                <Link href="/auth/signup">Create Free Account</Link>
              </Button>
              <Button size="lg" variant="outline" className="w-full sm:w-auto" asChild>
                <Link href="/auth/signin">Sign In</Link>
              </Button>
            </div>
            <p data-hero-line className="mt-6 text-sm text-muted-foreground">
              No credit card. No data leaves your device.
            </p>
          </div>
        </section>

        {/* Category marquee , the twelve seeded categories, as type */}
        <section aria-hidden="true" className="overflow-hidden border-y border-border py-5">
          <div className="marquee flex w-max items-center gap-10 pr-10">
            {[...CATEGORIES, ...CATEGORIES].map((name, i) => (
              <span
                key={`${name}-${i}`}
                className="flex items-center gap-10 whitespace-nowrap font-mono text-sm uppercase tracking-widest text-muted-foreground"
              >
                {name}
                <span className="inline-block h-1 w-1 rounded-full bg-foreground/40" />
              </span>
            ))}
          </div>
        </section>

        {/* Interest , gapless bento: 5 cards, 12-col, dense fill */}
        <section className="mx-auto max-w-6xl px-4 py-32 sm:px-6 md:py-48">
          <h2 className="max-w-3xl text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
            A ledger that refuses to drift.
          </h2>
          <p className="mt-4 max-w-2xl text-pretty text-lg text-muted-foreground">
            Most trackers show you a number. Finnacle guarantees it: every balance
            is the exact sum of its transactions, enforced atomically on every edit,
            import, and transfer.
          </p>

          <div className="mt-16 grid grid-flow-dense grid-cols-1 gap-4 lg:grid-cols-12">
            {/* A , tall ledger panel */}
            <article className="rounded-2xl border border-border bg-card p-6 sm:p-8 lg:col-span-7 lg:row-span-2">
              <LedgerPanel />
            </article>

            {/* B , tall image, scale + fade on scroll */}
            <article
              data-bento-image
              className="group relative min-h-64 overflow-hidden rounded-2xl border border-border lg:col-span-5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://picsum.photos/seed/finnacle-coffee/1200/900"
                alt="A quiet desk in black and white"
                width={1200}
                height={900}
                loading="lazy"
                className="h-full w-full object-cover grayscale transition-transform duration-300 ease-out group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-linear-to-t from-background via-background/40 to-transparent" />
              <p className="absolute bottom-6 left-6 right-6 text-pretty text-lg font-medium">
                Ten quiet minutes a month. Import your bank&rsquo;s CSV, quotes
                and commas and all. Every row is validated, deduped, and
                categorized by your own rules.
              </p>
            </article>

            {/* C , budgets */}
            <article className="rounded-2xl border border-border bg-card p-6 sm:p-8 lg:col-span-5">
              <h3 className="text-xl font-semibold">Leftovers roll forward</h3>
              <p className="mt-3 text-pretty text-muted-foreground">
                Set a monthly amount per category. Unspent money carries into next
                month, once, never compounding.
              </p>
              <div className="mt-6 space-y-2">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-muted-foreground">Food</span>
                  <span className="font-mono tabular-nums">$64.20 / $300.00</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
                  <div className="h-full w-[21%] rounded-full bg-foreground" />
                </div>
              </div>
            </article>

            {/* D , privacy + security */}
            <article className="rounded-2xl border border-border bg-card p-6 sm:p-8 lg:col-span-6">
              <h3 className="text-xl font-semibold">Local-first, by design</h3>
              <p className="mt-3 text-pretty text-muted-foreground">
                A single SQLite file you can back up like any document. TOTP
                two-factor sign-in and revocable sessions: the security
                surface of a bank, the footprint of a notebook.
              </p>
            </article>

            {/* E , reports */}
            <article className="rounded-2xl border border-border bg-card p-6 sm:p-8 lg:col-span-6">
              <h3 className="text-xl font-semibold">Answers, not dashboards</h3>
              <p className="mt-3 text-pretty text-muted-foreground">
                Filter to any month, account, or category and export exactly that
                slice as CSV or JSON, ready for taxes, spreadsheets, or your
                accountant.
              </p>
            </article>
          </div>
        </section>

        {/* Desire , scrubbing statement */}
        <section data-statement className="border-y border-border">
          <div className="mx-auto max-w-4xl px-4 py-32 sm:px-6 md:py-48">
            <p className="text-balance text-3xl font-semibold leading-snug tracking-[-0.02em] sm:text-4xl">
              <span data-scrub-word>Most</span>{' '}
              <span data-scrub-word>apps</span>{' '}
              <span data-scrub-word>round</span>{' '}
              <span data-scrub-word>your</span>{' '}
              <span data-scrub-word>numbers.</span>{' '}
              <span data-scrub-word>Finnacle</span>{' '}
              <span data-scrub-word>rounds</span>{' '}
              <span data-scrub-word>nothing</span>{' '}
              <span data-scrub-word>down,</span>{' '}
              <span data-scrub-word>and</span>{' '}
              <span data-scrub-word>every</span>{' '}
              <span data-scrub-word>cent</span>{' '}
              <span data-scrub-word>is</span>{' '}
              <span data-scrub-word>accounted</span>{' '}
              <span data-scrub-word>for.</span>
            </p>
          </div>
        </section>

        {/* Action */}
        <section className="mx-auto max-w-6xl px-4 py-32 text-center sm:px-6 md:py-48">
          <h2 className="mx-auto max-w-3xl text-balance text-4xl font-bold tracking-[-0.03em] sm:text-5xl">
            Open the ledger.
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-pretty text-lg text-muted-foreground">
            Create an account and add your first transaction in under a minute.
          </p>
          <div className="mt-10">
            <Button size="lg" className="px-10" asChild>
              <Link href="/auth/signup">Start Free</Link>
            </Button>
          </div>
        </section>
      </main>

      {/* Footer , only routes that exist */}
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 py-10 sm:flex-row sm:px-6">
          <p className="font-mono text-sm font-semibold tracking-tight" translate="no">
            finnacle
          </p>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap items-center justify-center gap-6 text-sm text-muted-foreground">
              <li>
                <Link href="/dashboard" className="hover:text-foreground">
                  Dashboard
                </Link>
              </li>
              <li>
                <Link href="/dashboard/transactions" className="hover:text-foreground">
                  Transactions
                </Link>
              </li>
              <li>
                <Link href="/dashboard/budgets" className="hover:text-foreground">
                  Budgets
                </Link>
              </li>
              <li>
                <Link href="/dashboard/reports" className="hover:text-foreground">
                  Reports
                </Link>
              </li>
            </ul>
          </nav>
          <p className="text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} Finnacle
          </p>
        </div>
      </footer>
    </div>
  );
}
