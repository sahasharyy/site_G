/**
 * Header names the proxy uses to hand a resolved admin session to the app.
 *
 * In their own module because `src/proxy.ts` and the pages both need them, and
 * the proxy should not pull in the database layer just to learn a string.
 */

/** Carries the JSON of the session the proxy validated, for pages to reuse. */
export const ADMIN_SESSION_HEADER = "x-admin-session";
