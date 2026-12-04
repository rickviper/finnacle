import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { withUserWriteLock } from '@/lib/write-lock';
import { scenarioInputSchema } from '@/lib/foresight/schema';
import { buildForesightSnapshot } from '@/lib/foresight/snapshot';
import { findOverrideIssues, presentScenario } from '@/lib/foresight/store';

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const scenarios = await prisma.foresightScenario.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({
      scenarios: scenarios.map((scenario) => presentScenario(scenario)),
    });
  } catch (error) {
    console.error('GET /api/foresight/scenarios error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = scenarioInputSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const issues = await findOverrideIssues(session.user.id, parsed.data.overrides);
    if (issues.length > 0) {
      return NextResponse.json(
        { error: 'Scenario contains invalid references', issues },
        { status: 400 }
      );
    }

    const scenario = await withUserWriteLock(session.user.id, async () => {
      const snapshot = await buildForesightSnapshot(session.user.id);
      const baseAt = new Date(snapshot.baseAt);
      return prisma.foresightScenario.create({
        data: {
          userId: session.user.id,
          name: parsed.data.name,
          baseAt,
          baseRevision: snapshot.baseRevision,
          baselineSnapshot: JSON.stringify(snapshot),
          overrides: JSON.stringify(parsed.data.overrides),
          horizonMonths: parsed.data.horizonMonths,
        },
      });
    });

    return NextResponse.json({ scenario: presentScenario(scenario, true) }, { status: 201 });
  } catch (error) {
    console.error('POST /api/foresight/scenarios error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
