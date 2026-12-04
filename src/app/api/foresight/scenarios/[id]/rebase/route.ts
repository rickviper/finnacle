import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { withUserWriteLock } from '@/lib/write-lock';
import { buildForesightSnapshot } from '@/lib/foresight/snapshot';
import { findOverrideIssues, findScenario, presentScenario } from '@/lib/foresight/store';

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
          error: 'Scenario references deleted records. Remove those overrides before rebasing.',
          requiresReview: true,
          issues,
        },
        { status: 409 }
      );
    }

    const updated = await withUserWriteLock(session.user.id, async () => {
      const snapshot = await buildForesightSnapshot(session.user.id);
      return prisma.foresightScenario.update({
        where: { id: scenario.id },
        data: {
          baseAt: new Date(snapshot.baseAt),
          baseRevision: snapshot.baseRevision,
          baselineSnapshot: JSON.stringify(snapshot),
        },
      });
    });

    return NextResponse.json({ scenario: presentScenario(updated, true) });
  } catch (error) {
    console.error('POST /api/foresight/scenarios/[id]/rebase error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
