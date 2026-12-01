/**
 * The web app, where creators apply and sell and businesses order print. Set
 * per environment by NEXT_PUBLIC_WEB_APP_URL (inlined at build time, so a
 * change needs a redeploy); NEXT_PUBLIC_APP_URL is the older name, still honoured.
 */
export const APP_URL =
  process.env.NEXT_PUBLIC_WEB_APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://app.mowlo.co'

/** One application covers Creator Store and Artist's Corner: the form asks which. */
export const APPLY_URL = `${APP_URL}/apply`

/** Where a business starts a print order. */
export const PRINT_URL = `${APP_URL}/print`

/**
 * Before launch, every link into the web app opens the waitlist instead. Set
 * NEXT_PUBLIC_WAITLIST_MODE=off (and redeploy) to send people to the app again.
 */
export const WAITLIST_MODE = process.env.NEXT_PUBLIC_WAITLIST_MODE !== 'off'

/** True for any URL that points into the web app. */
export const isAppUrl = (href: string) => href === APP_URL || href.startsWith(`${APP_URL}/`)

/** Tags a waitlist signup with what the visitor was trying to do. */
export function waitlistSource(href: string): string {
  if (href.startsWith(APPLY_URL)) return 'apply-to-sell'
  if (href.startsWith(PRINT_URL)) return 'print'
  return 'use-mowlo'
}
