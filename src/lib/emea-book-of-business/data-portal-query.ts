/**
 * EMEA BoB warehouse reads — aligned with **Data Portal MCP** (`query_bigquery` on `user-data-portal`).
 *
 * - **Same SQL:** `EMEA_BOB_ACCOUNT_SQL` (shopify-dw.sales.*)
 * - **Same project / ADC:** `GCP_PROJECT_ID` or `shopify-dw`, Google Application Default Credentials
 *
 * **Why not call MCP from this route?** Cursor’s MCP servers (stdio) run in the IDE and are not invocable
 * from a Next.js API handler. This module uses `@google-cloud/bigquery`, which is the same BigQuery API
 * the Data Portal MCP uses under the hood. Ad-hoc validation: run the same SQL via MCP in Cursor.
 */
import { BigQuery } from '@google-cloud/bigquery'
import { EMEA_BOB_ACCOUNT_SQL } from '@/lib/emea-book-of-business/bq-query'

export async function runEmEaBobAccountQuery(): Promise<Record<string, unknown>[]> {
  const projectId = process.env.GCP_PROJECT_ID ?? 'shopify-dw'
  const bq = new BigQuery({ projectId })
  const [job] = await bq.createQueryJob({
    query: EMEA_BOB_ACCOUNT_SQL,
    location: 'US',
  })
  const [rows] = await job.getQueryResults()
  return rows as Record<string, unknown>[]
}
