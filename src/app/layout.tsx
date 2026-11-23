import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SessionProvider } from "@/components/providers";
import { CurrencyProvider } from "@/components/currency-provider";
import { THEME_COOKIE, THEMES, Theme } from "@/lib/preferences";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Finnacle - Personal Finance Tracker",
  description: "Track your finances, budgets, and spending with ease",
};

/**
 * The landing page pulls its imagery from picsum; preconnecting removes the
 * TLS handshake from the first image request.
 */
const picsumPreconnect = (
  <>
    <link rel="preconnect" href="https://picsum.photos" />
    <link rel="preconnect" href="https://fastly.picsum.photos" />
  </>
);

/**
 * Applies the theme before first paint.
 *
 * The server already renders the correct class for an explicit light/dark
 * choice. This script only handles "system", which the server cannot know,
 * and keeps following the OS preference when it changes.
 */
const themeScript = `
(function () {
  try {
    var theme = document.cookie
      .split('; ')
      .find(function (row) { return row.indexOf('${THEME_COOKIE}=') === 0; });
    var value = theme ? theme.split('=')[1] : 'system';
    var media = window.matchMedia('(prefers-color-scheme: dark)');
    var apply = function (isDark) {
      document.documentElement.classList.toggle('dark', isDark);
    };
    if (value === 'dark') {
      apply(true);
    } else if (value === 'light') {
      apply(false);
    } else {
      apply(media.matches);
      if (media.addEventListener) {
        media.addEventListener('change', function (e) { apply(e.matches); });
      }
    }
  } catch (e) {}
})();
`;

export default async function RootLayout({
  children,
}: React.PropsWithChildren) {
  const cookieStore = await cookies();
  // The cookie is client-controlled: validate it instead of casting, so an
  // arbitrary value degrades to "system" rather than being trusted.
  const cookieTheme = cookieStore.get(THEME_COOKIE)?.value;
  const theme: Theme = THEMES.includes(cookieTheme as Theme)
    ? (cookieTheme as Theme)
    : "system";
  const dark = theme === "dark";

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased${dark ? " dark" : ""}`}
      style={{ colorScheme: dark ? "dark" : "light" }}
      suppressHydrationWarning
    >
      <head>
        {/* Native scrollbars, form controls, and inputs follow the scheme. */}
        <meta name="theme-color" content={dark ? "#030712" : "#ffffff"} />
        {picsumPreconnect}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
          Skip to main content
        </a>
        <SessionProvider>
          <CurrencyProvider>{children}</CurrencyProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
