import { AE_CHART_COLORS, EMEA_ACCOUNT_EXECUTIVES } from './constants'
import type { EmEaBookOfBusinessPayload, EmEaAccountRow } from './types'

export type RawAccountRow = {
  account_id: string
  name: string | null
  account_owner: string
  industry: string | null
  account_priority_d2c: string | null
  account_priority_b2b: string | null
  annual_total_revenue_usd: string | number | null
  updated_at: string | null
  account_type: string | null
  open_opps: number | string | null
  open_pipeline_usd: string | number | null
  open_pbr_usd: number | string | null
  closed_won_pbr_usd: number | string | null
  opp_owners: string | null
  se_overlay: string | null
  ae_opp_owned_pipeline_usd: string | number | null
  ae_opp_owned_open_pbr_usd: string | number | null
  ae_opp_owned_won_pbr_usd: string | number | null
  ae_account_owned_pipeline_usd: string | number | null
  industry_pipeline_json: string | null
  territory_name: string | null
}

function num(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

function normIndustry(v: string | null | undefined): string {
  const s = v?.trim()
  if (!s) return 'Other'
  return s
}

function normDtc(v: string | null | undefined): string {
  const s = v?.trim()
  if (!s) return 'None'
  return s
}

function revenueBucket(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '<$1M'
  if (usd < 1_000_000) return '<$1M'
  if (usd < 10_000_000) return '$1-10M'
  if (usd < 100_000_000) return '$10-100M'
  if (usd < 1_000_000_000) return '$100M-1B'
  return '>$1B'
}

const AE_ORDER = [...EMEA_ACCOUNT_EXECUTIVES]

function aeColor(name: string, index: number): string {
  const i = AE_ORDER.indexOf(name as (typeof AE_ORDER)[number])
  return AE_CHART_COLORS[i >= 0 ? i : index % AE_CHART_COLORS.length]
}

export function aggregateFromRawRows(rows: RawAccountRow[]): EmEaBookOfBusinessPayload {
  const dataAsOf = new Date().toISOString().slice(0, 10)
  const aes = AE_ORDER.map((name, i) => ({ name, color: aeColor(name, i) }))

  const accountList: EmEaAccountRow[] = rows.map((r) => ({
    accountId: r.account_id,
    accountName: r.name,
    ae: r.account_owner,
    industry: normIndustry(r.industry),
    dtcPriority: normDtc(r.account_priority_d2c) === 'None' ? null : normDtc(r.account_priority_d2c),
    pbrPriority: normDtc(r.account_priority_b2b) === 'None' ? null : normDtc(r.account_priority_b2b),
    accountType: r.account_type,
    revenueUsd: num(r.annual_total_revenue_usd) || null,
    openOpps: Math.round(num(r.open_opps)),
    pipelineUsd: num(r.open_pipeline_usd),
    openPbrUsd: num(r.open_pbr_usd),
    closedWonPbrUsd: num(r.closed_won_pbr_usd),
    oppOwners: r.opp_owners != null ? String(r.opp_owners) : null,
    seOverlay: r.se_overlay != null ? String(r.se_overlay) : null,
    aeOppOwnedPipelineUsd: num(r.ae_opp_owned_pipeline_usd),
    aeOppOwnedOpenPbrUsd: num(r.ae_opp_owned_open_pbr_usd),
    aeOppOwnedWonPbrUsd: num(r.ae_opp_owned_won_pbr_usd),
    aeAccountOwnedPipelineUsd: num(r.ae_account_owned_pipeline_usd),
    lastUpdated: r.updated_at ? String(r.updated_at).slice(0, 10) : null,
    territoryName: r.territory_name ?? null,
  }))

  const customers = rows.filter((r) => r.account_type === 'Customer').length
  const prospects = rows.filter((r) => r.account_type !== 'Customer').length
  const totalRevenueAnnualUsd = rows.reduce((s, r) => s + num(r.annual_total_revenue_usd), 0)
  const accountsWithOpenOpps = rows.filter((r) => num(r.open_opps) > 0).length
  // KPI totals for pipeline/PBR: sum opp-owner values once per AE (same value repeats on every territory row)
  const seenAesForPipeline = new Set<string>()
  let openPipelineUsd = 0, openPbrUsd = 0, closedWonPbrUsd = 0
  for (const r of rows) {
    if (!seenAesForPipeline.has(r.account_owner)) {
      seenAesForPipeline.add(r.account_owner)
      openPipelineUsd += num(r.ae_opp_owned_pipeline_usd)
      openPbrUsd += num(r.ae_opp_owned_open_pbr_usd)
      closedWonPbrUsd += num(r.ae_opp_owned_won_pbr_usd)
    }
  }

  const accountsByAeMap = new Map<string, number>()
  const pipelineByAeMap = new Map<string, number>()
  const pbrByAeMap = new Map<string, number>()
  const closedWonPbrByAeMap = new Map<string, number>()
  const annualRevByAeMap = new Map<string, number>()
  const withOppsByAe = new Map<string, number>()
  const withoutOppsByAe = new Map<string, number>()

  for (const name of AE_ORDER) {
    accountsByAeMap.set(name, 0)
    pipelineByAeMap.set(name, 0)
    pbrByAeMap.set(name, 0)
    closedWonPbrByAeMap.set(name, 0)
    annualRevByAeMap.set(name, 0)
    withOppsByAe.set(name, 0)
    withoutOppsByAe.set(name, 0)
  }

  for (const r of rows) {
    const owner = r.account_owner
    accountsByAeMap.set(owner, (accountsByAeMap.get(owner) ?? 0) + 1)
    // Pipeline / PBR by AE: attributed by opp ownership (same value on every row for this AE — set once)
    if (!pipelineByAeMap.get(owner)) pipelineByAeMap.set(owner, num(r.ae_opp_owned_pipeline_usd))
    if (!pbrByAeMap.get(owner)) pbrByAeMap.set(owner, num(r.ae_opp_owned_open_pbr_usd))
    if (!closedWonPbrByAeMap.get(owner)) closedWonPbrByAeMap.set(owner, num(r.ae_opp_owned_won_pbr_usd))
    annualRevByAeMap.set(owner, (annualRevByAeMap.get(owner) ?? 0) + num(r.annual_total_revenue_usd))
    if (num(r.open_opps) > 0) {
      withOppsByAe.set(owner, (withOppsByAe.get(owner) ?? 0) + 1)
    } else {
      withoutOppsByAe.set(owner, (withoutOppsByAe.get(owner) ?? 0) + 1)
    }
  }

  const accountsByAe = AE_ORDER.map((name) => ({
    name,
    value: accountsByAeMap.get(name) ?? 0,
  }))
  const pipelineByAe = AE_ORDER.map((name) => ({
    name,
    value: pipelineByAeMap.get(name) ?? 0,
  }))

  const accountType = [
    { name: 'Prospect', value: prospects },
    { name: 'Customer', value: customers },
  ]

  const indAcc = new Map<string, number>()
  for (const r of rows) {
    const ind = normIndustry(r.industry)
    indAcc.set(ind, (indAcc.get(ind) ?? 0) + 1)
  }
  const accountsByIndustry = Array.from(indAcc.entries())
    .map(([industry, count]) => ({ industry, count }))
    .sort((a, b) => b.count - a.count)

  // Pipeline by industry: from SQL-computed JSON (all AE-owned opps globally, not just territory accounts)
  let pipelineByIndustry: { industry: string; pipelineUsd: number }[] = []
  const ipJson = rows[0]?.industry_pipeline_json
  if (ipJson) {
    try {
      const parsed: { industry: string; pipeline_usd: number | string }[] = JSON.parse(ipJson)
      pipelineByIndustry = parsed
        .map((e) => ({ industry: normIndustry(e.industry), pipelineUsd: num(e.pipeline_usd) }))
        .sort((a, b) => b.pipelineUsd - a.pipelineUsd)
    } catch {
      pipelineByIndustry = []
    }
  }

  const dtcDist = new Map<string, number>()
  const dtcPipe = new Map<string, number>()
  for (const r of rows) {
    const p = normDtc(r.account_priority_d2c)
    dtcDist.set(p, (dtcDist.get(p) ?? 0) + 1)
    dtcPipe.set(p, (dtcPipe.get(p) ?? 0) + num(r.open_pipeline_usd))
  }
  const priorityOrder = ['High', 'Medium', 'Low', 'None']
  const distribution = priorityOrder.map((priority) => ({
    priority,
    count: dtcDist.get(priority) ?? 0,
  }))
  const pipelineByPriority = priorityOrder.map((priority) => ({
    priority,
    pipelineUsd: dtcPipe.get(priority) ?? 0,
  }))

  const bucketCounts = new Map<string, number>()
  for (const r of rows) {
    const b = revenueBucket(num(r.annual_total_revenue_usd))
    bucketCounts.set(b, (bucketCounts.get(b) ?? 0) + 1)
  }
  const bucketOrder = ['<$1M', '$1-10M', '$10-100M', '$100M-1B', '>$1B']
  const revenueBuckets = bucketOrder.map((bucket) => ({
    bucket,
    count: bucketCounts.get(bucket) ?? 0,
  }))

  const annualRevenueByAe = AE_ORDER.map((name) => ({
    name,
    revenueUsd: annualRevByAeMap.get(name) ?? 0,
  }))

  const accountsWithOppsByAe = AE_ORDER.map((name) => ({
    name,
    withOpps: withOppsByAe.get(name) ?? 0,
    withoutOpps: withoutOppsByAe.get(name) ?? 0,
  }))

  const activityMap = new Map<string, number>()
  for (const r of rows) {
    if (!r.updated_at) continue
    const d = String(r.updated_at).slice(0, 10)
    activityMap.set(d, (activityMap.get(d) ?? 0) + 1)
  }
  const recentActivity = Array.from(activityMap.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 45)

  return {
    meta: {
      region: 'EMEA',
      dataAsOf,
      totalAccounts: rows.length,
      aeCount: AE_ORDER.length,
      source: 'data-portal',
      queryExecution: 'bigquery-node-client',
    },
    aes,
    kpis: {
      totalAccounts: rows.length,
      customers,
      prospects,
      totalRevenueAnnualUsd,
      openPipelineUsd,
      openPbrUsd,
      closedWonPbrUsd,
      accountsWithOpenOpps,
    },
    overview: {
      accountsByAe,
      pipelineByAe,
      accountType,
    },
    byIndustry: {
      accountsByIndustry,
      pipelineByIndustry,
    },
    dtcPriority: {
      distribution,
      pipelineByPriority,
    },
    revenue: {
      annualRevenueByAe,
      revenueBuckets,
    },
    openPipeline: {
      accountsWithOpenPipeline: accountsWithOpenOpps,
      totalOpenPipelineUsd: openPipelineUsd,
      totalOpenPbrUsd: openPbrUsd,
      pipelineByAe: AE_ORDER.map((name) => ({
        name,
        pipelineUsd: pipelineByAeMap.get(name) ?? 0,
      })),
      pbrByAe: AE_ORDER.map((name) => ({
        name,
        pbrUsd: pbrByAeMap.get(name) ?? 0,
      })),
      closedWonPbrByAe: AE_ORDER.map((name) => ({
        name,
        pbrUsd: closedWonPbrByAeMap.get(name) ?? 0,
      })),
      accountsWithOppsByAe,
    },
    recentActivity,
    accountList,
  }
}
