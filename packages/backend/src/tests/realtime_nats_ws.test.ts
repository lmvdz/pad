/**
 * Minimal realtime smoke test for NATS -> WS mapping.
 * Requires a locally running nats-server (no Docker), e.g.:
 *   nats-server -p 4222
 */

import { connect, StringCodec } from 'nats';
import { WebSocket } from 'ws';

async function sleep(ms: number) { return new Promise(res => setTimeout(res, ms)); }

async function run() {
  const NATS_URL = process.env.NATS_URL || 'nats://127.0.0.1:4222';
  const SUBJECT = process.env.NATS_SUBJECT || 'alerts.v1';
  const WS_URL = process.env.WS_URL || 'ws://127.0.0.1:3001/alerts/PERCENTAGE_CHANGE';

  // 1) Connect to WS server first
  const ws = new WebSocket(WS_URL);
  let gotWelcome = false;
  let gotMsg = false;
  ws.on('message', (buf) => {
    const s = buf.toString();
    try {
      const data = JSON.parse(s);
      if (data?.type === 'welcome') gotWelcome = true;
      else if (data?.id && data?.symbol) gotMsg = true;
    } catch {
      // ignore
    }
  });
  await sleep(300);

  // 2) Publish a test message to NATS (method-suffixed subject)
  const nc = await connect({ servers: NATS_URL });
  const sc = StringCodec();
  const testAlert = {
    id: 'test-' + Date.now(),
    symbol: 'TESTUSDT',
    severity: 'LOW',
    detectionResults: [{ method: 'PERCENTAGE_CHANGE' }],
    rawData: { mark_price: 1, index_price: 1, timestamp: new Date().toISOString() },
    timestamp: new Date().toISOString(),
    message: 'test'
  };
  nc.publish(`${SUBJECT}.PERCENTAGE_CHANGE`, sc.encode(JSON.stringify(testAlert)));
  await nc.flush();

  // 3) Wait for delivery
  await sleep(1000);

  if (!gotWelcome) throw new Error('Did not receive WS welcome');
  if (!gotMsg) throw new Error('Did not receive forwarded alert on WS');

  console.log('PASS realtime_nats_ws.test.ts');
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });

