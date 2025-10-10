/*
 * Binance aggTrade ingestor for visualization bars
 * - Connects to Binance combined stream for aggTrade events
 * - Aggregates per symbol into fixed intervals (default: 100/250/500/1000/2000/5000 ms)
 * - Emits AggregatedBar payloads via aggregationBus so wsServer can deliver to clients
 */

import WebSocket from 'ws'
import { aggregationBus, type AggregatedBar } from '@/realtime/aggregationBus'
import { toIntervalString } from '@/realtime/aggregationBus'

export type AggTrade = {
  e: 'aggTrade'
  E: number // event time
  s: string // symbol
  a: number // agg trade id
  p: string // price
  q: string // quantity
  f: number // first trade id
  l: number // last trade id
  T: number // trade time
  m: boolean // is buyer the market maker? true => sell-initiated
  M: boolean
}

type Bucket = {
  ts_bucket: number
  count: number
}

type State = {
  // Map<intervalMs, Map<symbol, Bucket>>
  buckets: Map<number, Map<string, Bucket>>
}

export type AggTradeIngestorOptions = {
  symbols: string[]
  intervalsMs?: number[]
  baseUrl?: string // default futures combined stream
  reconnectMs?: number
}

export function startBinanceAggTradeIngestor(opts: AggTradeIngestorOptions) {
  const symbols = (opts.symbols && opts.symbols.length ? opts.symbols : ['BTCUSDT', 'ETHUSDT']).map(s => s.toUpperCase())
  const intervals = (opts.intervalsMs && opts.intervalsMs.length ? opts.intervalsMs : [100, 250, 500, 1000, 2000, 5000])
    .filter(n => n > 0)
  const baseUrl = opts.baseUrl || 'wss://fstream.binance.com/stream'
  const reconnectMs = Math.max(1000, opts.reconnectMs || 3000)

  const state: State = { buckets: new Map() }
  for (const ms of intervals) state.buckets.set(ms, new Map())

  // Rolling history for ratioToMedian per symbol & interval
  const baselineWindowMs = 60_000
  const history: Map<number, Map<string, { counts: number[]; maxLen: number; lastAddedBucket?: number }>> = new Map()
  for (const ms of intervals) history.set(ms, new Map())

  let ws: WebSocket | null = null
  let stopped = false

  function buildUrl(): string {
    const streams = symbols.map(s => `${s.toLowerCase()}@aggTrade`).join('/')
    return `${baseUrl}?streams=${streams}`
  }

  function handleAggTrade(trade: AggTrade) {
    const sym = String(trade.s || '').toUpperCase()
    const ts = Number(trade.T || trade.E || Date.now())
    if (!sym || !isFinite(ts)) return

    for (const intervalMs of intervals) {
      const symBuckets = state.buckets.get(intervalMs)!
      const bucketStart = Math.floor(ts / intervalMs) * intervalMs
      let b = symBuckets.get(sym)
      if (!b || b.ts_bucket !== bucketStart) {
        if (b && b.ts_bucket < bucketStart) emitBar(sym, intervalMs, b)
        b = { ts_bucket: bucketStart, count: 0 }
        symBuckets.set(sym, b)
      }
      // update bucket: count trades only
      b.count += 1

      // Emit snapshot for high-frequency intervals (<= 500ms) to keep UI smooth
      if (intervalMs <= 500) emitBar(sym, intervalMs, b)
    }
  }

  function emitBar(symbol: string, intervalMs: number, b: Bucket) {
    // Baseline history per interval+symbol
    const histByInterval = history.get(intervalMs)!
    const maxLen = Math.max(1, Math.ceil(baselineWindowMs / intervalMs))
    let hist = histByInterval.get(symbol)
    if (!hist) { hist = { counts: [], maxLen, lastAddedBucket: undefined }; histByInterval.set(symbol, hist) }
    else { hist.maxLen = maxLen }

    const currentCount = b.count || 0
    const bucketClosed = Date.now() >= (b.ts_bucket + intervalMs)
    if (bucketClosed && hist.lastAddedBucket !== b.ts_bucket) {
      hist.counts.push(currentCount)
      if (hist.counts.length > hist.maxLen) hist.counts.shift()
      hist.lastAddedBucket = b.ts_bucket
    }

    let ratioToMedian = 1
    if (hist.counts.length > 0) {
      const sorted = [...hist.counts].sort((a,b) => a-b)
      const mid = Math.floor(sorted.length / 2)
      const median = sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2
      ratioToMedian = median > 0 ? currentCount / median : 1
    }

    const bar: AggregatedBar = {
      type: 'viz_aggregate',
      symbol,
      interval: toIntervalString(intervalMs),
      ts_bucket: b.ts_bucket,
      count: currentCount,
      ratioToMedian,
      baselineWindowMs,
      sampleSize: history.get(intervalMs)!.get(symbol)?.counts.length || 0,
    }
    try {
      aggregationBus.emit('aggregate', bar)
    } catch (e) {
      console.warn('[aggTradeIngestor] emit failed:', (e as any)?.message || e)
    }
  }

  function flushStale() {
    const now = Date.now()
    for (const intervalMs of intervals) {
      const symBuckets = state.buckets.get(intervalMs)!
      for (const [sym, b] of symBuckets) {
        if (b.ts_bucket + intervalMs <= now) emitBar(sym, intervalMs, b)
      }
    }
  }

  function connect() {
    if (stopped) return
    const url = buildUrl()
    console.log(`[aggTradeIngestor] Connecting to ${url}`)
    ws = new WebSocket(url)

    ws.on('open', () => {
      console.log('[aggTradeIngestor] Connected')
    })

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString())
        const payload: any = msg?.data || msg
        if (payload && payload.e === 'aggTrade') {
          handleAggTrade(payload as AggTrade)
        }
      } catch (e) {
        console.warn('[aggTradeIngestor] message parse failed:', (e as any)?.message || e)
      }
    })

    ws.on('error', (err) => {
      console.warn('[aggTradeIngestor] WS error:', (err as any)?.message || err)
    })

    ws.on('close', () => {
      console.warn('[aggTradeIngestor] WS closed, will reconnect...')
      if (stopped) return
      setTimeout(connect, reconnectMs)
    })
  }

  const flushTimer = setInterval(flushStale, 100).unref?.()
  connect()

  return {
    stop() {
      stopped = true
      try { clearInterval(flushTimer as any) } catch {}
      try { ws?.close() } catch {}
      ws = null
    }
  }
}

