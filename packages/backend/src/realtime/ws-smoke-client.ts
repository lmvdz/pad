import WebSocket from 'ws';

const url = process.env.WS_SMOKE_URL || 'ws://127.0.0.1:3001/ws';
const timeoutMs = Number(process.env.WS_SMOKE_TIMEOUT_MS || '7000');

let sawWelcome = false;
let done = false;

function fail(msg: string, code = 1) {
  if (done) return;
  done = true;
  console.error('[CLIENT] FAIL:', msg);
  process.exit(code);
}

function pass(msg: string) {
  if (done) return;
  done = true;
  console.log('[CLIENT] PASS:', msg);
  process.exit(0);
}

const ws = new WebSocket(url);

const to = setTimeout(() => fail('Timeout waiting for smoke alert', 2), timeoutMs);

ws.on('open', () => {
  console.log('[CLIENT] OPEN to', url);
});

ws.on('message', (raw) => {
  try {
    const data = JSON.parse(raw.toString());
    if (data && data.type === 'welcome') {
      sawWelcome = true;
      console.log('[CLIENT] Got welcome');
      return;
    }
    // Treat as alert
    if (data && typeof data.id === 'string' && data.id.startsWith('smoke-test-')) {
      if (!sawWelcome) {
        console.warn('[CLIENT] Alert received before welcome');
      }
      // Basic assertions
      if (!data.symbol || !data.severity || !data.message) {
        return fail('Alert missing expected fields');
      }
      clearTimeout(to);
      return pass(`Received smoke alert: ${data.id} ${data.symbol} ${data.severity}`);
    }
  } catch (e) {
    // ignore non-JSON
  }
});

ws.on('error', (err) => fail(`WebSocket error: ${(err as any)?.message || err}`));
ws.on('close', () => {
  if (!done) fail('Connection closed before receiving smoke alert');
});

