import type { RawAccountRow } from './aggregate'

function toIso(v: unknown): string | null {
  if (v == null) return null
  if (typeof v === 'object' && v !== null && 'value' in v) {
    const val = (v as { value: unknown }).value
    if (typeof val === 'string') return val
  }
  const d = new Date(v as string)
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString()
}

/** BigQuery NUMERIC/BIGNUMERIC often arrive as `{ value: string }` from the Node client or Quick DW. */
function bqNumber(v: unknown): number | null {
  if (v == null) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') {
    const n = parseFloat(v)
    return Number.isFinite(n) ? n : null
  }
  if (typeof v === 'object' && v !== null && 'value' in v) {
    const inner = (v as { value: unknown }).value
    if (typeof inner === 'string') {
      const n = parseFloat(inner)
      return Number.isFinite(n) ? n : null
    }
    if (typeof inner === 'number') return Number.isFinite(inner) ? inner : null
  }
  // Big.js objects (returned by @google-cloud/bigquery for NUMERIC/BIGNUMERIC)
  // valueOf() returns the decimal string; toString() also works on Big instances
  if (typeof v === 'object' && v !== null) {
    const asAny = v as any
    const str: unknown = typeof asAny.toFixed === 'function'
      ? asAny.toFixed(4)
      : typeof asAny.valueOf === 'function'
        ? asAny.valueOf()
        : null
    if (str == null) return null
    const n = parseFloat(String(str))
    return Number.isFinite(n) ? n : null
  }
  return null
}

export function mapBqRowToRaw(r: Record<string, unknown>): RawAccountRow {
  const openOpps = bqNumber(r.open_opps)
  const pipe = bqNumber(r.open_pipeline_usd)
  const atr = bqNumber(r.annual_total_revenue_usd)
  const pbr = bqNumber(r.open_pbr_usd)
  const cwPbr = bqNumber(r.closed_won_pbr_usd)
  return {
    account_id: String(r.account_id ?? ''),
    name: r.name != null ? String(r.name) : null,
    account_owner: String(r.account_owner ?? ''),
    industry: r.industry != null ? String(r.industry) : null,
    account_priority_d2c: r.account_priority_d2c != null ? String(r.account_priority_d2c) : null,
    account_priority_b2b: r.account_priority_b2b != null ? String(r.account_priority_b2b) : null,
    annual_total_revenue_usd:
      atr ?? ((r.annual_total_revenue_usd ?? null) as RawAccountRow['annual_total_revenue_usd']),
    updated_at: toIso(r.updated_at),
    account_type: r.account_type != null ? String(r.account_type) : null,
    open_opps: openOpps ?? Number(r.open_opps ?? 0),
    open_pipeline_usd: pipe ?? ((r.open_pipeline_usd ?? null) as RawAccountRow['open_pipeline_usd']),
    open_pbr_usd: pbr ?? 0,
    closed_won_pbr_usd: cwPbr ?? 0,
    opp_owners: r.opp_owners != null ? String(r.opp_owners) : null,
    se_overlay: r.se_overlay != null ? String(r.se_overlay) : null,
    ae_opp_owned_pipeline_usd: bqNumber(r.ae_opp_owned_pipeline_usd) ?? 0,
    ae_opp_owned_open_pbr_usd: bqNumber(r.ae_opp_owned_open_pbr_usd) ?? 0,
    ae_opp_owned_won_pbr_usd: bqNumber(r.ae_opp_owned_won_pbr_usd) ?? 0,
    ae_account_owned_pipeline_usd: bqNumber(r.ae_account_owned_pipeline_usd) ?? 0,
    industry_pipeline_json: r.industry_pipeline_json != null ? String(r.industry_pipeline_json) : null,
    territory_name: r.territory_name != null ? String(r.territory_name) : null,
  }
}
