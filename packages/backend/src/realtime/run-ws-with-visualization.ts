import { config } from 'dotenv';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { startAlertWSServer } from '@/realtime/wsServer';
import { registerAlertsHttp } from '@/realtime/alertsHttp';
import { startExchangeInfoCache } from '@/realtime/exchangeInfoCache';
import { startIngestion } from '@/ingestion';
import { visualizationBus } from '@/realtime/visualizationBus';
import { ProcessedMarkPriceData } from '@/types';
import { startBinanceAggTradeIngestor } from '@/realtime/binanceAggTradeIngestor';

config();

const host = process.env.UWS_HOST || '0.0.0.0';
const port = Number(process.env.UWS_PORT || 3000); // Use 3000 to avoid conflict with ws:alerts (3001)
const path = process.env.UWS_PATH || '/ws';
const alertsPath = process.env.ALERT_WS_PATH || '/alerts';

// InfluxDB setup for HTTP endpoints
let influx: InfluxDBClient | undefined;
try {
  const url = process.env.INFLUXDB_URL;
  const token = process.env.API_TOKEN;
  const database = process.env.DATABASE;
  if (url && token && database) {
    influx = new InfluxDBClient({ host: url, token, database });
  }
} catch (e) {
  console.warn('[WS] InfluxDB setup failed:', (e as any)?.message || e);
}

// Start exchange info cache
startExchangeInfoCache();

// Start WebSocket server with visualization support enabled
startAlertWSServer({
  host,
  port,
  path,
  alertsPath,
  busEnabled: true, // Enable bus for visualization data
  nats: { url: process.env.NATS_URL, subject: process.env.NATS_SUBJECT, name: 'pad-ws-visualization' },
  extraMethodPaths: ['PERCENTAGE_CHANGE','Z_SCORE','MOVING_AVERAGE_DEVIATION','SHORT_HORIZON_SPIKE'],
  register: (app) => { if (influx) registerAlertsHttp(app, influx); }
});

// Optional: Start Binance aggTrade visualization (server-side aggregation for TradeMonitor)
const enableAggTradeViz = process.env.ENABLE_AGGTRADE_VIZ === '1';
if (enableAggTradeViz) {
  const symbolsEnv = String(process.env.AGGTRADE_SYMBOLS || '').trim();
  const symbols = symbolsEnv ? symbolsEnv.split(',').map(s => s.trim()).filter(Boolean) : ['BTCUSDT', 'ETHUSDT'];
  const intervalsEnv = String(process.env.AGGTRADE_INTERVALS || '').trim();
  const intervals = intervalsEnv ? intervalsEnv.split(',').map(s => Number(s.trim())).filter(n => isFinite(n) && n > 0) : [100, 250, 500, 1000, 2000, 5000];
  console.log('🚀 Starting Binance aggTrade visualization with symbols:', symbols.join(','), 'intervals:', intervals.join(','));
  startBinanceAggTradeIngestor({ symbols, intervalsMs: intervals });
}

// Start ingestion with visualization callback if configured
const enableIngestion = process.env.ENABLE_INGESTION === '1';
if (enableIngestion) {
  const url = process.env.INFLUXDB_URL;
  const token = process.env.API_TOKEN;
  const database = process.env.DATABASE;

  if (url && token && database) {
    const client = new InfluxDBClient({ host: url, token, database });
    
    console.log('🚀 Starting ingestion with visualization broadcasting');
    
    // Callback to emit tick data to visualization bus
    const onProcessed = (data: ProcessedMarkPriceData) => {
      try {
        visualizationBus.emitTick(data);
      } catch (error) {
        console.error('Failed to emit tick data to visualization bus:', error);
      }
    };

    // Start ingestion with visualization callback
    startIngestion(client, onProcessed);
    console.log('✅ Ingestion with visualization broadcasting started');
  } else {
    console.warn('⚠️  ENABLE_INGESTION=1 but missing InfluxDB config, skipping ingestion');
  }
}

console.log(`🔊 WebSocket server with visualization support running on ${host}:${port}${path}`);
console.log('📊 Visualization channel available for real-time tick data');
console.log('🔗 Subscribe with: {"type": "subscribe", "filters": {"channels": ["visualization"]}}');

// Add test data generator if no real ingestion
if (!enableIngestion && process.env.WS_TEST_VISUALIZATION === '1') {
  console.log('🧪 Starting test visualization data generator');

  let tickCount = 0;
  setInterval(() => {
    tickCount++;
    const now = new Date();
    const basePrice = 60000;
    const price = basePrice + (Math.random() - 0.5) * 1000; // ±$500 variation

    const testTick: ProcessedMarkPriceData = {
      symbol: 'BTCUSDT',
      event_type: 'markPriceUpdate',
      mark_price: price,
      index_price: price * 0.999,
      estimated_settle_price: price * 1.001,
      funding_rate: 0.0001,
      next_funding_time: Date.now() + 8 * 60 * 60 * 1000,
      timestamp: now,
      _timeMs: now.getTime(),
      _processed: true,
      volume: Math.random() * 10, // Random volume 0-10 BTC
      side: Math.random() > 0.5 ? 'buy' : 'sell',
      isAggressive: Math.random() > 0.7 // 30% aggressive trades
    };

    try {
      visualizationBus.emitTick(testTick);
      if (tickCount % 10 === 0) {
        console.log(`📊 Generated test tick #${tickCount}: ${testTick.symbol} @ $${testTick.mark_price.toFixed(2)}`);
      }
    } catch (error) {
      console.error('Failed to emit test tick:', error);
    }
  }, 100); // Generate tick every 100ms (10 ticks/second)
}
