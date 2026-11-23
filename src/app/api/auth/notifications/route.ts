import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { z } from 'zod';
import { getPreferences, updatePreferences } from '@/lib/preferences';

const notificationSchema = z.object({
  emailNotifications: z.boolean(),
  budgetAlerts: z.boolean(),
  weeklySummary: z.boolean(),
  monthlyReport: z.boolean(),
});

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const preferences = await getPreferences(session.user.id);
    return NextResponse.json({
      preferences: {
        emailNotifications: preferences.emailNotifications,
        budgetAlerts: preferences.budgetAlerts,
        weeklySummary: preferences.weeklySummary,
        monthlyReport: preferences.monthlyReport,
      },
    });
  } catch (error) {
    console.error('GET /api/auth/notifications error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = notificationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const preferences = await updatePreferences(session.user.id, parsed.data);

    return NextResponse.json({
      success: true,
      preferences: {
        emailNotifications: preferences.emailNotifications,
        budgetAlerts: preferences.budgetAlerts,
        weeklySummary: preferences.weeklySummary,
        monthlyReport: preferences.monthlyReport,
      },
    });
  } catch (error) {
    console.error('PUT /api/auth/notifications error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
