import { TOKEN_SITE } from '@gadgets/workshop-shared/cinatoken'

/**
 * The deployment supplies the Seek origin, never a user-selected redirect target.
 * A staged bundle served on another host cannot send pairing IDs to either portal.
 */
export function resolveTokenSite(stagingOrigin: string | undefined, origin?: string) {
  if (!stagingOrigin) return TOKEN_SITE
  if (origin !== stagingOrigin || !/^https:\/\/[a-z0-9.-]+$/.test(stagingOrigin)) return null
  if (['https://cinaseek.ai', 'https://cinaseek.si'].includes(stagingOrigin)) return null
  try {
    const base = new URL(stagingOrigin)
    const host = base.hostname
    if (base.origin !== origin || host.length > 247 || !host.includes('.') ||
        host.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null
    return new URL('https://token.' + base.hostname).origin
  } catch {
    return null
  }
}

export const tokenSite = resolveTokenSite(import.meta.env.VITE_CINATOKEN_STAGING_ORIGIN, globalThis.location?.origin) ?? ''
export const tokenEnabled = import.meta.env.VITE_CINATOKEN_ENABLED === 'true' && !!tokenSite
export const tokenAccountEnabled =
  tokenEnabled &&
  import.meta.env.VITE_CF_ACCESS_MODE === 'true' &&
  import.meta.env.VITE_CINATOKEN_ACCOUNT_ENABLED === 'true'
const privateLinks = [
  { to: '/token/account', label: 'nav.tokenAccount' },
  { to: '/token/usage', label: 'nav.tokenUsage' },
] as const
export const tokenLinks = [
  { to: '/token', label: 'nav.token' },
  { to: '/token/models', label: 'nav.tokenModels' },
  { to: '/token/providers', label: 'nav.tokenProviders' },
  ...(tokenAccountEnabled ? privateLinks : []),
] as const

export const isPublicTokenPath = (path: string) =>
  tokenEnabled && /^\/token(?:\/(?:providers|models(?:\/[^/]{1,240}\/[\w.:~-]{1,256})?))?\/?$/.test(path)
