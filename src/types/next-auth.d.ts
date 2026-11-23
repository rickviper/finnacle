import type { DefaultSession } from 'next-auth';

/**
 * NextAuth type augmentation.
 *
 * The credentials provider returns a user with an `id`, and the session
 * callback copies it onto `session.user.id`. Without these declarations
 * TypeScript does not know about either field.
 *
 * `sessionId` links the JWT to a `UserSession` row, which is what makes it
 * possible to revoke a single device.
 */
declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
    } & DefaultSession['user'];
    /** The id of the `UserSession` row behind this token. */
    sessionId?: string;
  }

  interface User {
    id: string;
    sessionId?: string;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string;
    sessionId?: string;
    /** Timestamp of the last throttled `lastSeenAt` write, in milliseconds. */
    lastSeenSync?: number;
  }
}

// The `jwt` callback in `@auth/core` is typed against this module, so the
// augmentation has to be declared here as well for it to take effect.
declare module '@auth/core/jwt' {
  interface JWT {
    id?: string;
    sessionId?: string;
    /** Timestamp of the last throttled `lastSeenAt` write, in milliseconds. */
    lastSeenSync?: number;
  }
}

export {};
