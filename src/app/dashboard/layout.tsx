'use client';

import { ReactNode, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Wallet,
  PieChart,
  Settings,
  LogOut,
  Menu,
  X,
  Receipt,
  FolderOpen,
  RefreshCw,
  Zap,
  ListChecks,
  FileBarChart,
  Target,
  Telescope,
} from 'lucide-react';

/**
 * The Finnacle mark: three rising bars to a summit, the "financial
 * pinnacle" of the name, drawn in ink like everything else on the shell.
 */
function FinnacleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M3 20h4v-6H3v6Z" />
      <path d="M10 20h4V9h-4v11Z" />
      <path d="M17 20h4V4h-4v16Z" />
    </svg>
  );
}

/** Nav groups: the screens people move between, by the job they do there. */
const navGroups = [
  {
    label: 'Money',
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { name: 'Transactions', href: '/dashboard/transactions', icon: Receipt },
      { name: 'Accounts', href: '/dashboard/accounts', icon: Wallet },
      { name: 'Budgets', href: '/dashboard/budgets', icon: PieChart },
      { name: 'Goals', href: '/dashboard/goals', icon: Target },
    ],
  },
  {
    label: 'Automation',
    items: [
      { name: 'Categories', href: '/dashboard/categories', icon: FolderOpen },
      { name: 'Recurring', href: '/dashboard/recurring', icon: Zap },
      { name: 'Rules', href: '/dashboard/rules', icon: ListChecks },
      { name: 'CSV Import', href: '/dashboard/sync', icon: RefreshCw },
    ],
  },
  {
    label: 'Insight',
    items: [
      { name: 'Reports', href: '/dashboard/reports', icon: FileBarChart },
      { name: 'Foresight', href: '/dashboard/foresight', icon: Telescope },
    ],
  },
];

const settingsItem = {
  name: 'Settings',
  href: '/dashboard/settings',
  icon: Settings,
};

const allNavItems = [...navGroups.flatMap((group) => group.items), settingsItem];

interface DashboardLayoutProps {
  children: ReactNode;
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const pathname = usePathname();
  const { data: session } = useSession({ required: true });
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // The active nav entry is the most specific one that matches the current
  // path. Without this, /dashboard/accounts would mark both "Dashboard" and
  // "Accounts" as the current page.
  const activeHref = allNavItems
    .filter((item) => pathname === item.href || pathname.startsWith(item.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  // The header title follows the same most-specific match, so /dashboard/settings
  // reads "Settings" rather than falling back to "Dashboard".
  const currentName = allNavItems.find((item) => item.href === activeHref)?.name ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-background">
      {/* Mobile sidebar overlay: fades with the drawer instead of popping. */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 animate-in fade-in duration-200 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar: on the page ground, one hairline to the canvas, no top bar. */}
      <aside
        id="sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-60 flex-col bg-background border-r border-border transform transition-transform duration-200 ease-out lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-label="Sidebar navigation"
      >
        <div className="flex h-14 items-center justify-between pl-5 pr-3">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 text-foreground"
            aria-label="Finnacle home"
          >
            <FinnacleMark className="h-5 w-5" />
            <span className="text-[15px] font-semibold tracking-tight">Finnacle</span>
          </Link>
          <button
            className="lg:hidden rounded-md p-2 text-muted-foreground hover:bg-secondary"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav
          className="flex flex-1 flex-col overflow-y-auto px-3 pt-4 pb-6"
          aria-label="Main navigation"
        >
          {navGroups.map((group) => (
            <div key={group.label} className="mb-6 last:mb-0">
              <p className="px-2.5 pb-2 text-xs font-normal text-muted-foreground">{group.label}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = item.href === activeHref;
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      className={cn(
                        'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        isActive
                          ? 'bg-secondary font-medium text-foreground'
                          : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                      )}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <item.icon
                        className="h-4 w-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      {item.name}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          <Link
            href={settingsItem.href}
            className={cn(
              'mt-auto flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              settingsItem.href === activeHref
                ? 'bg-secondary font-medium text-foreground'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
            )}
            aria-current={settingsItem.href === activeHref ? 'page' : undefined}
          >
            <settingsItem.icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {settingsItem.name}
          </Link>
        </nav>

        <div className="px-3 pb-4">
          <div className="border-t border-border pt-3">
            <div className="flex items-center gap-2.5 px-2.5 py-1">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-foreground">
                  {session?.user?.name || 'User'}
                </p>
                <p className="truncate text-xs text-muted-foreground">{session?.user?.email}</p>
              </div>
            </div>
            <button
              onClick={() => signOut({ callbackUrl: '/' })}
              className="mt-1 flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main content: the page header lives in each screen, 36px down. */}
      <div className="lg:pl-60">
        {/* Phone top bar: the screen's name and the menu. */}
        <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-border bg-background px-4 lg:hidden">
          <button
            className="-ml-1 rounded-md p-2 text-muted-foreground hover:bg-secondary"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
            aria-expanded={sidebarOpen}
            aria-controls="sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>
          <p className="text-[15px] font-semibold text-foreground">{currentName}</p>
        </header>

        <main id="main-content" className="px-4 pb-16 pt-6 lg:px-8 lg:pt-9">
          {children}
        </main>
      </div>
    </div>
  );
}
