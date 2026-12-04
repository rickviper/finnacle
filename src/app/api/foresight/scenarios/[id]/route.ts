import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { horizonMonthsSchema, scenarioOverridesSchema } from '@/lib/foresight/schema';
import { findOverrideIssues, findScenario, presentScenario } from '@/lib/foresight/store';

const scenarioPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  horizonMonths: horizonMonthsSchema.optional(),
  overrides: scenarioOverridesSchema.optional(),
});

export async function GET(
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
    return NextResponse.json({ scenario: presentScenario(scenario, true) });
  } catch (error) {
    console.error('GET /api/foresight/scenarios/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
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

    const parsed = scenarioPatchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    if (parsed.data.overrides) {
      const issues = await findOverrideIssues(session.user.id, parsed.data.overrides);
      if (issues.length > 0) {
        return NextResponse.json(
          { error: 'Scenario contains invalid references', issues },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.foresightScenario.update({
      where: { id: scenario.id },
      data: {
        name: parsed.data.name,
        horizonMonths: parsed.data.horizonMonths,
        overrides: parsed.data.overrides
          ? JSON.stringify(parsed.data.overrides)
          : undefined,
      },
    });
    return NextResponse.json({ scenario: presentScenario(updated, true) });
  } catch (error) {
    console.error('PATCH /api/foresight/scenarios/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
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

    await prisma.foresightScenario.delete({ where: { id: scenario.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/foresight/scenarios/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
