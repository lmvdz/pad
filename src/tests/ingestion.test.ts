/**
 * Ingestion module tests (no real WebSocket; direct processing path).
 */
import { processAndWriteMarkPrice } from '@/ingestion';
import { InfluxDBClient } from '@influxdata/influxdb3-client';

// Mock InfluxDB client with spies
class MockClient {
  writes: string[] = [];
  async write(lp: string) {
    this.writes.push(lp);
  }
}

async function runTest() {
  const client = new MockClient() as unknown as InfluxDBClient;
  const processed: any[] = [];

  const sample = {
    e: 'markPriceUpdate',
    E: Date.now(),
    s: 'BTCUSDT',
    p: '50000',
    i: '49950',
    P: '50050',
    r: '0.0001',
    T: Date.now() + 8 * 60 * 60 * 1000
  };

  await processAndWriteMarkPrice(client, sample, (p) => processed.push(p));

  console.log('Writes count:', (client as any).writes.length);
  console.log('Processed count:', processed.length);
}

describe('Ingestion', () => {
  test('should process and write mark price data', async () => {
    await runTest();
  });
});
