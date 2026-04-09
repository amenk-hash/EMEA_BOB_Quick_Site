/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Local dev: full URL or path to Next `GET /api/emea-book-of-business` (e.g. `http://localhost:3000/api/emea-book-of-business`). */
  readonly VITE_EMEA_BOB_API?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Quick runtime (https://quick.shopify.io/docs.html#sec-dw) — only present when served from Quick. */
interface QuickRuntime {
  auth: {
    requestScopes: (scopes: string[]) => Promise<void>
  }
  dw: {
    querySync: (
      sql: string,
      params?: unknown[],
      opts?: { timeoutMs?: number; maxResults?: number }
    ) => Promise<unknown>
  }
}

declare global {
  interface Window {
    quick?: QuickRuntime
  }
}

export {}
