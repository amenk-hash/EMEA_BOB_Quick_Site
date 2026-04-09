import { useMemo } from 'react'
import { EmEaBookOfBusinessDashboard } from '@/components/emea-book-of-business/EmEaBookOfBusinessDashboard'
import { createEmEaLoadPayload } from './quickLoad'

export function App() {
  const loadPayload = useMemo(() => createEmEaLoadPayload(), [])
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 bg-zinc-900/80 px-4 py-3 backdrop-blur">
        <h1 className="text-lg font-semibold tracking-tight text-white">EMEA Book of Business</h1>
        <p className="text-xs text-zinc-400">
          Quick Data Warehouse — BigQuery via <code className="text-zinc-300">quick.dw.querySync</code>
        </p>
      </header>
      <main className="p-4">
        <EmEaBookOfBusinessDashboard loadPayload={loadPayload} />
      </main>
    </div>
  )
}
