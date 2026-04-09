'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { aggregateIndustryFromAccountRows } from '@/lib/emea-book-of-business/aggregate-industry'
import { AE_CHART_COLORS, EMEA_ACCOUNT_EXECUTIVES } from '@/lib/emea-book-of-business/constants'
import type { EmEaBookOfBusinessPayload, EmEaAccountRow } from '@/lib/emea-book-of-business/types'

export type EmEaBookOfBusinessDashboardProps = {
  /**
   * When set (e.g. Quick `quick.dw.querySync`), replaces the default
   * `GET /api/emea-book-of-business` fetch.
   */
  loadPayload?: () => Promise<EmEaBookOfBusinessPayload>
}

const TABS = [
  { id: 'overview' as const, label: 'Overview' },
  { id: 'by-industry' as const, label: 'By Industry' },
  { id: 'dtc-priority' as const, label: 'DTC Priority' },
{ id: 'open-pipeline' as const, label: 'Open Pipeline' },
  { id: 'recent-activity' as const, label: 'Recent Activity' },
  { id: 'account-list' as const, label: 'Account List' },
]

type TabId = (typeof TABS)[number]['id']

function fmtUsd(n: number): string {
  if (!Number.isFinite(n)) return '$0'
  const abs = Math.abs(n)
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(1)}T`
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(1)}B`
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(0)}K`
  return `$${n.toFixed(0)}`
}

/** Recharts default tooltip can render series label/value in dark grey on a dark panel — unreadable. */
const TOOLTIP_DARK = {
  contentStyle: {
    background: '#2d2d3a',
    border: '1px solid #71717a',
    borderRadius: '8px',
    color: '#fafafa',
  },
  labelStyle: { color: '#fafafa', fontWeight: 600 },
  itemStyle: { color: '#e4e4e7' },
} as const

function colorForAe(name: string): string {
  const i = EMEA_ACCOUNT_EXECUTIVES.indexOf(name as (typeof EMEA_ACCOUNT_EXECUTIVES)[number])
  return AE_CHART_COLORS[i >= 0 ? i : 0]
}

/** Black compact tooltip: AE name + swatch + "Metric: value" (matches Book of Business reference). */
function createAeBarTooltip(metric: string, formatValue?: (n: number) => string) {
  return function AeBarTooltipInner(props: {
    active?: boolean
    payload?: ReadonlyArray<{
      value?: number | string
      payload?: Record<string, unknown>
    }>
  }) {
    const { active, payload } = props
    if (!active || !payload?.length) return null
    const row = payload[0]?.payload
    if (!row || typeof row !== 'object') return null
    const name = row.name
    if (typeof name !== 'string') return null
    let num: number | undefined
    if (typeof payload[0]?.value === 'number') num = payload[0].value
    else if (typeof row.value === 'number') num = row.value
    else if (typeof row.pipelineUsd === 'number') num = row.pipelineUsd
    else if (typeof row.revenueUsd === 'number') num = row.revenueUsd
    if (num === undefined || !Number.isFinite(num)) return null
    const color = colorForAe(name)
    const display = formatValue ? formatValue(num) : num.toLocaleString()
    return (
      <div className="pointer-events-none rounded-md border border-white/10 bg-black px-3 py-2 text-left shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
        <p className="text-sm font-semibold leading-tight text-white">{name}</p>
        <div className="mt-1.5 flex items-center gap-2 text-sm font-normal text-white">
          <span
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]"
            style={{ backgroundColor: color }}
            aria-hidden
          />
          <span>
            {metric}: {display}
          </span>
        </div>
      </div>
    )
  }
}

const TOOLTIP_ACCOUNTS_BY_AE = createAeBarTooltip('Accounts')
const TOOLTIP_PIPELINE_BY_AE = createAeBarTooltip('Pipeline', fmtUsd)
const TOOLTIP_REVENUE_BY_AE = createAeBarTooltip('Revenue', fmtUsd)
const TOOLTIP_OPEN_PIPELINE_AE = createAeBarTooltip('Pipeline', fmtUsd)

export function EmEaBookOfBusinessDashboard({ loadPayload }: EmEaBookOfBusinessDashboardProps = {}) {
  const [data, setData] = useState<EmEaBookOfBusinessPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabId>('overview')
  const [industryAeFilter, setIndustryAeFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [fltAe, setFltAe] = useState('all')
  const [fltIndustry, setFltIndustry] = useState('all')
  const [fltDtc, setFltDtc] = useState('all')
  const [fltType, setFltType] = useState('all')
  /** Drill-down from Overview (Accounts by AE, Pipeline by AE) and Open Pipeline tab */
  const [aeDrill, setAeDrill] = useState<{ mode: 'accounts' | 'pipeline'; ae: string } | null>(null)
  /** Drill-down from By Industry tab */
  const [industryDrill, setIndustryDrill] = useState<string | null>(null)
  /** Drill-down from Recent Activity tab */
  const [activityDrill, setActivityDrill] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const json = loadPayload
        ? await loadPayload()
        : await (async () => {
            const res = await fetch('/api/emea-book-of-business', { cache: 'no-store' })
            if (!res.ok) {
              const j = await res.json().catch(() => ({}))
              throw new Error(j.detail || j.error || `HTTP ${res.status}`)
            }
            return (await res.json()) as EmEaBookOfBusinessPayload
          })()
      setData(json)
    } catch (e) {
      setData(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [loadPayload])

  useEffect(() => {
    load()
  }, [load])

  const industryFiltered = useMemo(() => {
    if (!data) return { accountsByIndustry: [], pipelineByIndustry: [] }
    const rows =
      industryAeFilter === 'all'
        ? data.accountList
        : data.accountList.filter((a) => a.ae === industryAeFilter)
    return aggregateIndustryFromAccountRows(rows)
  }, [data, industryAeFilter])

  const filteredAccounts = useMemo(() => {
    if (!data) return []
    return data.accountList.filter((a) => {
      if (fltAe !== 'all' && a.ae !== fltAe) return false
      if (fltIndustry !== 'all' && (a.industry || 'Other') !== fltIndustry) return false
      if (fltDtc === 'all') {
        /* no-op */
      } else if (fltDtc === 'none') {
        if (a.dtcPriority != null) return false
      } else if (a.dtcPriority !== fltDtc) {
        return false
      }
      if (fltType !== 'all') {
        const t = a.accountType === 'Customer' ? 'Customer' : 'Prospect'
        if (t !== fltType) return false
      }
      if (search.trim()) {
        const q = search.toLowerCase()
        if (!(a.accountName || '').toLowerCase().includes(q) && !a.accountId.toLowerCase().includes(q))
          return false
      }
      return true
    })
  }, [data, fltAe, fltIndustry, fltDtc, fltType, search])

  const industries = useMemo(() => {
    if (!data) return []
    const s = new Set<string>()
    for (const a of data.accountList) s.add(a.industry || 'Other')
    return Array.from(s).sort()
  }, [data])

  if (loading && !data) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center bg-[#0b0b12] text-gray-300">
        <p>Loading EMEA Book of Business…</p>
      </div>
    )
  }

  if (error && !data) {
    const onQuick =
      typeof window !== 'undefined' &&
      /^(?:[^.]+\.)?quick\.shopify\.io$/i.test(window.location.hostname)
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 bg-[#0b0b12] text-gray-200 px-6">
        <p className="text-center max-w-lg text-sm text-gray-400">
          Could not load Data Warehouse data ({error}).
          {onQuick ? (
            <>
              {' '}
              On Quick, data uses your account via <code className="text-violet-300">quick.dw.querySync</code>
              — approve the BigQuery prompt if shown, and ensure you have access to{' '}
              <code className="text-violet-300">shopify-dw</code>. Then retry.
            </>
          ) : (
            <>
              {' '}
              For the Next.js app, configure <code className="text-violet-300">GOOGLE_APPLICATION_CREDENTIALS</code>{' '}
              (or gcloud ADC) and access to <code className="text-violet-300">shopify-dw</code>, then retry.
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => load()}
          className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          Retry
        </button>
      </div>
    )
  }

  if (!data) return null

  const { meta, kpis, overview, dtcPriority, revenue, openPipeline, recentActivity } = data

  return (
    <div className="bg-[#0b0b12] text-gray-100 min-h-screen">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="h-2 w-2 rounded-sm bg-violet-500" />
              <span className="text-xs text-gray-500">Internal · EMEA</span>
            </div>
            <h1 className="text-2xl font-semibold text-violet-300">Book of Business</h1>
            <p className="text-sm text-gray-400 mt-1">
              EMEA Accounts & Sales — Account List
            </p>
          </div>
          <div className="text-right text-sm text-gray-500">
            <div>
              Data as of: {meta.dataAsOf} ({meta.totalAccounts.toLocaleString()} accounts)
            </div>
            <div className="mt-1">
              <span className="rounded px-2 py-0.5 bg-emerald-500/20 text-emerald-300 text-xs">
                Data Portal · shopify-dw
              </span>
              <button
                type="button"
                onClick={() => load()}
                className="ml-2 text-xs text-gray-500 hover:text-gray-300"
              >
                Refresh
              </button>
            </div>
          </div>
        </div>

        <nav className="flex flex-wrap gap-1 border-b border-white/10 pb-px mb-6">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 text-sm rounded-t-md transition-colors ${
                tab === t.id
                  ? 'bg-white/10 text-violet-300 border-b-2 border-violet-500 -mb-px'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {tab === 'overview' && (
          <OverviewTab
            kpis={kpis}
            overview={overview}
            onAccountsByAeBarClick={(ae) => setAeDrill({ mode: 'accounts', ae })}
            onPipelineBarClick={(ae) => setAeDrill({ mode: 'pipeline', ae })}
          />
        )}
        {tab === 'by-industry' && (
          <ByIndustryTab
            industryAeFilter={industryAeFilter}
            setIndustryAeFilter={setIndustryAeFilter}
            industryFiltered={industryFiltered}
            onIndustryClick={(industry) => setIndustryDrill(industry)}
          />
        )}
        {tab === 'dtc-priority' && <DtcTab dtc={dtcPriority} />}
{tab === 'open-pipeline' && (
          <OpenPipelineTab
            openPipeline={openPipeline}
            kpis={kpis}
            onPipelineBarClick={(ae) => setAeDrill({ mode: 'pipeline', ae })}
            onAeBarClick={(ae) => setAeDrill({ mode: 'accounts', ae })}
          />
        )}
        {tab === 'recent-activity' && (
          <RecentActivityTab
            recentActivity={recentActivity}
            onDateClick={(date) => setActivityDrill(date)}
          />
        )}
        {tab === 'account-list' && (
          <AccountListTab
            rows={filteredAccounts}
            total={data.accountList.length}
            search={search}
            setSearch={setSearch}
            fltAe={fltAe}
            setFltAe={setFltAe}
            fltIndustry={fltIndustry}
            setFltIndustry={setFltIndustry}
            fltDtc={fltDtc}
            setFltDtc={setFltDtc}
            fltType={fltType}
            setFltType={setFltType}
            industries={industries}
          />
        )}
      </div>

      {aeDrill && (
        <AeDrillDrawer
          mode={aeDrill.mode}
          ae={aeDrill.ae}
          accountList={data.accountList}
          onClose={() => setAeDrill(null)}
        />
      )}
      {industryDrill && (
        <IndustryDrillDrawer
          industry={industryDrill}
          accountList={data.accountList}
          onClose={() => setIndustryDrill(null)}
        />
      )}
      {activityDrill && (
        <ActivityDrillDrawer
          date={activityDrill}
          accountList={data.accountList}
          onClose={() => setActivityDrill(null)}
        />
      )}
    </div>
  )
}

function sfAccountUrl(accountId: string): string {
  return `https://banff.lightning.force.com/lightning/r/Account/${encodeURIComponent(accountId)}/view`
}

function DtcPill({ priority }: { priority: string | null }) {
  return <PriorityLanePill priority={priority} />
}

/** DTC / PBR (B2B) priority lanes — same High / Medium / Low styling. */
function PriorityLanePill({ priority }: { priority: string | null }) {
  if (priority === 'High') {
    return <span className="inline-block whitespace-nowrap rounded px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 text-[10px]">High</span>
  }
  if (priority === 'Medium') {
    return <span className="inline-block whitespace-nowrap rounded px-1.5 py-0.5 bg-orange-500/20 text-orange-300 text-[10px]">Med</span>
  }
  if (priority === 'Low') {
    return <span className="inline-block whitespace-nowrap rounded px-1.5 py-0.5 bg-gray-500/20 text-gray-300 text-[10px]">Low</span>
  }
  return <span className="text-gray-600">—</span>
}

function AeDrillDrawer({
  mode,
  ae,
  accountList,
  onClose,
}: {
  mode: 'accounts' | 'pipeline'
  ae: string
  accountList: EmEaAccountRow[]
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows = useMemo(() => {
    const base = accountList.filter((a) => a.ae === ae)
    if (mode === 'pipeline') {
      return base.filter((a) => a.aeAccountOwnedPipelineUsd > 0)
    }
    return [...base].sort((a, b) =>
      (a.accountName || a.accountId).localeCompare(b.accountName || b.accountId, undefined, {
        sensitivity: 'base',
      }),
    )
  }, [accountList, ae, mode])

  const totalRevenue = rows.reduce((s, r) => s + (r.revenueUsd ?? 0), 0)
  const totalPipeline = rows.reduce((s, r) => s + r.pipelineUsd, 0)
  const totalPbr = rows.reduce((s, r) => s + r.openPbrUsd, 0)
  const totalWonPbr = rows.reduce((s, r) => s + r.closedWonPbrUsd, 0)
  const withOpenOpps = rows.filter((r) => r.openOpps > 0).length

  const title = mode === 'pipeline' ? `${ae} — Open Pipeline` : `${ae} — Accounts`
  const subtitle =
    mode === 'pipeline'
      ? `${rows.length} ${rows.length === 1 ? 'account' : 'accounts'} with pipeline > 0`
      : `${rows.length} ${rows.length === 1 ? 'account' : 'accounts'} in book`

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ae-drill-drawer-title"
    >
      <button
        type="button"
        className="absolute inset-0 z-0 bg-black/25"
        aria-label="Close panel"
        onClick={onClose}
      />
      <div
        className="relative z-10 flex h-screen max-h-[100dvh] w-full shrink-0 flex-col border-l border-white/10 bg-[#0f0f16] shadow-[0_0_40px_rgba(0,0,0,0.45)] sm:w-[min(40vw,680px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
          <div>
            <h2 id="ae-drill-drawer-title" className="text-lg font-semibold text-white pr-2">
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-white/10 px-4 py-3 sm:grid-cols-6 sm:gap-4 sm:px-6">
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">
              {mode === 'pipeline' ? 'With pipeline' : 'Accounts'}
            </div>
            <div className="text-lg font-semibold text-white tabular-nums sm:text-xl">{rows.length}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Total revenue</div>
            <div className="text-lg font-semibold text-sky-300 tabular-nums sm:text-xl">{fmtUsd(totalRevenue)}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Open pipeline</div>
            <div className="text-lg font-semibold text-emerald-300 tabular-nums sm:text-xl">{fmtUsd(totalPipeline)}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Open PBR</div>
            <div className="text-lg font-semibold text-white tabular-nums sm:text-xl">{fmtUsd(totalPbr)}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Won PBR</div>
            <div className="text-lg font-semibold text-white tabular-nums sm:text-xl">{fmtUsd(totalWonPbr)}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">With open opps</div>
            <div className="text-lg font-semibold text-white tabular-nums sm:text-xl">{withOpenOpps}</div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-1 sm:px-6">
          {mode === 'pipeline' ? (
            <table className="w-full table-fixed border-collapse text-[11px] leading-tight sm:text-xs sm:leading-snug">
              <colgroup>
                <col className="w-[22%]" />
                <col className="w-[11%]" />
                <col className="w-[12%]" />
                <col className="w-[9%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
                <col className="w-[11%]" />
                <col className="w-[11%]" />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-[#0f0f16] text-left text-[10px] uppercase tracking-wide text-gray-500 shadow-[0_1px_0_0_rgba(255,255,255,0.06)]">
                <tr>
                  <th className="px-1.5 py-1.5 sm:px-2">Account</th>
                  <th className="px-1.5 py-1.5 sm:px-2">AE</th>
                  <th className="px-1.5 py-1.5 sm:px-2">Industry</th>
                  <th className="px-1.5 py-1.5 sm:px-2">DTC</th>
                  <th className="px-1.5 py-1.5 text-right sm:px-2">Revenue</th>
                  <th className="px-1.5 py-1.5 text-right sm:px-2">Pipeline</th>
                  <th className="px-1.5 py-1.5 text-right text-sky-400 sm:px-2">Open PBR</th>
                  <th className="px-1.5 py-1.5 text-right text-violet-400 sm:px-2">Won PBR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rows.map((r) => (
                  <tr key={r.accountId} className="hover:bg-white/[0.04]">
                    <td className="truncate px-1.5 py-1 sm:px-2 sm:py-1.5" title={r.accountName || r.accountId}>
                      <a
                        href={sfAccountUrl(r.accountId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-400 hover:underline"
                      >
                        {r.accountName || r.accountId}
                      </a>
                    </td>
                    <td className="truncate px-1.5 py-1 text-gray-300 sm:px-2 sm:py-1.5" title={r.ae}>
                      {r.ae}
                    </td>
                    <td className="truncate px-1.5 py-1 text-gray-400 sm:px-2 sm:py-1.5" title={r.industry ?? ''}>
                      {r.industry}
                    </td>
                    <td className="px-1.5 py-1 sm:px-2 sm:py-1.5 overflow-hidden">
                      <DtcPill priority={r.dtcPriority} />
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-gray-300 sm:px-2 sm:py-1.5">
                      {fmtUsd(r.revenueUsd ?? 0)}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-emerald-300/90 sm:px-2 sm:py-1.5">
                      {fmtUsd(r.aeAccountOwnedPipelineUsd)}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-sky-300/80 sm:px-2 sm:py-1.5">
                      {r.openPbrUsd > 0 ? fmtUsd(r.openPbrUsd) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-violet-300/80 sm:px-2 sm:py-1.5">
                      {r.closedWonPbrUsd > 0 ? fmtUsd(r.closedWonPbrUsd) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full table-fixed border-collapse text-[11px] leading-tight sm:text-xs sm:leading-snug">
              <colgroup>
                <col className="w-[28%]" />
                <col className="w-[14%]" />
                <col className="w-[17%]" />
                <col className="w-[9%]" />
                <col className="w-[16%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-[#0f0f16] text-left text-[10px] uppercase tracking-wide text-gray-500 shadow-[0_1px_0_0_rgba(255,255,255,0.06)]">
                <tr>
                  <th className="px-1.5 py-1.5 sm:px-2">Account</th>
                  <th className="px-1.5 py-1.5 sm:px-2">AE</th>
                  <th className="px-1.5 py-1.5 sm:px-2">Industry</th>
                  <th className="px-1.5 py-1.5 sm:px-2">DTC</th>
                  <th className="px-1.5 py-1.5 text-right sm:px-2">Revenue</th>
                  <th className="px-1.5 py-1.5 sm:px-2">PBR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rows.map((r) => (
                  <tr key={r.accountId} className="hover:bg-white/[0.04]">
                    <td className="truncate px-1.5 py-1 sm:px-2 sm:py-1.5" title={r.accountName || r.accountId}>
                      <a
                        href={sfAccountUrl(r.accountId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-400 hover:underline"
                      >
                        {r.accountName || r.accountId}
                      </a>
                    </td>
                    <td className="truncate px-1.5 py-1 text-gray-300 sm:px-2 sm:py-1.5" title={r.ae}>
                      {r.ae}
                    </td>
                    <td className="truncate px-1.5 py-1 text-gray-400 sm:px-2 sm:py-1.5" title={r.industry ?? ''}>
                      {r.industry}
                    </td>
                    <td className="px-1.5 py-1 sm:px-2 sm:py-1.5">
                      <DtcPill priority={r.dtcPriority} />
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-gray-300 sm:px-2 sm:py-1.5">
                      {fmtUsd(r.revenueUsd ?? 0)}
                    </td>
                    <td className="px-1.5 py-1 sm:px-2 sm:py-1.5">
                      <PriorityLanePill priority={r.pbrPriority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {rows.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-gray-500">
              {mode === 'pipeline'
                ? 'No accounts with open pipeline for this AE.'
                : 'No accounts for this AE.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function OverviewTab({
  kpis,
  overview,
  onAccountsByAeBarClick,
  onPipelineBarClick,
}: {
  kpis: EmEaBookOfBusinessPayload['kpis']
  overview: EmEaBookOfBusinessPayload['overview']
  onAccountsByAeBarClick: (ae: string) => void
  onPipelineBarClick: (ae: string) => void
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          label="Total Accounts"
          value={kpis.totalAccounts.toLocaleString()}
          sub={`${EMEA_ACCOUNT_EXECUTIVES.length} AEs`}
        />
        <KpiCard
          label="Customers"
          value={kpis.customers.toLocaleString()}
          sub={`${kpis.prospects.toLocaleString()} prospects`}
        />
        <KpiCard
          label="Total Revenue"
          value={fmtUsd(kpis.totalRevenueAnnualUsd)}
          sub="Annual"
        />
        <KpiCard
          label="Open Pipeline"
          value={fmtUsd(kpis.openPipelineUsd)}
          sub={`${kpis.accountsWithOpenOpps} accounts with opps`}
          labelClassName="text-emerald-400"
          valueClassName="text-emerald-400"
        />
        <KpiCard
          label="Open PBR"
          value={fmtUsd(kpis.openPbrUsd)}
          sub="Proj. Billed Revenue"
          labelClassName="text-sky-400"
          valueClassName="text-sky-200"
        />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Accounts by AE">

          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={overview.accountsByAe}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 11 }} angle={-20} textAnchor="end" height={80} />
              <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} />
              <Tooltip
                content={TOOLTIP_ACCOUNTS_BY_AE}
                cursor={{ fill: 'rgba(255,255,255,0.07)' }}
                offset={10}
              />
              <Bar
                dataKey="value"
                radius={[4, 4, 0, 0]}
                cursor="pointer"
                onClick={(_, index) => {
                  const row = overview.accountsByAe[index]
                  if (row?.name) onAccountsByAeBarClick(row.name)
                }}
              >
                {overview.accountsByAe.map((entry) => (
                  <Cell key={entry.name} fill={colorForAe(entry.name)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Pipeline by AE">

          <ResponsiveContainer width="100%" height={320}>
            <BarChart layout="vertical" data={overview.pipelineByAe} margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis type="number" tick={{ fill: '#9ca3af', fontSize: 11 }} tickFormatter={(v) => fmtUsd(v)} />
              <YAxis type="category" dataKey="name" width={120} tick={{ fill: '#9ca3af', fontSize: 11 }} />
              <Tooltip
                content={TOOLTIP_PIPELINE_BY_AE}
                cursor={{ fill: 'rgba(255,255,255,0.07)' }}
                offset={10}
              />
              <Bar
                dataKey="value"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(_, index) => {
                  const row = overview.pipelineByAe[index]
                  if (row?.name) onPipelineBarClick(row.name)
                }}
              >
                {overview.pipelineByAe.map((entry) => (
                  <Cell key={entry.name} fill={colorForAe(entry.name)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Account type">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={overview.accountType}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                paddingAngle={2}
              >
                {overview.accountType.map((_, i) => (
                  <Cell key={i} fill={i === 0 ? '#4f46e5' : '#60a5fa'} />
                ))}
              </Pie>
              <Legend />
              <Tooltip {...TOOLTIP_DARK} formatter={(v: number) => [v, 'Accounts']} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}

function ByIndustryTab({
  industryAeFilter,
  setIndustryAeFilter,
  industryFiltered,
  onIndustryClick,
}: {
  industryAeFilter: string
  setIndustryAeFilter: (v: string) => void
  industryFiltered: ReturnType<typeof aggregateIndustryFromAccountRows>
  onIndustryClick: (industry: string) => void
}) {
  const topAcc = industryFiltered.accountsByIndustry.slice(0, 12)
  const topPipe = industryFiltered.pipelineByIndustry.slice(0, 12)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setIndustryAeFilter('all')}
          className={`rounded-full px-3 py-1 text-sm ${
            industryAeFilter === 'all'
              ? 'bg-violet-600 text-white'
              : 'bg-white/10 text-gray-300 hover:bg-white/15'
          }`}
        >
          All AEs
        </button>
        {EMEA_ACCOUNT_EXECUTIVES.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setIndustryAeFilter(name)}
            className={`rounded-full px-3 py-1 text-sm ${
              industryAeFilter === name
                ? 'bg-violet-600 text-white'
                : 'bg-white/10 text-gray-300 hover:bg-white/15'
            }`}
          >
            {name.split(' ')[0]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Accounts by Industry">
          <ResponsiveContainer width="100%" height={360}>
            <BarChart layout="vertical" data={topAcc} margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis type="number" tick={{ fill: '#9ca3af', fontSize: 10 }} />
              <YAxis type="category" dataKey="industry" width={140} tick={{ fill: '#9ca3af', fontSize: 10 }} />
              <Tooltip {...TOOLTIP_DARK} />
              <Bar dataKey="count" fill="#6366f1" radius={[0, 4, 4, 0]} cursor="pointer"
                onClick={(entry) => { if (entry?.industry) onIndustryClick(String(entry.industry)) }}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Pipeline by Industry">
          {(() => {
            const withPipeline = topPipe.filter((d) => d.pipelineUsd > 0)
            const chartHeight = Math.max(260, withPipeline.length * 32)
            return (
              <ResponsiveContainer width="100%" height={chartHeight}>
                <BarChart layout="vertical" data={withPipeline} margin={{ left: 8, right: 64, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#333" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#9ca3af', fontSize: 10 }} tickFormatter={(v) => `$${(v / 1e6).toFixed(1)}M`} />
                  <YAxis type="category" dataKey="industry" width={150} tick={{ fill: '#9ca3af', fontSize: 10 }} />
                  <Tooltip {...TOOLTIP_DARK} formatter={(v: number) => [fmtUsd(v), 'Pipeline']} />
                  <Bar dataKey="pipelineUsd" fill="#22c55e" radius={[0, 4, 4, 0]} cursor="pointer"
                    onClick={(entry) => { if (entry?.industry) onIndustryClick(String(entry.industry)) }}
                  >
                    <LabelList dataKey="pipelineUsd" position="right" formatter={(v: number) => fmtUsd(v)} style={{ fill: '#6b7280', fontSize: 10 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )
          })()}
        </ChartCard>
      </div>
    </div>
  )
}

function DtcTab({ dtc }: { dtc: EmEaBookOfBusinessPayload['dtcPriority'] }) {
  const pieData = dtc.distribution.filter((d) => d.count > 0 || d.priority === 'None')
  const colors: Record<string, string> = {
    High: '#22c55e',
    Medium: '#f97316',
    Low: '#9ca3af',
    None: '#374151',
  }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ChartCard title="DTC Priority Distribution">
        <ResponsiveContainer width="100%" height={300}>
          <PieChart>
            <Pie
              data={pieData}
              dataKey="count"
              nameKey="priority"
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={90}
            >
              {pieData.map((e) => (
                <Cell key={e.priority} fill={colors[e.priority] ?? '#6b7280'} />
              ))}
            </Pie>
            <Legend />
            <Tooltip {...TOOLTIP_DARK} />
          </PieChart>
        </ResponsiveContainer>
      </ChartCard>
      <ChartCard title="Pipeline by DTC Priority">
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={dtc.pipelineByPriority}>
            <CartesianGrid strokeDasharray="3 3" stroke="#333" />
            <XAxis dataKey="priority" tick={{ fill: '#9ca3af', fontSize: 11 }} />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} tickFormatter={(v) => `$${(v / 1e6).toFixed(0)}M`} />
            <Tooltip {...TOOLTIP_DARK} formatter={(v: number) => [fmtUsd(v), 'Pipeline']} />
            <Bar dataKey="pipelineUsd" fill="#22c55e" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}

const TOOLTIP_CLOSED_WON_PBR_BY_AE = createAeBarTooltip('Closed-Won PBR', fmtUsd)

const TOOLTIP_PBR_BY_AE = createAeBarTooltip('PBR', fmtUsd)

function OpenPipelineTab({
  openPipeline,
  kpis,
  onPipelineBarClick,
  onAeBarClick,
}: {
  openPipeline: EmEaBookOfBusinessPayload['openPipeline']
  kpis: EmEaBookOfBusinessPayload['kpis']
  onPipelineBarClick: (ae: string) => void
  onAeBarClick: (ae: string) => void
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#14141f] p-5">
          <div className="text-xs text-gray-500 uppercase tracking-widest">Accounts w/ open pipeline</div>
          <div className="text-5xl font-bold text-sky-400 mt-2">{openPipeline.accountsWithOpenPipeline}</div>
          <div className="text-sm text-gray-500 mt-1">of {kpis.totalAccounts} total</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141f] p-5">
          <div className="text-xs text-gray-500 uppercase tracking-widest">Total open PBR</div>
          <div className="text-5xl font-bold text-sky-400 mt-2">{fmtUsd(openPipeline.totalOpenPbrUsd)}</div>
          <div className="text-sm text-gray-500 mt-1">Across all</div>
        </div>
      </div>
      <ChartCard title="Total Open Pipeline by AE">
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={openPipeline.pipelineByAe} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 11 }} />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} tickFormatter={(v) => `$${(v / 1e6).toFixed(1)}M`} />
            <Tooltip
              content={TOOLTIP_OPEN_PIPELINE_AE}
              cursor={{ fill: 'rgba(255,255,255,0.07)' }}
              offset={10}
            />
            <Bar
              dataKey="pipelineUsd"
              radius={[4, 4, 0, 0]}
              cursor="pointer"
              onClick={(_, index) => {
                const row = openPipeline.pipelineByAe[index]
                if (row?.name) onPipelineBarClick(row.name)
              }}
            >
              {openPipeline.pipelineByAe.map((e) => (
                <Cell key={e.name} fill={colorForAe(e.name)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      <ChartCard title="Open PBR by AE">
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={openPipeline.pbrByAe} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 11 }} />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} tickFormatter={(v) => `$${(v / 1e6).toFixed(1)}M`} />
            <Tooltip
              content={TOOLTIP_PBR_BY_AE}
              cursor={{ fill: 'rgba(255,255,255,0.07)' }}
              offset={10}
            />
            <Bar dataKey="pbrUsd" radius={[4, 4, 0, 0]} cursor="pointer"
              onClick={(_, index) => {
                const row = openPipeline.pbrByAe[index]
                if (row?.name) onPipelineBarClick(row.name)
              }}
            >
              {openPipeline.pbrByAe.map((e) => (
                <Cell key={e.name} fill={colorForAe(e.name)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      <ChartCard title="Accounts with Open Pipeline">
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={openPipeline.accountsWithOppsByAe} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 11 }} />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} />
            <Tooltip {...TOOLTIP_DARK} />
            <Legend />
            <Bar dataKey="withOpps" stackId="a" fill="#22c55e" name="With Open Opps" radius={[0, 0, 0, 0]} cursor="pointer"
              onClick={(_, index) => {
                const row = openPipeline.accountsWithOppsByAe[index]
                if (row?.name) onAeBarClick(row.name)
              }}
            />
            <Bar dataKey="withoutOpps" stackId="a" fill="#4b5563" name="No Open Opps" radius={[4, 4, 0, 0]} cursor="pointer"
              onClick={(_, index) => {
                const row = openPipeline.accountsWithOppsByAe[index]
                if (row?.name) onAeBarClick(row.name)
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}

function RecentActivityTab({
  recentActivity,
  onDateClick,
}: {
  recentActivity: { date: string; count: number }[]
  onDateClick: (date: string) => void
}) {
  const data = [...recentActivity].sort((a, b) => a.date.localeCompare(b.date)).slice(-20)
  return (
    <ChartCard title="Accounts by Last Updated (Recent Activity)">
      <ResponsiveContainer width="100%" height={380}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#333" />
          <XAxis dataKey="date" tick={{ fill: '#9ca3af', fontSize: 10 }} angle={-35} textAnchor="end" height={90} />
          <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} />
          <Tooltip {...TOOLTIP_DARK} />
          <Bar
            dataKey="count"
            fill="#a855f7"
            radius={[4, 4, 0, 0]}
            cursor="pointer"
            onClick={(entry) => {
              if (entry?.date) onDateClick(String(entry.date))
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

function IndustryDrillDrawer({
  industry,
  accountList,
  onClose,
}: {
  industry: string
  accountList: EmEaAccountRow[]
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows = useMemo(() =>
    accountList
      .filter((a) => (a.industry || 'Other') === industry)
      .sort((a, b) => b.openPbrUsd - a.openPbrUsd),
    [accountList, industry],
  )

  const totalRevenue = rows.reduce((s, r) => s + (r.revenueUsd ?? 0), 0)
  const totalPipeline = rows.reduce((s, r) => s + r.pipelineUsd, 0)
  const withOpenOpps = rows.filter((r) => r.openOpps > 0).length

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <button type="button" className="absolute inset-0 z-0 bg-black/25" aria-label="Close panel" onClick={onClose} />
      <div
        className="relative z-10 flex h-screen max-h-[100dvh] w-full shrink-0 flex-col border-l border-white/10 bg-[#0f0f16] shadow-[0_0_40px_rgba(0,0,0,0.45)] sm:w-[min(55vw,820px)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold text-white pr-2">Industry: {industry}</h2>
            <p className="mt-0.5 text-sm text-gray-500">{rows.length} {rows.length === 1 ? 'account' : 'accounts'}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white" aria-label="Close">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Stats bar */}
        <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-white/10 px-4 py-3 sm:grid-cols-4 sm:gap-4 sm:px-6">
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Accounts</div>
            <div className="text-lg font-semibold text-white tabular-nums sm:text-xl">{rows.length}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Total revenue</div>
            <div className="text-lg font-semibold text-sky-300 tabular-nums sm:text-xl">{fmtUsd(totalRevenue)}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">Open pipeline</div>
            <div className="text-lg font-semibold text-emerald-300 tabular-nums sm:text-xl">{fmtUsd(totalPipeline)}</div>
          </div>
          <div className="flex flex-col">
            <div className="min-h-[2.5rem] text-[10px] uppercase tracking-wide text-gray-500">With open opps</div>
            <div className="text-lg font-semibold text-white tabular-nums sm:text-xl">{withOpenOpps}</div>
          </div>
        </div>

        {/* Table */}
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-1 sm:px-6">
          <table className="w-full table-fixed border-collapse text-[11px] leading-tight sm:text-xs sm:leading-snug">
            <colgroup>
              <col className="w-[30%]" />
              <col className="w-[18%]" />
              <col className="w-[10%]" />
              <col className="w-[18%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-[#0f0f16] text-left text-[10px] uppercase tracking-wide text-gray-500 shadow-[0_1px_0_0_rgba(255,255,255,0.06)]">
              <tr>
                <th className="px-1.5 py-1.5 sm:px-2">Account</th>
                <th className="px-1.5 py-1.5 sm:px-2">AE</th>
                <th className="px-1.5 py-1.5 sm:px-2">DTC</th>
                <th className="px-1.5 py-1.5 text-right sm:px-2">Revenue</th>
                <th className="px-1.5 py-1.5 text-right text-sky-400 sm:px-2">Open PBR</th>
                <th className="px-1.5 py-1.5 text-right text-emerald-400 sm:px-2">Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map((r) => (
                <tr key={r.accountId} className="hover:bg-white/[0.03]">
                  <td className="truncate px-1.5 py-1 sm:px-2">
                    <a href={sfAccountUrl(r.accountId)} target="_blank" rel="noreferrer" className="text-violet-300 hover:underline">
                      {r.accountName || r.accountId}
                    </a>
                  </td>
                  <td className="truncate px-1.5 py-1 text-gray-300 sm:px-2">{r.ae.split(' ')[0]}</td>
                  <td className="px-1.5 py-1 sm:px-2"><DtcPill priority={r.dtcPriority} /></td>
                  <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-gray-300 sm:px-2">{fmtUsd(r.revenueUsd ?? 0)}</td>
                  <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-sky-300/90 sm:px-2">
                    {r.openPbrUsd > 0 ? fmtUsd(r.openPbrUsd) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-1 text-right tabular-nums text-emerald-300/90 sm:px-2">
                    {r.pipelineUsd > 0 ? fmtUsd(r.pipelineUsd) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function ActivityDrillDrawer({
  date,
  accountList,
  onClose,
}: {
  date: string
  accountList: EmEaAccountRow[]
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows = useMemo(
    () =>
      accountList
        .filter((a) => a.lastUpdated === date)
        .sort((a, b) => (a.accountName || a.accountId).localeCompare(b.accountName || b.accountId, undefined, { sensitivity: 'base' })),
    [accountList, date],
  )

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-drill-drawer-title"
    >
      <button
        type="button"
        className="absolute inset-0 z-0 bg-black/25"
        aria-label="Close panel"
        onClick={onClose}
      />
      <div
        className="relative z-10 flex h-screen max-h-[100dvh] w-full shrink-0 flex-col border-l border-white/10 bg-[#0f0f16] shadow-[0_0_40px_rgba(0,0,0,0.45)] sm:w-[min(40vw,680px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
          <div>
            <h2 id="activity-drill-drawer-title" className="text-lg font-semibold text-white pr-2">
              Updated on {date}
            </h2>
            <p className="mt-0.5 text-sm text-gray-500">
              {rows.length} {rows.length === 1 ? 'account' : 'accounts'} last modified on this date
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-1 sm:px-6">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-left text-[10px] uppercase tracking-wide text-gray-500">
                <th className="py-2 pr-3">Account</th>
                <th className="py-2 pr-3">AE</th>
                <th className="py-2 pr-3">Industry</th>
                <th className="py-2 text-right">Pipeline</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.accountId} className="border-b border-white/5 hover:bg-white/5">
                  <td className="py-1.5 pr-3">
                    <a
                      href={sfAccountUrl(r.accountId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-violet-300 hover:underline"
                    >
                      {r.accountName || r.accountId}
                    </a>
                  </td>
                  <td className="py-1.5 pr-3 text-gray-400">{r.ae}</td>
                  <td className="py-1.5 pr-3 text-gray-400">{r.industry || '—'}</td>
                  <td className="py-1.5 text-right tabular-nums text-emerald-300">
                    {r.pipelineUsd > 0 ? fmtUsd(r.pipelineUsd) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function AccountListTab({
  rows,
  total,
  search,
  setSearch,
  fltAe,
  setFltAe,
  fltIndustry,
  setFltIndustry,
  fltDtc,
  setFltDtc,
  fltType,
  setFltType,
  industries,
}: {
  rows: EmEaAccountRow[]
  total: number
  search: string
  setSearch: (s: string) => void
  fltAe: string
  setFltAe: (s: string) => void
  fltIndustry: string
  setFltIndustry: (s: string) => void
  fltDtc: string
  setFltDtc: (s: string) => void
  fltType: string
  setFltType: (s: string) => void
  industries: string[]
}) {
  const [sortKey, setSortKey] = useState<'openPbrUsd' | 'revenueUsd' | 'pipelineUsd' | 'name'>('openPbrUsd')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  function toggleSort(key: typeof sortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(key); setSortDir('desc') }
  }

  const sorted = [...rows].sort((a, b) => {
    let av: number | string, bv: number | string
    if (sortKey === 'name') { av = a.accountName ?? ''; bv = b.accountName ?? '' }
    else if (sortKey === 'revenueUsd') { av = a.revenueUsd ?? 0; bv = b.revenueUsd ?? 0 }
    else if (sortKey === 'pipelineUsd') { av = a.pipelineUsd; bv = b.pipelineUsd }
    else { av = a.openPbrUsd; bv = b.openPbrUsd }
    if (typeof av === 'string') return sortDir === 'asc' ? av.localeCompare(bv as string) : (bv as string).localeCompare(av)
    return sortDir === 'asc' ? (av as number) - (bv as number) : (bv as number) - (av as number)
  })

  const totalRevenue = rows.reduce((s, r) => s + (r.revenueUsd ?? 0), 0)
  const totalPipeline = rows.reduce((s, r) => s + r.pipelineUsd, 0)
  const withOpenOpps = rows.filter((r) => r.openOpps > 0).length

  function SortIcon({ col }: { col: typeof sortKey }) {
    if (sortKey !== col) return <span className="ml-1 text-gray-600">↕</span>
    return <span className="ml-1 text-violet-400">{sortDir === 'asc' ? '↑' : '↓'}</span>
  }

  return (
    <div className="space-y-4">
      {/* Stats bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-white/10 bg-[#14141f] px-4 py-3">
          <div className="text-[10px] uppercase tracking-widest text-gray-500">Accounts</div>
          <div className="text-2xl font-bold text-white mt-0.5">{rows.length}</div>
          <div className="text-xs text-gray-600 mt-0.5">of {total} total</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141f] px-4 py-3">
          <div className="text-[10px] uppercase tracking-widest text-gray-500">Total Revenue</div>
          <div className="text-2xl font-bold text-white mt-0.5">{fmtUsd(totalRevenue)}</div>
          <div className="text-xs text-gray-600 mt-0.5">Annual (ATR)</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141f] px-4 py-3">
          <div className="text-[10px] uppercase tracking-widest text-gray-500">Open Pipeline</div>
          <div className="text-2xl font-bold text-sky-400 mt-0.5">{fmtUsd(totalPipeline)}</div>
          <div className="text-xs text-gray-600 mt-0.5">Territory accounts</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141f] px-4 py-3">
          <div className="text-[10px] uppercase tracking-widest text-gray-500">With Open Opps</div>
          <div className="text-2xl font-bold text-emerald-400 mt-0.5">{withOpenOpps}</div>
          <div className="text-xs text-gray-600 mt-0.5">of {rows.length} accounts</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="search"
          placeholder="Search accounts…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-lg bg-[#14141f] border border-white/10 px-3 py-1.5 text-sm w-full max-w-xs text-white placeholder:text-gray-500"
        />
        <select
          value={fltAe}
          onChange={(e) => setFltAe(e.target.value)}
          className="rounded-lg bg-[#14141f] border border-white/10 px-2 py-1.5 text-sm text-white"
        >
          <option value="all">All AEs</option>
          {EMEA_ACCOUNT_EXECUTIVES.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <select
          value={fltIndustry}
          onChange={(e) => setFltIndustry(e.target.value)}
          className="rounded-lg bg-[#14141f] border border-white/10 px-2 py-1.5 text-sm text-white"
        >
          <option value="all">All Industries</option>
          {industries.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </select>
        <select
          value={fltDtc}
          onChange={(e) => setFltDtc(e.target.value)}
          className="rounded-lg bg-[#14141f] border border-white/10 px-2 py-1.5 text-sm text-white"
        >
          <option value="all">All DTC</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
          <option value="none">None / —</option>
        </select>
        <select
          value={fltType}
          onChange={(e) => setFltType(e.target.value)}
          className="rounded-lg bg-[#14141f] border border-white/10 px-2 py-1.5 text-sm text-white"
        >
          <option value="all">All Types</option>
          <option value="Customer">Customer</option>
          <option value="Prospect">Prospect</option>
        </select>
        <span className="text-xs text-gray-500 ml-auto">{rows.length} accounts</span>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-white/10 overflow-hidden">
        <div className="max-h-[min(65vh,680px)] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#14141f] sticky top-0 z-10 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2 cursor-pointer select-none hover:text-gray-300" onClick={() => toggleSort('name')}>
                  Account<SortIcon col="name" />
                </th>
                <th className="px-3 py-2">AE</th>
                <th className="px-3 py-2">Industry</th>
                <th className="px-3 py-2">DTC</th>
                <th className="px-3 py-2 text-right cursor-pointer select-none hover:text-gray-300" onClick={() => toggleSort('revenueUsd')}>
                  Revenue<SortIcon col="revenueUsd" />
                </th>
                <th className="px-3 py-2 text-right cursor-pointer select-none hover:text-gray-300 text-sky-400/80" onClick={() => toggleSort('openPbrUsd')}>
                  Open PBR<SortIcon col="openPbrUsd" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sorted.map((r) => (
                <tr key={r.accountId} className="hover:bg-white/5">
                  <td className="px-3 py-2 max-w-[220px]">
                    <a
                      href={sfAccountUrl(r.accountId)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-violet-300 hover:text-violet-200 hover:underline truncate block"
                      title={r.accountName ?? r.accountId}
                    >
                      {r.accountName || r.accountId}
                    </a>
                  </td>
                  <td className="px-3 py-2 text-gray-300 whitespace-nowrap">{r.ae.split(' ')[0]}</td>
                  <td className="px-3 py-2 text-gray-400 truncate max-w-[120px]" title={r.industry ?? ''}>{r.industry}</td>
                  <td className="px-3 py-2">
                    <DtcPill priority={r.dtcPriority} />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-gray-300">{r.revenueUsd ? fmtUsd(r.revenueUsd) : '—'}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-sky-300/90">{r.openPbrUsd > 0 ? fmtUsd(r.openPbrUsd) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  sub,
  labelClassName,
  valueClassName,
}: {
  label: string
  value: string
  sub: string
  labelClassName?: string
  valueClassName?: string
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#14141f] p-4">
      <div className={`text-xs uppercase tracking-wide ${labelClassName ?? 'text-gray-500'}`}>{label}</div>
      <div className={`text-2xl font-semibold mt-1 ${valueClassName ?? 'text-white'}`}>{value}</div>
      <div className="text-sm text-gray-500 mt-1">{sub}</div>
    </div>
  )
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#14141f] p-4">
      <h3 className="text-sm font-medium text-gray-300 mb-3">{title}</h3>
      {children}
    </div>
  )
}
