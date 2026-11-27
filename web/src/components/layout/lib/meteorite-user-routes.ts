// meteorite: pages of the gateway's own UI that users never see (R-048). They
// redirect to the Overview and are left out of the command menu. Admins keep
// every page.
import { ROLE } from '@/lib/roles'

/** Path prefixes hidden from users. A prefix also hides its sub-paths. */
export const METEORITE_USER_HIDDEN_PATHS = [
  // chat presets and the chat link pages
  '/chat',
  '/chat2link',
  // dashboard sections other than Overview
  '/dashboard/models',
  '/dashboard/flow',
  '/dashboard/users',
  // usage logs other than the Usage page (/usage-logs/common)
  '/usage-logs/audit',
  '/usage-logs/drawing',
  '/usage-logs/task',
  // account security (2FA, passkey, access tokens, bindings): no Observatory design yet, hidden
  // until it has one (owner, 2026-11-27)
  '/security',
  // admin and operator pages
  '/redemption-codes',
  '/subscriptions',
  '/task-plugins',
  '/request-processing',
  '/system-info',
  '/system-settings',
  '/channels',
  '/users',
] as const

function isUnderPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

/** True when a page must not be shown to this role. Admins see every page. */
export function isMeteoriteHiddenForRole(
  role: number | undefined,
  pathname: string
): boolean {
  if ((role ?? ROLE.GUEST) >= ROLE.ADMIN) return false
  return METEORITE_USER_HIDDEN_PATHS.some((prefix) =>
    isUnderPath(pathname, prefix)
  )
}
