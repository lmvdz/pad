import { connect, StringCodec } from 'nats'

async function main() {
  const url = process.env.NATS_URL || 'nats://127.0.0.1:4222'
  const base = (process.env.NATS_SUBJECT || 'alerts.v1').replace(/\.v\d+$/, '')
  const subject = `${base}.market.v1.>`
  const name = `pad-market-consumer-${Math.random().toString(36).slice(2, 8)}`

  const sc = StringCodec()
  const nc = await connect({ servers: url, name })
  console.log(`[NATS] Market consumer connected to ${url}, subject=${subject}`)

  const sub = nc.subscribe(subject)
  for await (const m of sub) {
    try {
      const payload = sc.decode(m.data)
      const evt = JSON.parse(payload)
      console.log(`[MARKET] ${m.subject} ->`, evt)
    } catch (e) {
      console.error('[MARKET] decode error:', (e as any)?.message || e)
    }
  }
}

main().catch(e => {
  console.error('[MARKET] consumer failed:', (e as any)?.message || e)
  process.exit(1)
})

