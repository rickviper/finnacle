'use client';

import { useState, useEffect, useRef } from 'react';
import { Loader2, User, Mail, Lock, Bell, Palette, Save, Check, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { signOut, useSession } from 'next-auth/react';
import { SecuritySettings } from '@/components/settings/SecuritySettings';
import { SUPPORTED_CURRENCIES } from '@/lib/currencies';
import { useCurrency } from '@/components/currency-provider';

const profileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(8, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ProfileForm = z.infer<typeof profileSchema>;
type PasswordForm = z.infer<typeof passwordSchema>;

const notificationSchema = z.object({
  emailNotifications: z.boolean(),
  budgetAlerts: z.boolean(),
  weeklySummary: z.boolean(),
  monthlyReport: z.boolean(),
});

type NotificationForm = z.infer<typeof notificationSchema>;

const appearanceSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']),
  currency: z.string().default('INR'),
});

type AppearanceFormInput = z.input<typeof appearanceSchema>;
type AppearanceForm = z.output<typeof appearanceSchema>;

export default function SettingsPage() {
  const { data: session } = useSession({ required: true });
  const { toast } = useToast();
  const { refresh: refreshCurrency } = useCurrency();

  const [activeTab, setActiveTab] = useState<'profile' | 'notifications' | 'appearance' | 'security' | 'danger'>('profile');
  const [saving, setSaving] = useState<string | null>(null);

  // Holds a currency change until the user supplies a conversion rate, shown
  // when the live rate source is unreachable (offline use).
  const [rateRequest, setRateRequest] = useState<{
    theme: 'light' | 'dark' | 'system';
    currency: string;
    from: string;
    to: string;
    suggestedRate: number;
  } | null>(null);
  const [manualRate, setManualRate] = useState('');

  // The preferences load finishes after the page is interactive. When it does,
  // it must not overwrite a choice the user already made, so every field
  // tracks whether it has been touched.
  const touched = useRef<Record<string, boolean>>({});
  const markTouched = (field: string) => {
    touched.current[field] = true;
  };

  const profileForm = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: session?.user?.name || '',
      email: session?.user?.email || '',
    },
  });

  const passwordForm = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const notificationForm = useForm<NotificationForm>({
    resolver: zodResolver(notificationSchema),
    defaultValues: {
      emailNotifications: true,
      budgetAlerts: true,
      weeklySummary: false,
      monthlyReport: true,
    },
  });

  const appearanceForm = useForm<AppearanceFormInput, unknown, AppearanceForm>({
    resolver: zodResolver(appearanceSchema),
    defaultValues: {
      theme: 'system',
      currency: 'INR',
    },
  });

  // useWatch subscribes to a single field, which the React Compiler can
  // memoise safely (unlike form.watch()).
  const watchedTheme = useWatch({ control: appearanceForm.control, name: 'theme' });
  const watchedCurrency = useWatch({
    control: appearanceForm.control,
    name: 'currency',
  });
  const watchedEmailNotifications = useWatch({
    control: notificationForm.control,
    name: 'emailNotifications',
  });
  const watchedBudgetAlerts = useWatch({
    control: notificationForm.control,
    name: 'budgetAlerts',
  });
  const watchedWeeklySummary = useWatch({
    control: notificationForm.control,
    name: 'weeklySummary',
  });
  const watchedMonthlyReport = useWatch({
    control: notificationForm.control,
    name: 'monthlyReport',
  });

  // Load the saved preferences so the forms show the user's actual settings
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [appearanceRes, notificationsRes] = await Promise.all([
          fetch('/api/auth/appearance'),
          fetch('/api/auth/notifications'),
        ]);
        if (cancelled) return;

        if (appearanceRes.ok) {
          const { preferences } = await appearanceRes.json();
          const current = appearanceForm.getValues();
          // Keep whatever the user already picked, fill in the rest.
          appearanceForm.reset({
            theme: touched.current.theme ? current.theme : (preferences.theme ?? 'system'),
            currency: touched.current.currency
              ? current.currency
              : (preferences.currency ?? 'INR'),
          });
        }
        if (notificationsRes.ok) {
          const { preferences } = await notificationsRes.json();
          const current = notificationForm.getValues();
          notificationForm.reset({
            emailNotifications: touched.current.emailNotifications
              ? current.emailNotifications
              : preferences.emailNotifications,
            budgetAlerts: touched.current.budgetAlerts
              ? current.budgetAlerts
              : preferences.budgetAlerts,
            weeklySummary: touched.current.weeklySummary
              ? current.weeklySummary
              : preferences.weeklySummary,
            monthlyReport: touched.current.monthlyReport
              ? current.monthlyReport
              : preferences.monthlyReport,
          });
        }
      } catch {
        // Keep the defaults if preferences cannot be loaded
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The session arrives after the first render, so fill the profile fields once
  // it does. Fields the user has already edited are left alone.
  useEffect(() => {
    if (!session?.user) return;
    const current = profileForm.getValues();
    profileForm.reset({
      name: touched.current.name ? current.name : session.user.name ?? '',
      email: touched.current.email ? current.email : session.user.email ?? '',
    });
  }, [session, profileForm]);

  const handleProfileSubmit = async (data: ProfileForm) => {
    setSaving('profile');
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        toast({ title: 'Profile updated' });
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to update profile', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to update profile', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const handlePasswordSubmit = async (data: PasswordForm) => {
    setSaving('password');
    try {
      const res = await fetch('/api/auth/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: data.currentPassword, newPassword: data.newPassword }),
      });
      if (res.ok) {
        toast({ title: 'Password updated' });
        passwordForm.reset();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to update password', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to update password', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const handleNotificationSubmit = async (data: NotificationForm) => {
    setSaving('notifications');
    try {
      const res = await fetch('/api/auth/notifications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        toast({ title: 'Notification preferences saved' });
      } else {
        toast({ title: 'Error', description: 'Failed to save preferences', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save preferences', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const saveAppearance = async (data: AppearanceForm, rate?: number) => {
    setSaving('appearance');
    try {
      const res = await fetch('/api/auth/appearance', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rate === undefined ? data : { ...data, rate }),
      });
      if (res.ok) {
        const body = await res.json();
        toast({
          title: 'Appearance saved',
          description:
            body.converted && body.rate
              ? `Stored amounts were converted at 1 unit of the previous currency = ${body.rate} ${data.currency}`
              : undefined,
        });
        setRateRequest(null);
        // Apply the theme immediately. "system" follows the OS preference.
        const prefersDark =
          window.matchMedia('(prefers-color-scheme: dark)').matches;
        const isDark = data.theme === 'dark' || (data.theme === 'system' && prefersDark);
        document.documentElement.classList.toggle('dark', isDark);
        // Apply the currency immediately too: the server has already converted
        // every stored amount.
        await refreshCurrency();
      } else if (res.status === 409) {
        // The live rate could not be fetched and none was given: ask the user.
        const body = await res.json();
        if (body.needsRate) {
          setManualRate(String(body.suggestedRate ?? ''));
          setRateRequest({
            theme: data.theme,
            currency: data.currency,
            from: body.from,
            to: body.to,
            suggestedRate: body.suggestedRate,
          });
        }
      } else {
        toast({ title: 'Error', description: 'Failed to save appearance', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save appearance', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const handleAppearanceSubmit = (data: AppearanceForm) => saveAppearance(data);

  const confirmManualRate = async () => {
    if (!rateRequest) return;
    const rate = Number.parseFloat(manualRate);
    if (!Number.isFinite(rate) || rate <= 0) {
      toast({
        title: 'Error',
        description: 'Enter a conversion rate greater than 0',
        variant: 'destructive',
      });
      return;
    }
    await saveAppearance(
      { theme: rateRequest.theme, currency: rateRequest.currency },
      rate
    );
  };

  const handleDeleteAccount = async () => {
    if (!confirm('This will permanently delete your account and all data. Type "DELETE" to confirm.')) return;
    const input = prompt('Type "DELETE" to confirm:');
    if (input !== 'DELETE') return;

    setSaving('danger');
    try {
      const res = await fetch('/api/auth/account', { method: 'DELETE' });
      if (res.ok) {
        await signOut({ callbackUrl: '/' });
        toast({ title: 'Account deleted' });
      } else {
        toast({ title: 'Error', description: 'Failed to delete account', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete account', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'security', label: 'Security', icon: Lock },
    { id: 'danger', label: 'Danger Zone', icon: AlertCircle },
  ] as const;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground">Manage your account preferences and settings</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar */}
        <div className="lg:w-48 flex-shrink-0">
          <nav className="space-y-1" aria-label="Settings navigation">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    activeTab === tab.id
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Profile Tab */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Profile</CardTitle>
                  <CardDescription>Update your personal information</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={profileForm.handleSubmit(handleProfileSubmit)} className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="name">Name</Label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5" />
                          <Input
                            id="name"
                            placeholder="Alex Morgan"
                            className="pl-10"
                            {...profileForm.register('name', { onChange: () => markTouched('name') })}
                            disabled={saving === 'profile'}
                          />
                        </div>
                        {profileForm.formState.errors.name && (
                          <p className="text-sm text-negative">{profileForm.formState.errors.name.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="email">Email</Label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5" />
                          <Input
                            id="email"
                            type="email"
                            placeholder="you@yourdomain.com"
                            className="pl-10"
                            {...profileForm.register('email', { onChange: () => markTouched('email') })}
                            disabled={saving === 'profile'}
                          />
                        </div>
                        {profileForm.formState.errors.email && (
                          <p className="text-sm text-negative">{profileForm.formState.errors.email.message}</p>
                        )}
                      </div>
                    </div>
                    <Button type="submit" disabled={saving === 'profile'}>
                      {saving === 'profile' ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Saving…
                        </>
                      ) : (
                        <>
                          <Save className="mr-2 h-4 w-4" />
                          Save Changes
                        </>
                      )}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Change Password</CardTitle>
                  <CardDescription>Update your password</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="currentPassword">Current Password</Label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5" />
                        <Input
                          id="currentPassword"
                          type="password"
                          placeholder="••••••••"
                          className="pl-10"
                          {...passwordForm.register('currentPassword')}
                          disabled={saving === 'password'}
                        />
                      </div>
                      {passwordForm.formState.errors.currentPassword && (
                        <p className="text-sm text-negative">{passwordForm.formState.errors.currentPassword.message}</p>
                      )}
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="newPassword">New Password</Label>
                        <Input
                          id="newPassword"
                          type="password"
                          placeholder="••••••••"
                          {...passwordForm.register('newPassword')}
                          disabled={saving === 'password'}
                        />
                        {passwordForm.formState.errors.newPassword && (
                          <p className="text-sm text-negative">{passwordForm.formState.errors.newPassword.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="confirmPassword">Confirm New Password</Label>
                        <Input
                          id="confirmPassword"
                          type="password"
                          placeholder="••••••••"
                          {...passwordForm.register('confirmPassword')}
                          disabled={saving === 'password'}
                        />
                        {passwordForm.formState.errors.confirmPassword && (
                          <p className="text-sm text-negative">{passwordForm.formState.errors.confirmPassword.message}</p>
                        )}
                      </div>
                    </div>
                    <Button type="submit" variant="outline" disabled={saving === 'password'}>
                      {saving === 'password' ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Updating…
                        </>
                      ) : (
                        'Update Password'
                      )}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Notifications Tab */}
          {activeTab === 'notifications' && (
            <Card>
              <CardHeader>
                <CardTitle>Notifications</CardTitle>
                <CardDescription>Choose what notifications you receive</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={notificationForm.handleSubmit(handleNotificationSubmit)} className="space-y-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">Email Notifications</p>
                        <p className="text-sm text-muted-foreground">Receive email updates about your account</p>
                      </div>
                      <Switch
                        checked={watchedEmailNotifications}
                        onCheckedChange={(v) => {
                          markTouched('emailNotifications');
                          notificationForm.setValue('emailNotifications', v);
                        }}
                        disabled={saving === 'notifications'}
                      />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">Budget Alerts</p>
                        <p className="text-sm text-muted-foreground">Get notified when you approach or exceed budgets</p>
                      </div>
                      <Switch
                        checked={watchedBudgetAlerts}
                        onCheckedChange={(v) => {
                          markTouched('budgetAlerts');
                          notificationForm.setValue('budgetAlerts', v);
                        }}
                        disabled={saving === 'notifications'}
                      />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">Weekly Summary</p>
                        <p className="text-sm text-muted-foreground">Receive a weekly summary of your spending</p>
                      </div>
                      <Switch
                        checked={watchedWeeklySummary}
                        onCheckedChange={(v) => {
                          markTouched('weeklySummary');
                          notificationForm.setValue('weeklySummary', v);
                        }}
                        disabled={saving === 'notifications'}
                      />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">Monthly Report</p>
                        <p className="text-sm text-muted-foreground">Get a detailed monthly financial report</p>
                      </div>
                      <Switch
                        checked={watchedMonthlyReport}
                        onCheckedChange={(v) => {
                          markTouched('monthlyReport');
                          notificationForm.setValue('monthlyReport', v);
                        }}
                        disabled={saving === 'notifications'}
                      />
                    </div>
                  </div>
                  <Button type="submit" disabled={saving === 'notifications'}>
                    {saving === 'notifications' ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      'Save Preferences'
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Appearance Tab */}
          {activeTab === 'appearance' && (
            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Customize how Finnacle looks</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={appearanceForm.handleSubmit(handleAppearanceSubmit)} className="space-y-6">
                  <div className="space-y-2">
                    <Label htmlFor="theme">Theme</Label>
                    <div className="grid grid-cols-3 gap-3">
                      {(['light', 'dark', 'system'] as const).map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          onClick={() => {
                            markTouched('theme');
                            appearanceForm.setValue('theme', theme);
                          }}
                          className={`relative p-4 rounded-lg border-2 transition-[border-color,background-color] ${
                            watchedTheme === theme
                              ? 'border-primary bg-primary/5'
                              : 'border-border hover:border-ring'
                          }`}
                          disabled={saving === 'appearance'}
                        >
                          <span className="capitalize font-medium">{theme}</span>
                          {watchedTheme === theme && (
                            <Check className="absolute top-2 right-2 h-5 w-5 text-primary" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Separator />
                  <div className="space-y-2">
                    <Label htmlFor="currency">Default Currency</Label>
                    <Select
                      value={watchedCurrency}
                      onValueChange={(v) => {
                        markTouched('currency');
                        appearanceForm.setValue('currency', v);
                      }}
                      disabled={saving === 'appearance'}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="submit" disabled={saving === 'appearance'}>
                    {saving === 'appearance' ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      'Save Appearance'
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Security Tab */}
          {activeTab === 'security' && <SecuritySettings />}

          {/* Danger Zone Tab */}
          {activeTab === 'danger' && (
            <Card className="border-negative/30">
              <CardHeader>
                <CardTitle className="text-negative flex items-center gap-2">
                  <AlertCircle className="h-5 w-5" />
                  Danger Zone
                </CardTitle>
                <CardDescription>Irreversible and destructive actions</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="p-4 border rounded-lg bg-pill-negative-bg">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-pill-negative-ink">Delete Account</p>
                      <p className="text-sm text-pill-negative-ink/80">Permanently delete your account and all data. This cannot be undone.</p>
                    </div>
                    <Button
                      variant="destructive"
                      onClick={handleDeleteAccount}
                      disabled={saving === 'danger'}
                    >
                      {saving === 'danger' ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Deleting…
                        </>
                      ) : (
                        'Delete Account'
                      )}
                    </Button>
                  </div>
                </div>

                <div className="p-4 border rounded-lg bg-pill-warning-bg">
                  <p className="font-medium text-pill-warning-ink">Export Data</p>
                  <p className="text-sm text-pill-warning-ink/80 mt-1">Download all your financial data before deleting your account.</p>
                  <Button variant="outline" className="mt-3" asChild>
                    <a href="/dashboard/reports">Go to Reports to Export</a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Shown when a currency change needs a manual conversion rate because
          the live rate source could not be reached (offline use). */}
      <Dialog
        open={rateRequest !== null}
        onOpenChange={(open) => {
          if (!open) setRateRequest(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set conversion rate</DialogTitle>
            <DialogDescription>
              The latest {rateRequest?.from} to {rateRequest?.to} rate could not
              be fetched. Enter how much 1 {rateRequest?.from} is worth in{' '}
              {rateRequest?.to}; every stored amount will be converted with it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="manual-rate">
              1 {rateRequest?.from} in {rateRequest?.to}
            </Label>
            <Input
              id="manual-rate"
              type="number"
              step="any"
              min="0"
              value={manualRate}
              onChange={(e) => setManualRate(e.target.value)}
            />
            {rateRequest && (
              <p className="text-xs text-muted-foreground">
                Suggested offline estimate: {rateRequest.suggestedRate}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRateRequest(null)}>
              Cancel
            </Button>
            <Button onClick={confirmManualRate} disabled={saving === 'appearance'}>
              {saving === 'appearance' ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Converting…
                </>
              ) : (
                'Convert'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}