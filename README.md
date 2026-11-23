# Finnacle

A personal finance tracker built with Next.js, Prisma and NextAuth. Track
spending, manage budgets, and build wealth.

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

- **Accounts** - checking, savings, credit, investment and more, with a
  live balance kept equal to the sum of their transactions. The ledger uses
  one currency (INR by default), changed in Settings.
- **Transactions** - income and expenses with categories, notes, pending
  state and recurrence flags.
- **Categories** - a two-level hierarchy with per-category colour and icon.
- **Budgets** - monthly budgets per category with live progress, month
  navigation and rollover of unused funds.
- **Goals** - savings targets funded by an account; progress is the account
  balance, so it never drifts from the ledger.
- **Categorisation rules** - auto-categorise by merchant or notes using
  contains / exact / regex matching.
- **Recurring detection** - scans your history for subscriptions and tags
  them automatically.
- **CSV import** - import a bank export, de-duplicate it, auto-categorise it
  and keep a history of every import.
- **Reports** - filter by date, account or category; export to CSV or JSON;
  summary cards and charts.
- **Dashboard** - real charts computed from your own transactions, with
  month-over-month comparisons.
- **Preferences** - light / dark / system theme, ledger currency and
  notification toggles, stored per account. Changing the currency converts
  every stored amount, using the latest rate or a rate you confirm yourself
  when the rate source is unreachable.

## Getting Started

```bash
npm install
npx prisma generate
npx prisma db push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

```bash
DATABASE_URL="file:./prisma/dev.db"    # SQLite database path
AUTH_SECRET="<openssl rand -base64 32>" # NextAuth signing secret
FX_API_URL="https://api.frankfurter.dev/v1"  # Optional rate source override
```

## Common Commands

```bash
npm run dev          # Development server
npm run build        # Production build
npm run start        # Serve the production build
npm run lint         # ESLint
npx prisma generate  # Regenerate the Prisma client
npx prisma db push   # Apply schema changes to the database
npx prisma studio    # Browse the database
```

## Testing

The Playwright suite runs against a **production build** so that what is
tested matches what is deployed:

```bash
npx playwright test                  # Full suite
npx playwright test tests/budgets.spec.ts
npx playwright test -g "can create budget via UI"
```

The `webServer` entry in `playwright.config.ts` runs
`npm run build && npm run start`, so the suite always exercises the current
source. `reuseExistingServer` is deliberately `false`: a server left over
from an earlier run keeps serving the previous build's chunks and silently
tests stale code. The test server listens on **port 3100** so it never
collides with a dev server on 3000.

Shared helpers live in `tests/helpers.ts`:

- `uniqueEmail(prefix)` – collision-free email per test (parallel workers
  share the database, and `User.email` is unique).
- `signupAndLogin(page, email, password, name)` – sign up and land on the
  dashboard.
- `selectRadixOption(page, triggerTestId, name)` / `selectRadixOptionByIndex`
  – drive a Radix `Select` (these are not native `<select>` elements).
- `createAccount`, `createCategory`, `createTransaction`, `createBudget`,
  `createRule`, `getOrCreateCategory` – API fixtures.

## Project Structure

```
src/
├── app/
│   ├── api/            # Route handlers (accounts, budgets, categories, ...)
│   ├── auth/           # Sign in / sign up
│   ├── dashboard/      # Protected routes (overview, transactions, reports, ...)
│   ├── layout.tsx      # Root layout with SessionProvider
│   └── page.tsx        # Landing page
├── components/
│   ├── charts.tsx      # Recharts wrappers
│   ├── reports/        # Report-specific components
│   ├── ui/             # shadcn/ui primitives
│   └── providers.tsx   # SessionProvider wrapper
├── hooks/              # use-toast and friends
├── lib/                # Prisma client, utils
├── auth.ts             # NextAuth configuration
└── middleware.ts       # Route protection
prisma/
├── dev.db              # SQLite database
└── schema.prisma       # Data model
```

## Conventions

- Server Components by default; `'use client'` only where interactivity is
  needed.
- `cn()` for class-name merging.
- Radix UI primitives with shadcn/ui patterns.
- Forms use React Hook Form + Zod, with matching client and server schemas.
- Never commit `.env` files.
