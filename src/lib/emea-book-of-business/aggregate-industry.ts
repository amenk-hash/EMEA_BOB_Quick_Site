import type { EmEaAccountRow } from './types'

/** Recompute industry charts when "By Industry" AE pill filter changes. */
export function aggregateIndustryFromAccountRows(rows: EmEaAccountRow[]) {
  function normIndustry(v: string | null | undefined): string {
    const s = v?.trim()
    if (!s) return 'Other'
    return s
  }

  const indAcc = new Map<string, number>()
  const indPipe = new Map<string, number>()
  for (const r of rows) {
    const ind = normIndustry(r.industry)
    indAcc.set(ind, (indAcc.get(ind) ?? 0) + 1)
    indPipe.set(ind, (indPipe.get(ind) ?? 0) + (r.pipelineUsd ?? 0))
  }
  const accountsByIndustry = Array.from(indAcc.entries())
    .map(([industry, count]) => ({ industry, count }))
    .sort((a, b) => b.count - a.count)
  const pipelineByIndustry = Array.from(indPipe.entries())
    .map(([industry, pipelineUsd]) => ({ industry, pipelineUsd }))
    .sort((a, b) => b.pipelineUsd - a.pipelineUsd)
  return { accountsByIndustry, pipelineByIndustry }
}
