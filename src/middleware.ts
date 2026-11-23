import { auth } from './auth';

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const isOnAuthPage = req.nextUrl.pathname.startsWith('/auth');
  const isOnPublicPage = req.nextUrl.pathname === '/';

  if (isOnAuthPage) {
    if (isLoggedIn) {
      return Response.redirect(new URL('/dashboard', req.nextUrl));
    }
    return;
  }

  if (!isLoggedIn && !isOnPublicPage) {
    const signInUrl = new URL('/auth/signin', req.nextUrl);
    signInUrl.searchParams.set('callbackUrl', req.nextUrl.pathname);
    return Response.redirect(signInUrl);
  }
});

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$|_next/data).*)'],
};

/**
 * The session check reads the database (to honour revoked sessions), which
 * Prisma cannot do in the Edge runtime.
 */
export const runtime = 'nodejs';
