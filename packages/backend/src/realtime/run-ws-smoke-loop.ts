import { startAlertWSServer } from '@/realtime/wsServer';
import { alertBus } from '@/realtime/alertBus';
import { AnomalyAlert, AnomalySeverity } from '@/types';

const host = '127.0.0.1';
const port = 3002; // different port to avoid collision
const path = '/ws';

startAlertWSServer({ host, port, path });

let count = 0;
const interval = setInterval(() => {
  count++;
  const alert: AnomalyAlert = {
    id: 'smoke-test-' + Date.now(),
    symbol: 'ETHUSDT',
    severity: AnomalySeverity.MEDIUM,
    detectionResults: [
      {
        method: 'SMOKE_TEST_LOOP',
        isAnomaly: true,
        score: Math.random() * 5,
        threshold: 1.0,
        severity: AnomalySeverity.MEDIUM,
        message: 'Loop smoke test alert',
        metadata: { idx: count }
      }
    ],
    rawData: {
      symbol: 'ETHUSDT',
      event_type: 'markPriceUpdate',
      mark_price: 3500 + Math.random() * 100,
      index_price: 3490 + Math.random() * 100,
      estimated_settle_price: 3495,
      funding_rate: 0.0001,
      next_funding_time: Date.now() + 8 * 60 * 60 * 1000,
      timestamp: new Date()
    },
    timestamp: new Date(),
    message: 'MEDIUM anomaly detected for ETHUSDT using SMOKE_TEST_LOOP'
  };
  console.log('[SMOKE-LOOP] Emitting alert', count, alert.id);
  alertBus.emitAlert(alert);
}, 1000);

