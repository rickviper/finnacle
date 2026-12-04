'use client';

import {
  Line,
  LineChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartWrapper } from '@/components/charts';
import { useCurrency } from '@/components/currency-provider';
import type { ProjectionResult } from '@/lib/foresight/types';

interface ProjectionChartProps {
  current: ProjectionResult;
  scenario: ProjectionResult;
}

export function ProjectionChart({ current, scenario }: ProjectionChartProps) {
  const { currency } = useCurrency();
  const data = scenario.months.map((month, index) => ({
    month: month.key,
    current: current.months[index]?.closingNetWorth ?? 0,
    scenario: month.closingNetWorth,
  }));
  const money = (value: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);

  return (
    <ChartWrapper
      title="Current path versus scenario"
      description="Projected net worth by month"
      data-testid="foresight-projection-chart"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 24, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis
            stroke="var(--muted-foreground)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            tickFormatter={money}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--popover)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              color: 'var(--foreground)',
            }}
            formatter={(value, name) => [money(Number(value)), String(name)]}
          />
          <Legend />
          <Line
            type="monotone"
            dataKey="current"
            name="Current path"
            stroke="var(--chart-2)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="scenario"
            name="Scenario"
            stroke="var(--positive)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartWrapper>
  );
}
