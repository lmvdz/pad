import uWS from 'uWebSockets.js';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { expandSymbolsForFeed } from '@/realtime/exchangeInfoCache';
import { getMarketSnapshot, startMarketStateNatsBridge } from '@/realtime/marketState'

// Register GET /alerts endpoint
// Query params: symbol, severity, top_method, limit, since, until (ms epoch)
export function registerAlertsHttp(app: uWS.TemplatedApp, influx: InfluxDBClient) {
  // Start market state bridge (lazy init once)
  let marketBridgeStarted = false;
  function ensureMarketBridge() {
    if (!marketBridgeStarted) { startMarketStateNatsBridge().catch(() => { }); marketBridgeStarted = true; }
  }
  
  console.log('[HTTP] Registering /market endpoint');
  app.get('/market', (res, req) => {
    let aborted = false;
    res.onAborted(() => { aborted = true; });
    // ensure background NATS bridge is running
    if (!marketBridgeStarted) { try { startMarketStateNatsBridge().catch(() => { }); marketBridgeStarted = true; } catch { } }

    const params = new URLSearchParams(req.getQuery() || '');
    const limit = Math.max(1, Math.min(500, parseInt(params.get('limit') || '50', 10)));
    const snapshot = getMarketSnapshot({ limit });

    if (aborted) return;
    const body = JSON.stringify(snapshot);
    res.cork(() => {
      res.writeHeader('Content-Type', 'application/json');
      res.writeHeader('Access-Control-Allow-Origin', '*');
      res.end(body);
    });
  });

  console.log('[HTTP] Registering /alerts endpoint');
  app.get('/alerts', (res, req) => {
    // uWS requires either responding synchronously or attaching an abort handler
    let aborted = false;
    res.onAborted(() => { aborted = true; });

    const q = req.getQuery();
    const params = new URLSearchParams(q || '');
    const symbol = params.get('symbol') || undefined;
    const symbolsCSV = params.get('symbols') || undefined;
    const severity = params.get('severity') || undefined;
    const severitiesCSV = params.get('severities') || undefined;
    const topMethod = params.get('top_method') || undefined;
    const methodsCSV = params.get('methods') || undefined;
    const limit = Math.min(Math.max(parseInt(params.get('limit') || '50', 10), 1), 500);
    const sinceMs = parseInt(params.get('since') || '0', 10);
    const untilMs = parseInt(params.get('until') || `${Date.now()}`, 10);

    const measurement = process.env.ANOMALY_ALERT_MEASUREMENT || process.env.ANOMALIES_MEASUREMENT || 'anomalies';

    const filters: string[] = [];
    // Symbols (single or CSV) with normalization to Binance feed symbols
    {
      const tokensRaw = symbolsCSV ? symbolsCSV.split(',') : (symbol ? [symbol] : []);
      const tokens = tokensRaw.map(s => s.trim()).filter(Boolean);
      if (tokens.length) {
        const expanded = expandSymbolsForFeed(tokens);
        if (expanded.length) {
          const list = expanded.map(s => `'${s.replace(/'/g, "''")}'`);
          filters.push(`symbol IN (${list.join(',')})`);
        } else {
          // Caller provided symbols but none matched; force empty result set
          filters.push('1=0');
        }
      }
    }
    // Severities
    if (severitiesCSV) {
      const list = severitiesCSV.split(',').map(s => s.trim()).filter(Boolean).map(s => `'${s.replace(/'/g, "''")}'`);
      if (list.length) filters.push(`severity IN (${list.join(',')})`);
    } else if (severity) {
      filters.push(`severity = '${severity.replace(/'/g, "''")}'`);
    }
    // Methods
    if (methodsCSV) {
      const list = methodsCSV.split(',').map(s => s.trim()).filter(Boolean).map(s => `'${s.replace(/'/g, "''")}'`);
      if (list.length) filters.push(`top_method IN (${list.join(',')})`);
    } else if (topMethod) {
      filters.push(`top_method = '${topMethod.replace(/'/g, "''")}'`);
    }

    const where = [`time >= to_timestamp_millis(${sinceMs})`, `time <= to_timestamp_millis(${untilMs})`, ...filters].join(' AND ');

    const sql = `
      SELECT symbol, severity, current_price, baseline_value, top_method, top_score, top_threshold, result_count, id, message, time
      FROM ${measurement}
      WHERE ${where}
      ORDER BY time DESC
      LIMIT ${limit}
    `;

    (async () => {
      try {
        const iter: any = influx.query(sql);
        const rows: any[] = [];
        if (iter && typeof iter[Symbol.asyncIterator] === 'function') {
          for await (const row of iter) rows.push(row);
        } else {
          const awaited = await iter;
          if (awaited && typeof awaited[Symbol.asyncIterator] === 'function') {
            for await (const row of awaited) rows.push(row);
          } else if (Array.isArray(awaited)) {
            rows.push(...awaited);
          }
        }
        const mapped = rows.map(r => ({
          id: r.id,
          symbol: r.symbol,
          severity: r.severity,
          top_method: r.top_method,
          message: r.message,
          current_price: Number(r.current_price),
          baseline_value: Number(r.baseline_value),
          top_score: Number(r.top_score),
          top_threshold: Number(r.top_threshold),
          result_count: Number(r.result_count),
          time: r.time
        }));
        if (aborted) return;
        const json = JSON.stringify({ data: mapped });
        res.cork(() => {
          res.writeHeader('Content-Type', 'application/json');
          // Optional CORS for browser fetches from other origins
          res.writeHeader('Access-Control-Allow-Origin', '*');
          res.end(json);
        });
      } catch (e) {
        if (aborted) return;

        res.cork(() => {
          res.writeStatus('500 Internal Server Error');
          res.writeHeader('Content-Type', 'application/json');
          res.writeHeader('Access-Control-Allow-Origin', '*');
          res.end(JSON.stringify({ error: (e as any)?.message || 'Query failed' }));
        });
      }
    })();
  });
}

