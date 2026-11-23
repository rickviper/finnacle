'use client';

import {
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';
import { categoryColorForTheme, cn } from '@/lib/utils';
import { isSupportedCurrency } from '@/lib/currencies';
import { useCurrency } from '@/components/currency-provider';
import { useIsDark } from '@/hooks/use-is-dark';

interface ChartWrapperProps {
  children: React.ReactNode;
  title: string;
  description?: string;
  className?: string;
  /** Use when the surrounding screen already supplies the heading. */
  hideHeader?: boolean;
  'data-testid'?: string;
}

export function ChartWrapper({
  children,
  title,
  description,
  className,
  hideHeader = false,
  'data-testid': testId,
}: ChartWrapperProps) {
  return (
    <div className={cn('space-y-2', className)} data-testid={testId}>
      {!hideHeader && (
        <div>
          <h3 className="text-sm font-medium text-foreground">{title}</h3>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
      )}
      {/* role="img" + aria-label exposes the chart as a single labelled graphic */}
      <div className="h-64" role="img" aria-label={description ? `${title}. ${description}` : title}>
        {children}
      </div>
    </div>
  );
}

/*
  Achromatic ledger charts: ink is the default series colour, the semantic
  green carries income, and grey is the comparison. Category slices use the
  user's own category colours when they exist; the fallback ladder is
  greys, never a rainbow.
*/
const greyLadder = [
  '#141414',
  '#6b6b6b',
  '#a3a3a3',
  '#d4d4d4',
  '#8a8a8a',
  '#525252',
  '#c2c2c2',
  '#767676',
  '#e0e0e0',
  '#9a9a9a',
];

/*
  Charts re-render on every dashboard refetch, so the library's 1.5s draw
  animation is off: figures that change by a pixel should not replay a
  cinematic entrance each time.
*/
const noAnimation = { isAnimationActive: false } as const;

/*
  Money in tooltips and axis ticks follows the user's preferred currency.
  Reading it through useCurrency keeps the figures reactive: when the
  currency changes in settings, the charts re-render with the new symbol.
*/
function formatMoney(value: number, code: string): string {
  const currency = isSupportedCurrency(code) ? code : 'INR';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return value.toFixed(2);
  }
}

/** Just the symbol ("$" or "\u20B9"), for compact axis ticks. */
function currencySymbol(code: string): string {
  const currency = isSupportedCurrency(code) ? code : 'INR';
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? '$';
  } catch {
    return '$';
  }
}

const tooltipStyle = {
  backgroundColor: 'var(--popover)',
  border: '1px solid var(--border)',
  borderRadius: '8px',
  fontSize: '12px',
  color: 'var(--foreground)',
} as const;

/*
  The tooltip is pinned to the chart's top-left corner instead of chasing the
  cursor: the hovered data point updates its contents, but it never swings
  around or flickers as the pointer crosses the series. Rows are labelled
  with the series name so a two-series tooltip reads like a ledger line.
*/
function useFixedTooltip() {
  const { currency } = useCurrency();
  return {
    contentStyle: tooltipStyle,
    itemStyle: { padding: '2px 0', color: 'var(--foreground)' },
    labelStyle: { fontWeight: 600, marginBottom: 4, color: 'var(--foreground)' },
    position: { x: 16, y: 16 },
    formatter: (value: unknown, name: unknown) => [
      formatMoney(Number(value), currency),
      String(name),
    ],
  };
}

/* No static slice labels on the pie: with many categories they collide with
   each other and the legend. The legend, the fixed hover tooltip and the
   header total carry the detail instead. */

const axisProps = {
  stroke: 'var(--muted-foreground)',
  fontSize: 12,
  tickLine: false,
  axisLine: false,
} as const;

const gridProps = {
  stroke: 'var(--grid)',
  vertical: false,
} as const;

/** Thousands formatter bound to a currency, keeping the minus sign in place. */
const makeThousands = (code: string) => (v: number): string => {
  const k = Math.abs(v) / 1000;
  const body = Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  return v < 0 ? `-${currencySymbol(code)}${body}` : `${currencySymbol(code)}${body}`;
};

/*
  The pie's legend: one compact centred row of dot + name + share, so a
  many-category doughnut reads without colliding labels. Shares come from
  the chart's own data, not Recharts' payload.
*/
function PieLegendContent(props: {
  payload?: Array<{
    value?: string;
    color?: string;
    payload?: { amount?: number };
  }>;
}) {
  const items = props.payload ?? [];
  const total = items.reduce((sum, e) => sum + Math.abs(e.payload?.amount ?? 0), 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1">
      {items.map((entry) => {
        const amount = Math.abs(entry.payload?.amount ?? 0);
        const pct = total > 0 ? Math.round((amount / total) * 100) : 0;
        return (
          <span
            key={entry.value}
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: entry.color }}
              aria-hidden="true"
            />
            {entry.value}
            <span className="num">{pct}%</span>
          </span>
        );
      })}
    </div>
  );
}

export function SpendingByCategoryChart({ data, className, hideHeader }: { data: Array<{ category: string; amount: number; color: string }>; className?: string; hideHeader?: boolean }) {
  const { currency } = useCurrency();
  const fixedTooltip = useFixedTooltip();
  const isDark = useIsDark();
  const total = data.reduce((sum, d) => sum + d.amount, 0);
  return (
    <ChartWrapper
      title="Spending by Category"
      description={`Total: ${formatMoney(total, currency)}`}
      className={className}
      hideHeader={hideHeader}
      data-testid="spending-chart-container"
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={100}
            paddingAngle={2}
            dataKey="amount"
            nameKey="category"
            {...noAnimation}
          >
            {data.map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={categoryColorForTheme(
                  entry.color || greyLadder[index % greyLadder.length],
                  isDark
                )}
              />
            ))}
          </Pie>
          <Tooltip
            labelFormatter={(name) => name}
            {...fixedTooltip}
            /* Pie rows are always "Amount"; the slice's category name is the
               tooltip header (tests pin this copy). */
            formatter={(value) => [formatMoney(Number(value), currency), 'Amount']}
          />
          <Legend
            verticalAlign="bottom"
            content={<PieLegendContent />}
          />
        </PieChart>
      </ResponsiveContainer>
    </ChartWrapper>
  );
}

export function CashFlowChart({ data, className, hideHeader }: { data: Array<{ month: string; income: number; expense: number }>; className?: string; hideHeader?: boolean }) {
  const { currency } = useCurrency();
  const fixedTooltip = useFixedTooltip();
  const thousands = makeThousands(currency);
  return (
    <ChartWrapper
      title="Monthly Cash Flow"
      description="Income vs Expenses over time"
      className={className}
      hideHeader={hideHeader}
      data-testid="cash-flow-chart-container"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...axisProps} tickFormatter={thousands} />
          <Tooltip
            labelFormatter={(name) => name}
            {...fixedTooltip}
          />
          <Legend />
          {/* Income is green, expenses red, consistently with the ledger. */}
          <Area
            type="monotone"
            dataKey="income"
            name="Income"
            stroke="var(--positive)"
            fill="var(--positive)"
            fillOpacity={0.12}
            {...noAnimation}
          />
          <Area
            type="monotone"
            dataKey="expense"
            name="Expenses"
            stroke="var(--negative)"
            fill="var(--negative)"
            fillOpacity={0.1}
            {...noAnimation}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartWrapper>
  );
}

export function NetWorthChart({ data, className, hideHeader }: { data: Array<{ month: string; netWorth: number }>; className?: string; hideHeader?: boolean }) {
  const { currency } = useCurrency();
  const fixedTooltip = useFixedTooltip();
  const thousands = makeThousands(currency);
  return (
    <ChartWrapper
      title="Net Worth Trend"
      description="Total assets minus liabilities"
      className={className}
      hideHeader={hideHeader}
      data-testid="net-worth-chart-container"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...axisProps} tickFormatter={thousands} />
          <Tooltip
            labelFormatter={(name) => name}
            {...fixedTooltip}
          />
          <Line
            type="monotone"
            dataKey="netWorth"
            name="Net Worth"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={{ fill: 'var(--chart-1)', strokeWidth: 2, r: 4 }}
            activeDot={{ r: 6, fill: 'var(--chart-1)' }}
            {...noAnimation}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartWrapper>
  );
}

export function IncomeExpenseBarChart({ data, className, hideHeader }: { data: Array<{ month: string; income: number; expense: number }>; className?: string; hideHeader?: boolean }) {
  const { currency } = useCurrency();
  const fixedTooltip = useFixedTooltip();
  const thousands = makeThousands(currency);
  return (
    <ChartWrapper
      title="Income vs Expenses"
      description="Monthly comparison"
      className={className}
      hideHeader={hideHeader}
      data-testid="income-expense-chart-container"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...axisProps} tickFormatter={thousands} />
          <Tooltip
            labelFormatter={(name) => name}
            {...fixedTooltip}
            cursor={{ fill: 'var(--muted)' }}
          />
          <Legend />
          <Bar
            dataKey="income"
            name="Income"
            fill="var(--positive)"
            radius={[4, 4, 0, 0]}
            {...noAnimation}
          />
          <Bar
            dataKey="expense"
            name="Expenses"
            fill="var(--negative)"
            radius={[4, 4, 0, 0]}
            {...noAnimation}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartWrapper>
  );
}
