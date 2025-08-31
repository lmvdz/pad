import { startAlertWSServer } from '@/realtime/wsServer';
import { alertBus } from '@/realtime/alertBus';
import { AnomalyAlert, AnomalySeverity } from '@/types';

// Start a local WS server for smoke test on 127.0.0.1:3001/ws
startAlertWSServer({ host: '127.0.0.1', port: 3001, path: '/ws' });

// After a short delay, emit a test alert
setTimeout(() => {
  const alert: AnomalyAlert = {
    id: 'smoke-test-' + Date.now(),
    symbol: 'BTCUSDT',
    severity: AnomalySeverity.HIGH,
    detectionResults: [
      {
        method: 'SMOKE_TEST',
        isAnomaly: true,
        score: 3.14,
        threshold: 2.0,
        severity: AnomalySeverity.HIGH,
        message: 'Smoke test alert',
        metadata: { info: 'test' }
      }
    ],
    rawData: {
      symbol: 'BTCUSDT',
      event_type: 'markPriceUpdate',
      mark_price: 65000,
      index_price: 64850,
      estimated_settle_price: 64880,
      funding_rate: 0.0001,
      next_funding_time: Date.now() + 8 * 60 * 60 * 1000,
      timestamp: new Date()
    },
    timestamp: new Date(),
    message: 'HIGH anomaly detected for BTCUSDT at 65000 using SMOKE_TEST'
  };
  console.log('[SMOKE] Emitting test alert...');
  alertBus.emitAlert(alert);
}, 800);

// Keep process alive briefly for clients; exit afterwards
setTimeout(() => {
  console.log('[SMOKE] Done.');
  // do not force exit; leave running if integrated elsewhere
}, 5000);

