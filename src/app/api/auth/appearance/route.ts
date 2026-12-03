import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { z } from 'zod';
import {
  THEME_COOKIE,
  THEMES,
  Theme,
  getPreferences,
  updatePreferences,
} from '@/lib/preferences';
import {
  convertUserCurrency,
  getFallbackRate,
  getLatestRate,
} from '@/lib/fx';
import {
  SUPPORTED_CURRENCIES,
  isSupportedCurrency,
} from '@/lib/currencies';

const appearanceSchema = z.object({
  theme: z.enum(THEMES as [Theme, ...Theme[]]),
  currency: z.enum(SUPPORTED_CURRENCIES),
  // Manual conversion rate (1 unit of the old currency in the new one), used
  // when the user prefers not to rely on the live rate source.
  rate: z.number().positive().optional(),
});

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const preferences = await getPreferences(session.user.id);
    return NextResponse.json({ preferences });
  } catch (error) {
    console.error('GET /api/auth/appearance error:', error);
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
    const parsed = appearanceSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    // A currency change converts every amount the user already stored,
    // including goal targets. The rate comes from the live source; when it is
    // unreachable and no manual rate was given, the request is held back so
    // the client can ask the user for one.
    const current = await getPreferences(session.user.id);
    const to = parsed.data.currency;
    let rate: number | null = null;
    let converted = false;

    if (current.currency !== to && isSupportedCurrency(current.currency)) {
      const from = current.currency;
      rate = parsed.data.rate ?? (await getLatestRate(from, to));
      if (rate === null) {
        return NextResponse.json(
          {
            needsRate: true,
            from,
            to,
            suggestedRate: getFallbackRate(from, to),
          },
          { status: 409 }
        );
      }

      // Amounts and the currency preference move in one transaction. Do not
      // save the new preference before this succeeds: a failed conversion
      // must leave the whole ledger in its old, internally consistent state.
      converted = await convertUserCurrency(session.user.id, from, to, rate);
      if (!converted) {
        return NextResponse.json(
          { error: 'Currency changed in another request. Reload and try again.' },
          { status: 409 }
        );
      }
    }

    // Conversion already saved the currency. Updating only the theme here
    // avoids overwriting a newer currency chosen by a concurrent request.
    const preferences = await updatePreferences(session.user.id, {
      theme: parsed.data.theme,
      ...(rate === null ? { currency: to } : {}),
    });

    // Mirror the theme into a cookie so the server can render the correct
    // colour scheme on the very first paint (no flash of the wrong theme).
    const response = NextResponse.json({ success: true, preferences, converted, rate });
    response.cookies.set(THEME_COOKIE, preferences.theme, {
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      sameSite: 'lax',
    });

    return response;
  } catch (error) {
    console.error('PUT /api/auth/appearance error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
