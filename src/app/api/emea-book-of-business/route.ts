import { NextResponse } from 'next/server'
import { aggregateFromRawRows } from '@/lib/emea-book-of-business/aggregate'
import { runEmEaBobAccountQuery } from '@/lib/emea-book-of-business/data-portal-query'
import { mapBqRowToRaw } from '@/lib/emea-book-of-business/map-bq-row'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const rows = await runEmEaBobAccountQuery()
    if (rows.length > 0) {
      const sample = rows[0]
      console.log('[emea-bob] first row keys:', Object.keys(sample))
      console.log('[emea-bob] first row ae_opp_owned_pipeline_usd:', sample.ae_opp_owned_pipeline_usd)
      console.log('[emea-bob] first row ae_opp_owned_open_pbr_usd:', sample.ae_opp_owned_open_pbr_usd)
      console.log('[emea-bob] first row ae_opp_owned_won_pbr_usd:', sample.ae_opp_owned_won_pbr_usd)
    }
    const raw = rows.map(mapBqRowToRaw)
    if (raw.length > 0) {
      console.log('[emea-bob] mapped ae_opp_owned_pipeline_usd:', raw[0].ae_opp_owned_pipeline_usd)
    }
    return NextResponse.json(aggregateFromRawRows(raw), {
      headers: {
        // Always hit BigQuery on request; do not let CDNs/proxies serve stale JSON.
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        Pragma: 'no-cache',
      },
    })
  } catch (e) {
    console.error('[emea-book-of-business]', e)
    return NextResponse.json(
      {
        error: 'BigQuery unavailable',
        detail: e instanceof Error ? e.message : String(e),
      },
      { status: 503 }
    )
  }
}
