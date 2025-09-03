import { connect, StringCodec, NatsConnection, Subscription } from 'nats'

export type MarketEvent = any

const state = {
  lastByType: new Map<string, MarketEvent>(),
  history: [] as { t: number; type: string; event: MarketEvent }[],
  maxHistory: 200,
}

export function ingestMarketEvent(ev: MarketEvent) {
  const t = String(ev?.type || 'UNKNOWN')
  state.lastByType.set(t, ev)
  state.history.push({ t: Date.now(), type: t, event: ev })
  if (state.history.length > state.maxHistory) state.history.splice(0, state.history.length - state.maxHistory)
}

export function getMarketSnapshot(opts?: { limit?: number }) {
  const limit = Math.max(1, Math.min(500, opts?.limit ?? 50))
  const recent = state.history.slice(-limit)
  const last: Record<string, MarketEvent> = {}
  for (const [k, v] of state.lastByType.entries()) last[k] = v
  return { now: Date.now(), last, recent }
}

export async function startMarketStateNatsBridge(opts?: { url?: string; baseSubject?: string; name?: string }) {
  const url = opts?.url || process.env.NATS_URL || 'nats://127.0.0.1:4222'
  const baseSubject = opts?.baseSubject || `${(process.env.NATS_SUBJECT || 'alerts.v1').replace(/\.v\d+$/, '')}.market.v1`
  const name = opts?.name || `pad-market-http-${Math.random().toString(36).slice(2, 8)}`
  const sc = StringCodec()
  let nc: NatsConnection | null = null

  try {
    nc = await connect({ servers: url, name })
    const sub: Subscription = nc.subscribe(`${baseSubject}.>`)
    ;(async () => {
      for await (const m of sub) {
        try {
          const payload = sc.decode(m.data)
          const evt = JSON.parse(payload)
          ingestMarketEvent(evt)
        } catch {}
      }
    })().catch(() => {})
    // Also listen to base (non-typed) in case some events publish there only
    const base = nc.subscribe(baseSubject)
    ;(async () => {
      for await (const m of base) {
        try { const evt = JSON.parse(sc.decode(m.data)); ingestMarketEvent(evt) } catch {}
      }
    })().catch(() => {})
  } catch (e) {
    console.warn('[MarketState] NATS bridge failed:', (e as any)?.message || e)
  }

  return { stop: async () => { try { await nc?.drain() } catch {} } }
}

