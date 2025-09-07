import { startAlertWSServer } from '@/realtime/wsServer';
import { alertBus } from '@/realtime/alertBus';
import { AnomalyAlert, AnomalySeverity, AnomalyDetectionMethod } from '@/types';

import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { registerAlertsHttp } from '@/realtime/alertsHttp';
import { startExchangeInfoCache } from '@/realtime/exchangeInfoCache';
import { config } from 'dotenv';

config({ path: '.env.example' });
config({ path: '.env', override: true});

const host = process.env.ALERT_WS_HOST || '0.0.0.0';
const port = Number(process.env.ALERT_WS_PORT || 3001);
const path = process.env.UWS_PATH || '/ws';
const alertsPath = process.env.ALERT_WS_PATH || '/alerts';

// Optional Influx client for /alerts history endpoint
const influxUrl = process.env.INFLUXDB_URL;
const influxToken = process.env.API_TOKEN;
const influxDatabase = process.env.DATABASE;
const influx = (influxUrl && influxToken && influxDatabase) ? new InfluxDBClient({ host: influxUrl, token: influxToken, database: influxDatabase }) : undefined;

// Start exchangeInfo cache early
startExchangeInfoCache();

startAlertWSServer({
  host,
  port,
  path,
  alertsPath,
  busEnabled: false, // NATS-only routing for this dedicated server
  nats: { url: process.env.NATS_URL, subject: process.env.NATS_SUBJECT, name: 'pad-ws-alerts' },
  extraMethodPaths: ['PERCENTAGE_CHANGE','Z_SCORE','MOVING_AVERAGE_DEVIATION','SHORT_HORIZON_SPIKE'],
  register: (app) => { if (influx) registerAlertsHttp(app, influx); }
});

if ((process.env.WS_TEST_EMIT || '0') === '1') {
  let count = 0;
  setInterval(() => {
    count++;
    const now = new Date();
    const price = 60000 + Math.random() * 100;
    const baseline = price - 50;
    const alert: AnomalyAlert = {
      id: 'dedicated-alert-smoke-' + Date.now(),
      symbol: 'BTCUSDT',
      severity: AnomalySeverity.LOW,
      detectionResults: [
        {
          method: AnomalyDetectionMethod.PERCENTAGE_CHANGE,
          isAnomaly: true,
          score: Math.random() * 2,
          threshold: 0.5,
          severity: AnomalySeverity.LOW,
          message: 'Dedicated WS server test alert',
          timestamp: now,
          symbol: 'BTCUSDT',
          currentValue: price,
          baselineValue: baseline,
          metadata: { count }
        }
      ],
      rawData: {
        symbol: 'BTCUSDT',
        event_type: 'markPriceUpdate',
        mark_price: price,
        index_price: baseline,
        estimated_settle_price: baseline,
        funding_rate: 0.0001,
        next_funding_time: Date.now() + 8 * 60 * 60 * 1000,
        timestamp: now
      },
      timestamp: now,
      message: 'LOW anomaly detected for BTCUSDT using PERCENTAGE_CHANGE'
    };
    console.log('[DEDICATED] Emitting test alert', count, alert.id);
    alertBus.emitAlert(alert);
  }, 1000);
}

