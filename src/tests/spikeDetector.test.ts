/**
 * Spike detector tests: thresholding and cooldown behavior through AnomalyDetector API (Jest).
 */
import { AnomalyDetector } from '@/services/anomalyDetector';
import { AnomalyDetectionConfig, ProcessedMarkPriceData, StatisticalBaseline } from '@/types';

function makeConfig(): AnomalyDetectionConfig {
  return {
    enabled: true,
    shortTermWindow: 2,
    longTermWindow: 60,
    zScoreThreshold: 10,
    criticalZScoreThreshold: 20,
    percentageChangeThreshold: 1,
    criticalPercentageChangeThreshold: 2,
    movingAverageDeviationThreshold: 1,
    criticalMovingAverageDeviationThreshold: 2,
    baselineCacheTtlMinutes: 0.25,
    movingAverageWindowSeconds: 10,
    shortSpikeWindowSeconds: 5,
    shortSpikeThresholdMedium: 0.01,
    shortSpikeThresholdHigh: 0.02,
    shortSpikeThresholdCritical: 0.05,
    spikeCooldownSeconds: 1,
    minDataPoints: 10,
    monitoredSymbols: []
  };
}

function makeBaseline(price: number): StatisticalBaseline {
  return {
    symbol: 'BTCUSDT',
    shortTermMean: price,
    shortTermStdDev: 1,
    longTermMean: price,
    longTermStdDev: 1,
    movingAverage: price,
    dataPoints: 100,
    lastUpdated: new Date()
  };
}

function tick(symbol: string, price: number, t: number): ProcessedMarkPriceData {
  return {
    symbol,
    event_type: 'markPriceUpdate',
    mark_price: price,
    index_price: price,
    estimated_settle_price: price,
    funding_rate: 0,
    next_funding_time: t,
    timestamp: new Date(t)
  };
}

describe('Short-horizon spike detection', () => {
  test('detects spike over threshold within window', async () => {
    const cfg = makeConfig();
    const det = new AnomalyDetector(cfg);
    const base = makeBaseline(100);

    const start = Date.now();
    const t0 = start;
    const t1 = start + 2000; // 2s later
    const t2 = start + 5000; // 5s later (end of window)

    await det.detectAnomalies(tick('BTCUSDT', 100, t0), base);
    await det.detectAnomalies(tick('BTCUSDT', 100.5, t1), base);
    const res = await det.detectAnomalies(tick('BTCUSDT', 101.2, t2), base);

    const spike = res.find(r => r.method === 'SHORT_HORIZON_SPIKE');
    expect(spike).toBeDefined();
    expect(spike?.isAnomaly).toBe(true);
  });

  test('applies cooldown to suppress immediate repeat anomalies', async () => {
    const cfg = makeConfig();
    const det = new AnomalyDetector(cfg);
    const base = makeBaseline(100);

    const start = Date.now();
    const t0 = start;
    const t2 = start + 5000;

    await det.detectAnomalies(tick('BTCUSDT', 100, t0), base);
    await det.detectAnomalies(tick('BTCUSDT', 101.2, t2), base); // trigger anomaly

    const res2 = await det.detectAnomalies(tick('BTCUSDT', 102.0, t2 + 100), base);
    const spike2 = res2.find(r => r.method === 'SHORT_HORIZON_SPIKE');
    expect(spike2).toBeDefined();
    expect(spike2?.isAnomaly).toBe(false);
  });
});

