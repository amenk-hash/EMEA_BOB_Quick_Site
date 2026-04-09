import { aggregateFromRawRows } from '@/lib/emea-book-of-business/aggregate'
import { EMEA_BOB_ACCOUNT_SQL } from '@/lib/emea-book-of-business/bq-query'
import { mapBqRowToRaw } from '@/lib/emea-book-of-business/map-bq-row'
import type { EmEaBookOfBusinessPayload } from '@/lib/emea-book-of-business/types'

const BQ_SCOPE = 'https://www.googleapis.com/auth/bigquery'

/**
 * Quick site hostnames — includes apex `quick.shopify.io` (not only `*.quick.shopify.io`).
 * Previous regex missed apex and failed the DW path entirely.
 */
const QUICK_HOST_RE = /^(?:[^.]+\.)?quick\.shopify\.io$/i

function isQuickHost(): boolean {
  if (typeof window === 'undefined') return false
  return QUICK_HOST_RE.test(window.location.hostname)
}

function hasQuickDw(q: Window['quick']): q is NonNullable<Window['quick']> {
  return (
    typeof q?.auth?.requestScopes === 'function' && typeof q?.dw?.querySync === 'function'
  )
}

/**
 * Quick may inject `quick` on `window`, or on a same-origin parent when the app runs in an iframe.
 */
function getQuickFromBrowsingContext(): Window['quick'] | undefined {
  if (hasQuickDw(window.quick)) return window.quick

  for (const w of [window.parent, window.top]) {
    if (w === window) continue
    try {
      const q = w.quick as Window['quick']
      if (hasQuickDw(q)) return q
    } catch {
      // Cross-origin iframe — cannot read parent.quick
    }
  }
  return undefined
}

/** Wait for Quick to inject `window.quick` (not always synchronous with bundle execution). */
function waitForQuickRuntime(maxMs = 30_000, intervalMs = 50): Promise<NonNullable<Window['quick']>> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const tick = () => {
      const q = getQuickFromBrowsingContext()
      if (hasQuickDw(q)) {
        resolve(q)
        return
      }
      if (Date.now() - start >= maxMs) {
        reject(
          new Error(
            'Quick Data Warehouse (`window.quick`) did not become available after waiting. Use the Quick URL (e.g. https://yoursite.quick.shopify.io), open in a normal tab (not a raw file), hard-refresh, or ask #internal-quick whether Data Warehouse is enabled for this site.'
          )
        )
        return
      }
      setTimeout(tick, intervalMs)
    }
    tick()
  })
}

function normalizeQuerySyncRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[]
  if (result && typeof result === 'object') {
    const o = result as Record<string, unknown>
    if (Array.isArray(o.rows)) return o.rows as Record<string, unknown>[]
    if (Array.isArray(o.data)) return o.data as Record<string, unknown>[]
    if (Array.isArray(o.results)) return o.results as Record<string, unknown>[]
  }
  throw new Error(
    'Unexpected quick.dw.querySync response — expected an array or { rows | data | results }.'
  )
}

async function loadViaQuickDw(): Promise<EmEaBookOfBusinessPayload> {
  const immediate = getQuickFromBrowsingContext()
  const q = hasQuickDw(immediate) ? immediate : await waitForQuickRuntime()
  await q.auth.requestScopes([BQ_SCOPE])
  const result = await q.dw.querySync(EMEA_BOB_ACCOUNT_SQL, [], {
    timeoutMs: 120_000,
    maxResults: 50_000,
  })
  const rows = normalizeQuerySyncRows(result).map(mapBqRowToRaw)
  return aggregateFromRawRows(rows)
}

async function loadViaConfiguredApi(): Promise<EmEaBookOfBusinessPayload> {
  const explicit = import.meta.env.VITE_EMEA_BOB_API?.trim()
  const url =
    explicit && explicit.length > 0
      ? explicit.startsWith('http')
        ? explicit
        : `${window.location.origin}${explicit.startsWith('/') ? '' : '/'}${explicit}`
      : import.meta.env.DEV
        ? '/api/emea-book-of-business'
        : ''
  if (!url) {
    throw new Error(
      'Not on Quick: set VITE_EMEA_BOB_API at build time, or run `vite` with `next dev` on :3000 so /api proxies to the Next route.'
    )
  }
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { detail?: string; error?: string }
    throw new Error(j.detail || j.error || `HTTP ${res.status}`)
  }
  return (await res.json()) as EmEaBookOfBusinessPayload
}

/**
 * Data loader for the Quick bundle: uses `quick.dw.querySync` on Quick; otherwise
 * `VITE_EMEA_BOB_API` (local Next API or any JSON endpoint returning the same payload shape).
 */
export function createEmEaLoadPayload(): () => Promise<EmEaBookOfBusinessPayload> {
  return async () => {
    // Production build has `import.meta.env.DEV === false`, so we must not rely on sync `window.quick`
    // or we incorrectly fall through to the Next `/api` path (which does not exist on Quick).
    if (isQuickHost()) {
      return loadViaQuickDw()
    }
    if (hasQuickDw(getQuickFromBrowsingContext())) {
      return loadViaQuickDw()
    }
    return loadViaConfiguredApi()
  }
}
