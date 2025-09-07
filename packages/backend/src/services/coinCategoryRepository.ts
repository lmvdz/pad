import { InfluxDBClient } from '@influxdata/influxdb3-client'

export type CoinCategoryRecord = {
  coin_id: string
  symbol_lower?: string
  name?: string
  category?: string
  categories?: string[]
  market_cap?: number
  fetched_at: Date
  source_updated_at?: string
}

function escTagVal(v: string): string {
  return v.replace(/[,=\s]/g, '\\$&')
}
function escStrField(v: string): string {
  return '"' + v.replace(/"/g, '\\"') + '"'
}

export class CoinCategoryRepository {
  constructor(private client: InfluxDBClient, private measurement = 'crypto_coin_categories') {}

  async write(record: CoinCategoryRecord): Promise<void> {
    const tags: string[] = [
      `coin_id=${escTagVal(record.coin_id)}`,
    ]
    if (record.symbol_lower) tags.push(`symbol_lower=${escTagVal(record.symbol_lower)}`)
    if (record.name) tags.push(`name=${escTagVal(record.name)}`)

    const fields: string[] = []
    if (record.category) fields.push(`category=${escStrField(record.category)}`)
    if (record.categories && record.categories.length) fields.push(`categories=${escStrField(record.categories.join(','))}`)
    if (typeof record.market_cap === 'number' && Number.isFinite(record.market_cap)) fields.push(`market_cap=${record.market_cap}`)
    if (record.source_updated_at) fields.push(`source_updated_at=${escStrField(record.source_updated_at)}`)

    const tsNs = record.fetched_at.getTime() + '000000' // ns
    const line = `${this.measurement},${tags.join(',')} ${fields.join(',')} ${tsNs}`
    await this.client.write(line)
  }

  async getLatestByCoinId(coinId: string): Promise<CoinCategoryRecord | null> {
    const sql = `SELECT category, categories, market_cap, name, symbol_lower, source_updated_at, time FROM ${this.measurement} WHERE coin_id = '${coinId}' ORDER BY time DESC LIMIT 1`
    try {
      const iter = await (this.client as any).query(sql)
      const rows = []
      for await (const row of iter) {
        rows.push(row)
      }

      if (!rows || !rows.length) return null
      const r = rows[0]
      return {
        coin_id: coinId,
        category: r.category ?? undefined,
        categories: typeof r.categories === 'string' ? String(r.categories).split(',') : undefined,
        market_cap: typeof r.market_cap === 'number' ? r.market_cap : undefined,
        name: r.name ?? undefined,
        symbol_lower: r.symbol_lower ?? undefined,
        source_updated_at: r.source_updated_at ?? undefined,
        fetched_at: new Date(r.time),
      }
    } catch (e: any) {
      console.warn(`[CoinCategoryRepository] Query failed for ${coinId}:`, e.message ? e.message : e)
      return null
    }
  }
}

