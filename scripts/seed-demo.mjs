/*
  Resets the development database to a single demonstration ledger.

  The demo login is:
    name:     trippie
    email:    trippie@finnacle.app
    password: trippie123

  Everything else in the database is removed first, so the app opens on one
  coherent story: four accounts, six months of activity, budgets, goals,
  recurring bills and import history. Run with `npm run seed:demo`.
*/
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

try {
  process.loadEnvFile('.env');
} catch {
  // The environment may already provide DATABASE_URL.
}

const prisma = new PrismaClient();

const DEMO = {
  name: 'trippie',
  email: 'trippie@finnacle.app',
  password: 'trippie123',
  currency: 'INR',
};

/** Midday avoids any date rolling back a day in another timezone. */
const date = (year, month, day) => new Date(year, month - 1, day, 12, 0, 0);

const tx = (account, amount, when, merchant, category, extra = {}) => ({
  account,
  amount,
  date: when,
  merchant,
  category,
  pending: false,
  isAdjustment: false,
  isRecurring: false,
  notes: null,
  ...extra,
});

const transactions = [];
const months = [
  [2026, 6],
  [2026, 7],
  [2026, 8],
  [2026, 9],
  [2026, 10],
  [2026, 11],
];

for (const [year, month] of months) {
  transactions.push(
    tx('Everyday Checking', 85000, date(year, month, 1), 'Northwind Studio payroll', 'Income', { isRecurring: true }),
    tx('Everyday Checking', -22000, date(year, month, 3), 'Rent, Alder Street', 'Housing'),
    tx('Everyday Checking', -2250, date(year, month, 5), 'Whole Foods', 'Food'),
    tx('Everyday Checking', -649, date(year, month, 6), 'Netflix', 'Entertainment'),
    tx('Everyday Checking', -1850, date(year, month, 7), 'City Power and Light', 'Utilities'),
    tx('Everyday Checking', -280, date(year, month, 8), 'Uber', 'Transportation'),
    tx('Everyday Checking', -999, date(year, month, 10), 'Fiber internet', 'Utilities'),
    tx('Everyday Checking', -1680, date(year, month, 12), 'Corner Grocer', 'Food'),
    tx('Everyday Checking', -1250, date(year, month, 16), 'Fuel Station', 'Transportation'),
    tx('Everyday Checking', -2450, date(year, month, 15), 'Amazon', 'Shopping'),
    tx('Everyday Checking', -900, date(year, month, 20), 'Cinema tickets', 'Entertainment'),
    tx('Everyday Checking', -150, date(year, month, 22), 'Metro card top-up', 'Transportation'),
    tx('Everyday Checking', -650, date(year, month, 24), 'Pharmacy', 'Healthcare'),
    tx('Everyday Checking', -1940, date(year, month, 19), 'Sunday brunch', 'Food'),
    tx('Everyday Checking', -1410, date(year, month, 26), 'Groceries and delivery', 'Food'),
    tx('Travel Card', -1200, date(year, month, 9), 'Bistro', 'Food'),
    tx('Travel Card', -840, date(year, month, 21), 'Museum tickets', 'Entertainment'),
    tx('High Yield Savings', 260, date(year, month, 28), 'Savings interest', 'Income')
  );

  if (month <= 10) {
    transactions.push(
      tx('Travel Card', -14500, date(year, month, 11), 'Flight booking', 'Travel'),
      tx('Travel Card', -9800, date(year, month, 13), 'Hotel booking', 'Travel')
    );
  }

  // A move to savings and a card payment, both as paired transfer legs.
  transactions.push(
    tx('Everyday Checking', -15000, date(year, month, 2), 'Transfer to savings', null, {
      transferId: `transfer-savings-${year}-${month}`,
      transferAccountId: 'High Yield Savings',
    }),
    tx('High Yield Savings', 15000, date(year, month, 2), 'Transfer from checking', null, {
      transferId: `transfer-savings-${year}-${month}`,
      transferAccountId: 'Everyday Checking',
    }),
    tx('Everyday Checking', -6000, date(year, month, 15), 'Travel Card payment', null, {
      transferId: `transfer-card-${year}-${month}`,
      transferAccountId: 'Travel Card',
    }),
    tx('Travel Card', 6000, date(year, month, 15), 'Payment from checking', null, {
      transferId: `transfer-card-${year}-${month}`,
      transferAccountId: 'Everyday Checking',
    }),
    tx('Everyday Checking', -5000, date(year, month, 5), 'Index portfolio contribution', null, {
      transferId: `transfer-invest-${year}-${month}`,
      transferAccountId: 'Index Portfolio',
    }),
    tx('Index Portfolio', 5000, date(year, month, 5), 'Contribution from checking', null, {
      transferId: `transfer-invest-${year}-${month}`,
      transferAccountId: 'Everyday Checking',
    })
  );
}

// The demo is dated 18 November 2026. Drop anything later in the month so the
// recent list never shows activity the user has not lived through yet.
const demoToday = date(2026, 11, 18);
for (let index = transactions.length - 1; index >= 0; index -= 1) {
  if (transactions[index].date > demoToday) transactions.splice(index, 1);
}

// One pending purchase and one uncategorised purchase, so those states show.
transactions.push(
  tx('Everyday Checking', -980, date(2026, 11, 17), 'Whole Foods', 'Food', { pending: true }),
  tx('Everyday Checking', -320, date(2026, 11, 9), 'Corner Grocer', null)
);

const accountTargets = {
  'Everyday Checking': { type: 'CHECKING', balance: 145000 },
  'High Yield Savings': { type: 'SAVINGS', balance: 312500 },
  'Travel Card': { type: 'CREDIT', balance: -16500 },
  'Index Portfolio': { type: 'INVESTMENT', balance: 92500 },
};

const categorySeeds = [
  { name: 'Income', color: '#2e7d32', icon: 'ArrowDownLeft', sortOrder: 0 },
  { name: 'Housing', color: '#141414', icon: 'Home', sortOrder: 1 },
  { name: 'Transportation', color: '#404040', icon: 'Car', sortOrder: 2 },
  { name: 'Food', color: '#6b6b6b', icon: 'Utensils', sortOrder: 3 },
  { name: 'Utilities', color: '#8a8a8a', icon: 'Zap', sortOrder: 4 },
  { name: 'Healthcare', color: '#525252', icon: 'HeartPulse', sortOrder: 5 },
  { name: 'Entertainment', color: '#737373', icon: 'Gamepad2', sortOrder: 6 },
  { name: 'Shopping', color: '#9a9a9a', icon: 'ShoppingBag', sortOrder: 7 },
  { name: 'Personal', color: '#3f3f3f', icon: 'User', sortOrder: 8 },
  { name: 'Education', color: '#8c8c8c', icon: 'GraduationCap', sortOrder: 9 },
  { name: 'Savings', color: '#a3a3a3', icon: 'PiggyBank', sortOrder: 10 },
  { name: 'Travel', color: '#767676', icon: 'Plane', sortOrder: 11 },
  { name: 'Other', color: '#b3b3b3', icon: 'MoreHorizontal', sortOrder: 12 },
];

async function main() {
  // Wipe every user; relations cascade to accounts, transactions, budgets,
  // categories, rules, goals, imports, sessions and preferences.
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash(DEMO.password, 12);

  const user = await prisma.user.create({
    data: {
      name: DEMO.name,
      email: DEMO.email,
      passwordHash,
      emailVerified: new Date(),
      preferences: {
        create: {
          theme: 'system',
          currency: DEMO.currency,
          emailNotifications: true,
          budgetAlerts: true,
          weeklySummary: false,
          monthlyReport: true,
        },
      },
    },
  });

  const categories = await prisma.category.createManyAndReturn({
    data: categorySeeds.map((category) => ({
      ...category,
      userId: user.id,
      isDefault: true,
    })),
  });
  const categoryId = new Map(categories.map((category) => [category.name, category.id]));

  const accounts = await prisma.account.createManyAndReturn({
    data: Object.entries(accountTargets).map(([name, config]) => ({
      userId: user.id,
      name,
      type: config.type,
      balance: 0,
      currency: DEMO.currency,
    })),
  });
  const accountId = new Map(accounts.map((account) => [account.name, account.id]));

  // Compute the posted flow first, then add one opening-balance adjustment per
  // account so the demo lands on clean, believable balances.
  const postedFlow = new Map();
  for (const entry of transactions) {
    if (entry.pending) continue;
    postedFlow.set(
      entry.account,
      (postedFlow.get(entry.account) ?? 0) + entry.amount
    );
  }

  for (const [name, config] of Object.entries(accountTargets)) {
    const opening = Number((config.balance - (postedFlow.get(name) ?? 0)).toFixed(2));
    transactions.push(
      tx(name, opening, date(2026, 5, 15), 'Opening balance', null, {
        isAdjustment: true,
        notes: 'Balance carried into the demo ledger',
      })
    );
  }

  await prisma.transaction.createMany({
    data: transactions.map((entry) => ({
      userId: user.id,
      accountId: accountId.get(entry.account),
      amount: entry.amount,
      date: entry.date,
      merchant: entry.merchant,
      notes: entry.notes,
      categoryId: entry.category ? categoryId.get(entry.category) ?? null : null,
      isRecurring: entry.isRecurring,
      pending: entry.pending,
      isAdjustment: entry.isAdjustment,
      transferId: entry.transferId ? `${entry.transferId}-${user.id.slice(-6)}` : null,
      transferAccountId: entry.transferAccountId
        ? accountId.get(entry.transferAccountId) ?? null
        : null,
    })),
  });

  for (const [name, config] of Object.entries(accountTargets)) {
    await prisma.account.update({
      where: { id: accountId.get(name) },
      data: { balance: config.balance },
    });
  }

  // Current-month budgets, with the spent column filled the way the API reads
  // it: posted expenses only, absolute values.
  const budgetSeeds = [
    { category: 'Housing', amount: 24000, rollover: false },
    { category: 'Food', amount: 9000, rollover: true },
    { category: 'Transportation', amount: 4000, rollover: false },
    { category: 'Utilities', amount: 3000, rollover: false },
    { category: 'Entertainment', amount: 4000, rollover: false },
    { category: 'Shopping', amount: 6000, rollover: false },
  ];

  const novStart = date(2026, 11, 1);
  const decStart = date(2026, 12, 1);
  for (const seed of budgetSeeds) {
    const spent = transactions
      .filter(
        (entry) =>
          entry.category === seed.category &&
          !entry.pending &&
          entry.amount < 0 &&
          entry.date >= novStart &&
          entry.date < decStart
      )
      .reduce((sum, entry) => sum + Math.abs(entry.amount), 0);

    await prisma.budget.create({
      data: {
        userId: user.id,
        categoryId: categoryId.get(seed.category),
        amount: seed.amount,
        month: 11,
        year: 2026,
        rollover: seed.rollover,
        rolloverAmount: 0,
        spent,
      },
    });
  }

  await prisma.goal.createMany({
    data: [
      {
        userId: user.id,
        accountId: accountId.get('High Yield Savings'),
        name: 'Emergency fund',
        targetAmount: 600000,
        targetDate: date(2027, 6, 30),
        notes: 'Six months of expenses, kept in the high yield account.',
      },
      {
        userId: user.id,
        accountId: accountId.get('Everyday Checking'),
        name: 'Japan trip',
        targetAmount: 250000,
        targetDate: date(2027, 3, 15),
        notes: 'Flights and two weeks in Tokyo and Kyoto.',
      },
    ],
  });

  await prisma.categorizationRule.createMany({
    data: [
      {
        userId: user.id,
        pattern: 'WHOLE FOODS',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId: categoryId.get('Food'),
        priority: 10,
        isActive: true,
      },
      {
        userId: user.id,
        pattern: 'NETFLIX',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId: categoryId.get('Entertainment'),
        priority: 10,
        isActive: true,
      },
      {
        userId: user.id,
        pattern: 'UBER',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId: categoryId.get('Transportation'),
        priority: 10,
        isActive: true,
      },
      {
        userId: user.id,
        pattern: 'Rent, Alder Street',
        matchType: 'EXACT',
        field: 'MERCHANT',
        categoryId: categoryId.get('Housing'),
        priority: 20,
        isActive: true,
        isRecurring: true,
        frequency: 'MONTHLY',
        amount: -22000,
        accountId: accountId.get('Everyday Checking'),
        nextDate: date(2026, 12, 3),
        startDate: date(2026, 6, 3),
      },
      {
        userId: user.id,
        pattern: 'Fiber internet',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId: categoryId.get('Utilities'),
        priority: 20,
        isActive: true,
        isRecurring: true,
        frequency: 'MONTHLY',
        amount: -999,
        accountId: accountId.get('Everyday Checking'),
        nextDate: date(2026, 12, 10),
        startDate: date(2026, 6, 10),
      },
      {
        userId: user.id,
        pattern: 'Gym membership',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId: categoryId.get('Personal'),
        priority: 20,
        isActive: true,
        isRecurring: true,
        frequency: 'MONTHLY',
        amount: -1499,
        accountId: accountId.get('Everyday Checking'),
        nextDate: date(2026, 12, 5),
        startDate: date(2026, 6, 5),
      },
    ],
  });

  await prisma.syncImport.create({
    data: {
      userId: user.id,
      accountId: accountId.get('Everyday Checking'),
      fileName: 'everyday-checking-nov-2026.csv',
      imported: 26,
      duplicates: 2,
      status: 'success',
      createdAt: date(2026, 11, 14),
    },
  });

  const counts = {
    accounts: await prisma.account.count({ where: { userId: user.id } }),
    transactions: await prisma.transaction.count({ where: { userId: user.id } }),
    categories: await prisma.category.count({ where: { userId: user.id } }),
    budgets: await prisma.budget.count({ where: { userId: user.id } }),
    goals: await prisma.goal.count({ where: { userId: user.id } }),
    rules: await prisma.categorizationRule.count({ where: { userId: user.id } }),
    imports: await prisma.syncImport.count({ where: { userId: user.id } }),
  };

  console.log('Demo ledger ready');
  console.log(`  name:     ${DEMO.name}`);
  console.log(`  email:    ${DEMO.email}`);
  console.log(`  password: ${DEMO.password}`);
  console.log(`  seeded:   ${JSON.stringify(counts)}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
