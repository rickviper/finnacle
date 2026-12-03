'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthNotice, AuthShell, authLinkClass } from '@/components/auth/auth-shell';
import { Loader2, Eye, EyeOff } from 'lucide-react';

const signInSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  code: z.string().optional(),
});

type SignInFormValues = z.infer<typeof signInSchema>;

/** Only same-origin absolute paths may be used after authentication. */
function safeCallbackPath(value: string): string {
  try {
    const destination = new URL(value, window.location.origin);
    if (!value.startsWith('/') || destination.origin !== window.location.origin) {
      return '/dashboard';
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return '/dashboard';
  }
}

function SignInForm() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard';
  const error = searchParams.get('error');
  const registered = searchParams.get('registered') === 'true';

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState('');
  // When the credentials step reports a two-factor requirement, the code
  // field is revealed and the same form collects it.
  const [requires2FA, setRequires2FA] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<SignInFormValues>({
    resolver: zodResolver(signInSchema),
  });

  const completeSignIn = async (code?: string) => {
    const { email, password } = getValues();
    const result = await signIn('credentials', {
      email,
      password,
      ...(code ? { code } : {}),
      redirect: false,
    });

    if (result?.error) {
      setFormError(
        code
          ? 'Invalid authentication code'
          : 'Invalid email or password'
      );
      return;
    }

    // A full navigation is intentional. A client-side push can re-use a
    // prefetched /dashboard redirect from before the session cookie existed,
    // which leaves the user on the sign-in screen until they reload. URL
    // parsing also rejects //host and backslash variants, not just http(s).
    window.location.assign(safeCallbackPath(callbackUrl));
  };

  const onSubmit = async (data: SignInFormValues) => {
    setIsLoading(true);
    setFormError('');

    try {
      if (requires2FA) {
        if (!data.code || !data.code.trim()) {
          setFormError('Enter the code from your authenticator app');
          return;
        }
        await completeSignIn(data.code.trim());
        return;
      }

      // First step: verify the credentials and ask whether this account
      // needs a TOTP code. The challenge endpoint checks the password, so
      // its answer leaks nothing about other accounts.
      const challengeRes = await fetch('/api/auth/2fa/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.email, password: data.password }),
      });

      if (challengeRes.status === 401) {
        setFormError('Invalid email or password');
        return;
      }

      if (challengeRes.status === 429) {
        const body = await challengeRes.json().catch(() => null);
        setFormError(body?.error ?? 'Too many attempts. Please try again later.');
        return;
      }

      if (!challengeRes.ok) {
        setFormError('Something went wrong. Please try again.');
        return;
      }

      const challenge = await challengeRes.json();
      if (challenge.requires2FA) {
        setRequires2FA(true);
        setFormError('');
        return;
      }

      await completeSignIn();
    } catch {
      setFormError('Something went wrong. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell
      title="Sign in."
      intro="Enter your email and password to open your ledger."
      footer={
        <p>
          New to Finnacle?{' '}
          <Link href="/auth/signup" className={authLinkClass}>
            Create an account
          </Link>
        </p>
      }
    >
      <div className="space-y-6">
        {registered && !formError && !error && (
          <AuthNotice variant="confirmed">Account created. Sign in to continue.</AuthNotice>
        )}

        {(error || formError) && (
          <AuthNotice data-testid="signin-error">{formError || error}</AuthNotice>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {requires2FA && (
            <div className="space-y-2">
              <Label htmlFor="code">Authentication code</Label>
              <Input
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456 or a recovery code"
                className="h-11"
                data-testid="twofactor-code"
                autoFocus
                {...register('code')}
                disabled={isLoading}
              />
              <p className="text-sm leading-relaxed text-muted-foreground">
                Enter the 6-digit code from your authenticator app, or one of
                your recovery codes.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@yourdomain.com"
              autoComplete="email"
              spellCheck={false}
              className="h-11"
              {...register('email')}
              disabled={isLoading || requires2FA}
              aria-invalid={errors.email ? 'true' : 'false'}
              data-testid="signin-email"
            />
            {errors.email && (
              <p className="text-sm text-negative">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                autoComplete={requires2FA ? 'off' : 'current-password'}
                className="h-11 pr-12"
                {...register('password')}
                disabled={isLoading || requires2FA}
                aria-invalid={errors.password ? 'true' : 'false'}
                data-testid="signin-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-sm text-negative">{errors.password.message}</p>
            )}
          </div>

          <Button
            type="submit"
            className="h-11 w-full"
            disabled={isLoading}
            data-testid="signin-submit"
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Signing in
              </>
            ) : requires2FA ? (
              'Verify code'
            ) : (
              'Sign in'
            )}
          </Button>
        </form>
      </div>
    </AuthShell>
  );
}

export default SignInForm;
