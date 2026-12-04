# Finnacle

A personal finance tracker built with Next.js, Prisma and NextAuth. Track
spending, manage budgets, and build wealth.

[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript)](https://www.typescriptlang.org/)
[![SQLite + Prisma](https://img.shields.io/badge/SQLite-Prisma-2d3748?logo=prisma)](https://www.prisma.io/)
[![NextAuth v5](https://img.shields.io/badge/NextAuth-v5-7c3aed)](https://authjs.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?logo=tailwindcss)](https://tailwindcss.com/)
[![Playwright: 268 passing](https://img.shields.io/badge/Playwright-268_passing-2e7d32?logo=playwright)](https://playwright.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Language**: TypeScript
- **Database**: SQLite via Prisma
- **Authentication**: NextAuth v5 (beta) with credentials provider
- **Styling**: Tailwind CSS v4 + Radix UI primitives
- **Charts**: Recharts
- **Forms**: React Hook Form + Zod
- **Tests**: Playwright

## Features

- **Accounts**: checking, savings, credit, investment and more, with a live
  balance kept equal to the sum of their transactions. The ledger uses one
  currency (INR by default), changed in Settings.
- **Transactions**: income and expenses with categories, notes, pending state
  and recurrence flags.
- **Categories**: a two-level hierarchy with per-category colour and icon.
- **Budgets**: monthly budgets per category with live progress, month
  navigation and rollover of unused funds.
- **Goals**: savings targets funded by an account; progress is the account
  balance, so it never drifts from the ledger.
- **Categorisation rules**: auto-categorise by merchant or notes using
  contains, exact or regex matching.
- **Recurring detection**: scans your history for subscriptions and tags them
  automatically.
- **CSV import**: import a bank export, de-duplicate it, auto-categorise it and
  keep a history of every import.
- **Reports**: filter by date, account or category; export to CSV or JSON;
  summary cards and charts.
- **Dashboard**: real charts computed from your own transactions, with
  month-over-month comparisons.
- **Foresight**: isolated financial scenarios with one-off and recurring
  overrides, budget and goal changes, contribution schedules, net-worth
  projections, shortfall warnings, and plain-language explanations. Preview never
  changes the real ledger. Applying a plan is revision-checked and atomic.
- **Preferences**: light, dark or system theme, ledger currency and
  notification toggles, stored per account. Changing the currency converts
  every stored amount, using the latest rate or a rate you confirm yourself
  when the rate source is unreachable.
- **Security**: TOTP two-factor authentication with recovery codes, a list of
  active sessions you can revoke, and an authenticated password change.

Money in is green and money out is red throughout the app. Neutral figures
such as a budget plan or a goal target stay in ink.

## Screenshots

The images below are captured from the seeded demo ledger. Recreate the same
local data with `npm run seed:demo`.

### Dashboard

Account balances, monthly budgets, recent activity, upcoming bills, and trends
in one place.

![Finnacle dashboard with account balances, budgets, transactions and charts](docs/screenshots/dashboard.png)

### Foresight

Compare your current path with a scenario, edit assumptions, inspect goal
outcomes, and read an explanation of every projected result before applying a
plan.

![Foresight scenario editor with assumptions, explanations and monthly projections](docs/screenshots/foresight.png)

### Reports and exports

Filter financial summaries, inspect category and account breakdowns, and export
transactions as CSV or JSON.

![Financial reports with summary cards, category breakdowns and transaction history](docs/screenshots/reports.png)

## Getting Started

```bash
npm install
cp .env.example .env          # then set AUTH_SECRET (see below)
npx prisma generate
npx prisma db push
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

```bash
DATABASE_URL="file:./prisma/dev.db"    # SQLite database path
AUTH_SECRET="<openssl rand -base64 32>" # NextAuth signing secret
FX_API_URL="https://api.frankfurter.dev/v1"  # Optional rate source override
```

Generate a secret with `openssl rand -base64 32`, or with Node:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

`.env` and the local database files are ignored by git. They are never
committed.

### Demo Data

To reset the development database to a single seeded account with a coherent
ledger:

```bash
npm run seed:demo
```

Then sign in with:

| Field | Value |
|-------|-------|
| Email | `trippie@finnacle.app` |
| Password | `trippie123` |

## Common Commands

```bash
npm run dev          # Development server
npm run build        # Production build
npm run start        # Serve the production build
npm run lint         # ESLint
npm run seed:demo    # Reset and seed the demo account
npx prisma generate  # Regenerate the Prisma client
npx prisma db push   # Apply schema changes to the database
npx prisma studio    # Browse the database
```

## Testing

The Playwright suite runs against a **production build** so that what is
tested matches what is deployed:

```bash
npx playwright install   # First run only: install browsers
npx playwright test      # Full suite
npx playwright test tests/budgets.spec.ts
npx playwright test -g "can create budget via UI"
```

The `webServer` entry in `playwright.config.ts` runs
`npm run build && npm run start`, so the suite always exercises the current
source. `reuseExistingServer` is deliberately `false`: a server left over from
an earlier run keeps serving the previous build's chunks and silently tests
stale code. The test server listens on **port 3100** so it never collides with
a dev server on 3000.

Shared helpers live in `tests/helpers.ts`:

- `uniqueEmail(prefix)`: collision-free email per test (parallel workers share
  the database, and `User.email` is unique).
- `signupAndLogin(page, email, password, name)`: sign up and land on the
  dashboard.
- `selectRadixOption(page, triggerTestId, name)` and
  `selectRadixOptionByIndex`: drive a Radix `Select` (these are not native
  `<select>` elements).
- `createAccount`, `createCategory`, `createTransaction`, `createBudget`,
  `createRule`, `getOrCreateCategory`: API fixtures.

## Project Structure

```
src/
├── app/
│   ├── api/            # Route handlers (accounts, budgets, foresight, ...)
│   ├── auth/           # Sign in / sign up
│   ├── dashboard/      # Protected routes (overview, transactions, reports, ...)
│   ├── layout.tsx      # Root layout with providers and theme bootstrap
│   └── page.tsx        # Landing page
├── components/
│   ├── auth/           # Auth shell shared by sign in and sign up
│   ├── charts.tsx      # Recharts wrappers
│   ├── foresight/      # Scenario editor, projection chart and explanations
│   ├── reports/        # Report-specific components
│   ├── settings/       # Security and session settings
│   ├── ui/             # shadcn/ui primitives
│   ├── currency-provider.tsx  # Applies the user's currency
│   └── providers.tsx   # SessionProvider wrapper
├── hooks/              # use-toast and other hooks
├── lib/
│   ├── fx.ts           # Exchange rates and currency conversion
│   ├── foresight/      # Snapshot, projection, explanations and scenario store
│   ├── preferences.ts  # Theme, currency and notification preferences
│   ├── prisma.ts       # Prisma client singleton
│   └── ...             # Accounts, CSV, goals, recurrence, sessions, TOTP
├── auth.ts             # NextAuth configuration
└── middleware.ts       # Route protection
prisma/
├── dev.db              # Local SQLite database (ignored by git)
└── schema.prisma       # Data model
scripts/
└── seed-demo.mjs       # Demo ledger seed
tests/                  # Playwright specs and shared helpers
```

## Conventions

- Server Components by default; `'use client'` only where interactivity is
  needed.
- `cn()` for class-name merging.
- Radix UI primitives with shadcn/ui patterns.
- Forms use React Hook Form + Zod, with matching client and server schemas.
- Never commit `.env` files.

## License

MIT. See [LICENSE](LICENSE).
