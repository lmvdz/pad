/**
 * WebSocket ingestion module: listens to Binance, transforms data, and writes to InfluxDB.
 * Exposes startIngestion() so analytics can run in a separate module/thread.
 */

import WebSocket from 'ws';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { processMarkPriceData, transformBinanceData, validateBinanceData } from '@/dataTransformer';
import { AppError, ErrorType, BinanceMarkPriceData, ProcessedMarkPriceData } from '@/types';

export type OnProcessedCallback = (data: ProcessedMarkPriceData) => void;

// Batch write configuration (env-configurable)
const BATCH_SIZE = parseInt(process.env.INGEST_BATCH_SIZE || '200', 10);
const FLUSH_INTERVAL_MS = parseInt(process.env.INGEST_FLUSH_MS || '200', 10);
const MAX_RETRIES = parseInt(process.env.INGEST_MAX_RETRIES || '3', 10);
const BASE_DELAY_MS = parseInt(process.env.INGEST_BASE_DELAY_MS || '1000', 10);

// Periodic logging
const LOG_INTERVAL_MS = parseInt(process.env.INGEST_LOG_INTERVAL_MS || '10000', 10);

type IngestMetrics = {
  received: number;   // enqueued points
  written: number;    // successfully written points
  flushes: number;    // successful flush count
};

const metrics: IngestMetrics = { received: 0, written: 0, flushes: 0 };
let statsTimer: NodeJS.Timeout | undefined;
let activeClient: InfluxDBClient | undefined;
let lastLogSnapshot = { received: 0, written: 0, time: Date.now() };

function startMetricsLogger() {
  if (statsTimer) return;
  statsTimer = setInterval(() => {
    const now = Date.now();
    const dt = Math.max(1, (now - lastLogSnapshot.time) / 1000);
    const recvDelta = metrics.received - lastLogSnapshot.received;
    const writtenDelta = metrics.written - lastLogSnapshot.written;
    const queueLen = activeClient ? getBatchContext(activeClient).lines.length : 0;

    console.log(
      `[Ingestion] Stats: received=${metrics.received} (${(recvDelta / dt).toFixed(1)}/s)` +
      `, written=${metrics.written} (${(writtenDelta / dt).toFixed(1)}/s)` +
      `, queued=${queueLen}, flushes=${metrics.flushes}`
    );

    lastLogSnapshot = { received: metrics.received, written: metrics.written, time: now };
  }, LOG_INTERVAL_MS);
}

// Internal batch context per Influx client
interface BatchContext {
  lines: string[];
  callbacks: Array<() => void>;
  timer?: NodeJS.Timeout;
  flushing: boolean;
}

const batchMap = new WeakMap<InfluxDBClient, BatchContext>();

function getBatchContext(client: InfluxDBClient): BatchContext {
  let ctx = batchMap.get(client);
  if (!ctx) {
    ctx = { lines: [], callbacks: [], flushing: false };
    batchMap.set(client, ctx);
  }
  return ctx;
}

async function flushClient(client: InfluxDBClient): Promise<void> {
  const ctx = getBatchContext(client);
  if (ctx.flushing) return; // avoid concurrent flush
  if (ctx.lines.length === 0) return;

  ctx.flushing = true;

  // Take a snapshot of current batch
  const lines = ctx.lines;
  const cbs = ctx.callbacks;
  ctx.lines = [];
  ctx.callbacks = [];

  const payload = lines.join('\n');

  let attempt = 1;
  while (true) {
    try {
      await client.write(payload);
      metrics.written += lines.length;
      metrics.flushes++;
      // On success, fire callbacks
      for (const cb of cbs) {
        try { cb(); } catch (e) {
          console.error('⚠️  [Ingestion] onProcessed callback error:', (e as any)?.message || e);
        }
      }
      break;
    } catch (err: any) {
      if (attempt >= MAX_RETRIES) {
        console.error(`❌ [Ingestion] Batch write failed after ${attempt} attempts:`, err?.message || err);
        // Put back the batch at the front for next attempt (best effort)
        ctx.lines = lines.concat(ctx.lines);
        ctx.callbacks = cbs.concat(ctx.callbacks);
        break;
      }
      const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1);
      console.warn(`⚠️  [Ingestion] Batch write attempt ${attempt} failed: ${err?.message || err}. Retrying in ${delay}ms...`);
      await sleep(delay);
      attempt++;
      continue;
    } finally {
      ctx.flushing = false;
    }
  }
}


/** Centralized error logging */
function logError(error: any, context: string): void {
  const timestamp = new Date().toISOString();

  if (error instanceof AppError) {
    console.error(`[${timestamp}] ${error.type} in ${context}:`);
    console.error(`  Message: ${error.message}`);
    if (error.originalError) {
      console.error(`  Original Error: ${error.originalError.message}`);
      if (error.originalError.stack) {
        console.error(`  Stack: ${error.originalError.stack}`);
      }
    }
  } else {
    console.error(`[${timestamp}] UNEXPECTED_ERROR in ${context}:`);
    console.error(`  Message: ${error?.message || 'Unknown error'}`);
    console.error(`  Stack: ${error?.stack || 'No stack trace available'}`);
  }
  console.error(`  Context: ${context}`);
  console.error(`  Timestamp: ${timestamp}`);
  console.error('---');
}

/**
 * Enqueue a point into the client's batch and flush by policy
 */
async function enqueueAndMaybeFlush(
  client: InfluxDBClient,
  rawData: any,
  onProcessed?: OnProcessedCallback
): Promise<void> {
  const ctx = getBatchContext(client);

  try {
    const line = processMarkPriceData(rawData);
    ctx.lines.push(line);
    metrics.received += 1;

    // Set up callback to run AFTER a successful batch write
    if (onProcessed) {
      ctx.callbacks.push(() => {
        try {
          validateBinanceData(rawData);
          const processed = transformBinanceData(rawData as BinanceMarkPriceData);
          setImmediate(() => onProcessed(processed));
        } catch (e) {
          console.error('⚠️  [Ingestion] onProcessed conversion error:', (e as any)?.message || e);
        }
      });
    }

    // Decide to flush
    if (ctx.lines.length >= BATCH_SIZE) {
      clearTimeout(ctx.timer as any);
      ctx.timer = undefined;
      await flushClient(client);
    } else if (!ctx.timer) {
      ctx.timer = setTimeout(() => { flushClient(client).catch(() => {}); }, FLUSH_INTERVAL_MS);
    }
  } catch (error) {
    // If preparing the line fails, log and continue
    logError(error, 'enqueueAndMaybeFlush');
    try {
      const dbg = {
        symbol: (rawData && rawData.s) || undefined,
        keys: rawData ? Object.keys(rawData).slice(0, 12) : [],
        types: rawData ? {
          e: typeof rawData.e,
          E: typeof rawData.E,
          s: typeof rawData.s,
          p: typeof rawData.p,
          i: typeof rawData.i,
          P: typeof rawData.P,
          r: typeof rawData.r,
          T: typeof rawData.T,
        } : {},
        values: rawData ? {
          e: rawData.e,
          E: rawData.E,
          s: rawData.s,
          p: rawData.p,
          i: rawData.i,
          P: rawData.P,
          r: rawData.r,
          T: rawData.T,
        } : {}
      };
      console.error('[Ingestion] Validation failure payload summary:', dbg);
    } catch (e) {
      console.error('[Ingestion] Failed to print debug payload:', (e as any)?.message || e);
    }
  }
  if (!statsTimer) startMetricsLogger();
}

/**
 * Start WebSocket ingestion.
 * - Connects to Binance mark price stream
 * - Writes transformed data to InfluxDB
 * - Calls onProcessed for analytics after successful write
 */
export function startIngestion(
  influxClient: InfluxDBClient,
  onProcessed?: OnProcessedCallback
): WebSocket {
  const ws = new WebSocket('wss://fstream.binance.com/ws/!markPrice@arr@1s');

  ws.on('open', function open() {
    console.log('✅ [Ingestion] Connected to Binance WebSocket stream');
    console.log('📡 [Ingestion] Listening for mark price updates...');
  });

  ws.on('error', function error(err) {
    const appError = new AppError(
      ErrorType.WEBSOCKET_ERROR,
      'WebSocket connection error',
      err as any
    );
    logError(appError, 'WebSocket connection');
  });

  ws.on('close', function close(code, reason) {
    console.log(`❌ [Ingestion] WebSocket connection closed. Code: ${code}, Reason: ${reason}`);
    setTimeout(() => {
      console.log('[Ingestion] 🔄 Attempting to reconnect (process manager should restart this)...');
      process.exit(1);
    }, 5000);
  });

  ws.on('message', async function message(data) {
    try {
      const rawData = JSON.parse(data.toString());
      if (Array.isArray(rawData)) {
        for (const markPriceUpdate of rawData) {
          await enqueueAndMaybeFlush(influxClient, markPriceUpdate, onProcessed);
        }
      } else {
        await enqueueAndMaybeFlush(influxClient, rawData, onProcessed);
      }
    } catch (error) {
      logError(error, 'WebSocket message processing');
    }
  });

  return ws;
}

/**
 * Process one mark price update, write to Influx, and notify analytics
 */
export async function processAndWriteMarkPrice(
  client: InfluxDBClient,
  rawData: any,
  onProcessed?: OnProcessedCallback
): Promise<void> {
  const maxRetries = 3;
  const baseDelay = 1000;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const point = processMarkPriceData(rawData);
      await client.write(point);
      console.log(`✅ [Ingestion] Wrote mark price for ${rawData.s} at ${new Date(rawData.E).toISOString()}`);

      if (onProcessed) {
        try {
          validateBinanceData(rawData);
          const processed = transformBinanceData(rawData as BinanceMarkPriceData);
          // Fire and forget analytics callback
          setImmediate(() => onProcessed(processed));
        } catch (e) {
          console.error(`⚠️  [Ingestion] Failed to prepare processed data for analytics:`, (e as any)?.message);
        }
      }

      return;
    } catch (error) {
      const isLastAttempt = attempt === maxRetries;

      if (error instanceof AppError) {
        if (
          error.type === ErrorType.DATA_VALIDATION_ERROR ||
          error.type === ErrorType.DATA_TRANSFORMATION_ERROR
        ) {
          console.error(`❌ [Ingestion] Data error (no retry): ${error.message}`);
          throw error;
        }
        if (!isLastAttempt) {
          const delay = baseDelay * Math.pow(2, attempt - 1);
          console.warn(`⚠️  [Ingestion] Attempt ${attempt}/${maxRetries} failed: ${error.message}. Retrying in ${delay}ms...`);
          await sleep(delay);
          continue;
        } else {
          console.error(`❌ [Ingestion] All ${maxRetries} attempts failed for ${rawData.s || 'unknown symbol'}`);
          throw error;
        }
      } else {
        const wrappedError = new AppError(
          ErrorType.INFLUXDB_WRITE_ERROR,
          'Failed to write data to InfluxDB',
          error as Error
        );
        if (!isLastAttempt) {
          const delay = baseDelay * Math.pow(2, attempt - 1);
          console.warn(`⚠️  [Ingestion] Attempt ${attempt}/${maxRetries} failed: ${wrappedError.message}. Retrying in ${delay}ms...`);
          await sleep(delay);
          continue;
        } else {
          console.error(`❌ [Ingestion] All ${maxRetries} attempts failed for ${rawData.s || 'unknown symbol'}`);
          throw wrappedError;
        }
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

