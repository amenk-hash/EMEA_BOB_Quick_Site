export type EmEaAccountRow = {
  accountId: string
  accountName: string | null
  ae: string
  industry: string | null
  dtcPriority: string | null
  /** B2B priority lane (`account_priority_b2b` in DW) — High/Medium/Low, not a $ amount. */
  pbrPriority: string | null
  accountType: string | null
  revenueUsd: number | null
  openOpps: number
  pipelineUsd: number
  /** Projected Billed Revenue — sum of `total_projected_billed_revenue` for open, non-closed-lost opps. */
  openPbrUsd: number
  /** Closed-won PBR actuals — sum of `total_projected_billed_revenue` for won opps on this account. */
  closedWonPbrUsd: number
  /** Comma-separated AE names who own open opportunities on this account (may differ from `ae`). */
  oppOwners: string | null
  /** Total open pipeline across ALL EMEA accounts where this AE is the opp owner. */
  aeOppOwnedPipelineUsd: number
  /** Total open PBR across ALL EMEA accounts where this AE is the opp owner. */
  aeOppOwnedOpenPbrUsd: number
  /** Total closed-won PBR across ALL EMEA accounts where this AE is the opp owner. */
  aeOppOwnedWonPbrUsd: number
  /** AE-owned open pipeline specifically on THIS account (opp owner = territory AE). */
  aeAccountOwnedPipelineUsd: number
  /** Comma-separated Solutions Engineer names overlaid on open opportunities (sales_opportunity_team_members_v1). */
  seOverlay: string | null
  lastUpdated: string | null
  territoryName: string | null
}

export type EmEaBookOfBusinessPayload = {
  meta: {
    region: 'EMEA'
    dataAsOf: string
    totalAccounts: number
    aeCount: number
    /** Same SQL + `shopify-dw` as Data Portal MCP `query_bigquery`; server uses Node BigQuery client. */
    source: 'data-portal'
    /** How the API runs the query (MCP is not callable from Next.js). */
    queryExecution: 'bigquery-node-client'
  }
  aes: { name: string; color: string }[]
  kpis: {
    totalAccounts: number
    customers: number
    prospects: number
    totalRevenueAnnualUsd: number
    openPipelineUsd: number
    openPbrUsd: number
    closedWonPbrUsd: number
    accountsWithOpenOpps: number
  }
  overview: {
    accountsByAe: { name: string; value: number }[]
    pipelineByAe: { name: string; value: number }[]
    accountType: { name: string; value: number }[]
  }
  byIndustry: {
    accountsByIndustry: { industry: string; count: number }[]
    pipelineByIndustry: { industry: string; pipelineUsd: number }[]
  }
  dtcPriority: {
    distribution: { priority: string; count: number }[]
    pipelineByPriority: { priority: string; pipelineUsd: number }[]
  }
  revenue: {
    annualRevenueByAe: { name: string; revenueUsd: number }[]
    revenueBuckets: { bucket: string; count: number }[]
  }
  openPipeline: {
    accountsWithOpenPipeline: number
    totalOpenPipelineUsd: number
    totalOpenPbrUsd: number
    pipelineByAe: { name: string; pipelineUsd: number }[]
    pbrByAe: { name: string; pbrUsd: number }[]
    closedWonPbrByAe: { name: string; pbrUsd: number }[]
    accountsWithOppsByAe: { name: string; withOpps: number; withoutOpps: number }[]
  }
  recentActivity: { date: string; count: number }[]
  accountList: EmEaAccountRow[]
}
