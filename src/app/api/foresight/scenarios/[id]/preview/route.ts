import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { projectForesight } from '@/lib/foresight/engine';
import { findOverrideIssues, findScenario, presentScenario } from '@/lib/foresight/store';
import type { ForesightSnapshot } from '@/lib/foresight/types';

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const scenario = await findScenario(session.user.id, id);
    if (!scenario) {
      return NextResponse.json({ error: 'Scenario not found' }, { status: 404 });
    }

    const overrides = JSON.parse(scenario.overrides) as Parameters<typeof findOverrideIssues>[1];
    const issues = await findOverrideIssues(session.user.id, overrides);
    if (issues.length > 0) {
      return NextResponse.json(
        {
          error: 'Scenario references records that no longer exist. Review it before previewing.',
          requiresReview: true,
          issues,
        },
        { status: 409 }
      );
    }

    const result = projectForesight(
      JSON.parse(scenario.baselineSnapshot) as ForesightSnapshot,
      overrides,
      { horizonMonths: scenario.horizonMonths }
    );
    return NextResponse.json({ scenario: presentScenario(scenario), result });
  } catch (error) {
    console.error('POST /api/foresight/scenarios/[id]/preview error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
