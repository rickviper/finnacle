'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, ShieldOff, MonitorSmartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';

interface TwoFactorStatus {
  enabled: boolean;
  pending?: boolean;
  recoveryCodesRemaining: number;
}

interface SetupPayload {
  secret: string;
  uri: string;
  qrCodeDataUrl: string;
}

interface ActiveSession {
  id: string;
  device: string;
  ipAddress: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

/**
 * The Security tab: two-factor authentication management and the list of
 * active sessions. These endpoints used to ship behind a "Coming soon"
 * label; the UI is now the real thing.
 */
export function SecuritySettings() {
  const { toast } = useToast();

  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [setup, setSetup] = useState<SetupPayload | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  // Disable flow
  const [showDisable, setShowDisable] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  // Sessions
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/2fa/status');
      if (res.ok) {
        setStatus(await res.json());
      }
    } catch {
      // Keep whatever state we have; the retry button covers failures.
    }
  }, []);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await fetch('/api/auth/sessions');
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch {
      // Ignore; the list simply stays empty.
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    void loadSessions();
  }, [loadStatus, loadSessions]);

  const handleStartSetup = async () => {
    setBusy('setup');
    try {
      const res = await fetch('/api/auth/2fa/setup', { method: 'POST' });
      if (res.ok) {
        setSetup(await res.json());
        setCode('');
      } else {
        toast({ title: 'Error', description: 'Failed to start two-factor setup', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to start two-factor setup', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmSetup = async () => {
    if (!code.trim()) {
      toast({ title: 'Error', description: 'Enter the code from your authenticator app', variant: 'destructive' });
      return;
    }
    setBusy('confirm');
    try {
      const res = await fetch('/api/auth/2fa/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        setRecoveryCodes(body?.recoveryCodes ?? []);
        setSetup(null);
        setCode('');
        await loadStatus();
        toast({ title: 'Two-factor authentication enabled' });
      } else {
        toast({
          title: 'Error',
          description: body?.error ?? 'Invalid verification code',
          variant: 'destructive',
        });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to confirm two-factor setup', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const handleDisable = async () => {
    setBusy('disable');
    try {
      const res = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: disablePassword, code: disableCode.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        setShowDisable(false);
        setDisablePassword('');
        setDisableCode('');
        await loadStatus();
        toast({ title: 'Two-factor authentication disabled' });
      } else {
        toast({
          title: 'Error',
          description: body?.error ?? 'Failed to disable two-factor authentication',
          variant: 'destructive',
        });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to disable two-factor authentication', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const handleRevokeOthers = async () => {
    setBusy('revoke-others');
    try {
      const res = await fetch('/api/auth/sessions/revoke-others', { method: 'POST' });
      if (res.ok) {
        const { revoked } = await res.json();
        toast({ title: `Signed out ${revoked} other device${revoked === 1 ? '' : 's'}` });
        await loadSessions();
      } else {
        toast({ title: 'Error', description: 'Failed to sign out other devices', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to sign out other devices', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="security-settings">
      <Card>
        <CardHeader>
          <CardTitle>Two-Factor Authentication</CardTitle>
          <CardDescription>Add an extra layer of security to your account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === null ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : recoveryCodes ? (
            <div className="space-y-3">
              <p className="font-medium">Save your recovery codes</p>
              <p className="text-sm text-muted-foreground">
                Each code works exactly once if you lose access to your
                authenticator app. They are shown only this once.
              </p>
              <div className="grid grid-cols-2 gap-2 max-w-xs font-mono text-sm" data-testid="recovery-codes">
                {recoveryCodes.map((rc) => (
                  <span key={rc} className="p-2 border rounded text-center">{rc}</span>
                ))}
              </div>
              <Button onClick={() => setRecoveryCodes(null)} data-testid="recovery-codes-done">
                I&apos;ve saved them
              </Button>
            </div>
          ) : setup ? (
            <div className="space-y-4" data-testid="twofactor-setup">
              <p className="text-sm text-muted-foreground">
                Scan this QR code with your authenticator app (Google
                Authenticator, 1Password, Authy…), then enter the 6-digit code
                it shows.
              </p>
              <div className="flex flex-col items-center gap-3">
                {/* A local data URL from the setup endpoint; next/image does
                    not handle data URIs, so a plain img is correct here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={setup.qrCodeDataUrl}
                  alt="Two-factor QR code"
                  width={240}
                  height={240}
                  className="border rounded"
                  data-testid="twofactor-qr"
                />
                <p className="text-xs text-muted-foreground break-all max-w-sm">
                  Or enter this secret manually: <code className="font-mono">{setup.secret}</code>
                </p>
              </div>
              <div className="space-y-2 max-w-xs">
                <Label htmlFor="twofactor-confirm-code">Verification code</Label>
                <Input
                  id="twofactor-confirm-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  disabled={busy === 'confirm'}
                  data-testid="twofactor-confirm-code"
                />
              </div>
              <div className="flex gap-2">
                <Button onClick={handleConfirmSetup} disabled={busy === 'confirm'} data-testid="twofactor-confirm-button">
                  {busy === 'confirm' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                  Confirm
                </Button>
                <Button
                  variant="outline"
                  onClick={() => { setSetup(null); setCode(''); void loadStatus(); }}
                  disabled={busy === 'confirm'}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : status.enabled ? (
            <div className="space-y-4" data-testid="twofactor-enabled">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-positive" />
                    Enabled
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {status.recoveryCodesRemaining} recovery code{status.recoveryCodesRemaining === 1 ? '' : 's'} remaining
                  </p>
                </div>
                <Button variant="outline" onClick={() => setShowDisable(!showDisable)} data-testid="twofactor-disable-toggle">
                  <ShieldOff className="mr-2 h-4 w-4" />
                  Disable 2FA
                </Button>
              </div>

              {showDisable && (
                <div className="space-y-3 p-4 border rounded-lg" data-testid="twofactor-disable-form">
                  <div className="space-y-2 max-w-sm">
                    <Label htmlFor="disable-password">Current password</Label>
                    <Input
                      id="disable-password"
                      type="password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      autoComplete="current-password"
                      disabled={busy === 'disable'}
                    />
                  </div>
                  <div className="space-y-2 max-w-sm">
                    <Label htmlFor="disable-code">Authenticator code</Label>
                    <Input
                      id="disable-code"
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      placeholder="123456"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      disabled={busy === 'disable'}
                    />
                  </div>
                  <Button variant="destructive" onClick={handleDisable} disabled={busy === 'disable'} data-testid="twofactor-disable-button">
                    {busy === 'disable' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Turn off two-factor authentication
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Authenticator App</p>
                <p className="text-sm text-muted-foreground">
                  {status.pending
                    ? 'A setup was started but not confirmed. Finish it to turn 2FA on.'
                    : 'Use an authenticator app for 2FA'}
                </p>
              </div>
              <Button variant="outline" onClick={handleStartSetup} disabled={busy === 'setup'} data-testid="twofactor-setup-button">
                {busy === 'setup' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {status.pending ? 'Resume setup' : 'Set Up 2FA'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Active Sessions</CardTitle>
              <CardDescription>Manage your active login sessions</CardDescription>
            </div>
            <Button
              variant="outline"
              onClick={handleRevokeOthers}
              disabled={busy === 'revoke-others'}
              data-testid="revoke-others-button"
            >
              {busy === 'revoke-others' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <MonitorSmartphone className="mr-2 h-4 w-4" />
              )}
              Sign out other devices
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {sessionsLoading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active sessions found.</p>
          ) : (
            <div className="space-y-3" data-testid="session-list">
              {sessions.map((s, idx) => (
                <div key={s.id}>
                  {idx > 0 && <Separator className="mb-3" />}
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium flex items-center gap-2">
                        {s.device}
                        {s.current && <Badge variant="outline" className="text-xs">This device</Badge>}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {s.ipAddress ?? 'Unknown IP'} • signed in{' '}
                        {format(new Date(s.createdAt), 'MMM d, yyyy HH:mm')} • last
                        active {format(new Date(s.lastSeenAt), 'MMM d, yyyy HH:mm')}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
