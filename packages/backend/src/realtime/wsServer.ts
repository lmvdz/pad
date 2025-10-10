import uWS from 'uWebSockets.js';
import { alertBus } from '@/realtime/alertBus';
import { visualizationBus } from '@/realtime/visualizationBus';
import { aggregationBus, type AggregatedBar } from '@/realtime/aggregationBus';

const WS_VERBOSE = process.env.DEBUG_VERBOSE === '1' || process.env.WS_DEBUG === '1';
// Aggregated stats (10s window)
let __vizStats = { ticks: 0, sent: 0 };
setInterval(() => {
  const { ticks, sent } = __vizStats;
  if (ticks > 0 || sent > 0) {
    console.log(`[WS] Visualization stats (last 10s): ticks=${ticks}, sent=${sent}`);
  }
  __vizStats = { ticks: 0, sent: 0 };
}, 10_000).unref?.();
import { AnomalyAlert, ProcessedMarkPriceData } from '@/types';
import { expandSymbolsForFeed } from '@/realtime/exchangeInfoCache';
import { connect as natsConnect, StringCodec, NatsConnection, Subscription } from 'nats';

export type WSServerOptions = {
  host?: string; // default 0.0.0.0
  port?: number; // default 3000
  path?: string; // default '/ws'
  alertsPath?: string; // default '/alerts'
  extraMethodPaths?: string[]; // e.g., ['PERCENTAGE_CHANGE','Z_SCORE'] => mounts /ws/<METHOD>
  register?: (app: uWS.TemplatedApp) => void; // optional: register extra http routes
  busEnabled?: boolean; // default true; when false, do not subscribe to alertBus
  nats?: { url?: string; subject?: string; name?: string }; // optional: map WS paths to NATS subjects
};

function safeStringify(obj: any): string {
  try { return JSON.stringify(obj); } catch { return '{}'; }
}

  type ClientFilters = {
    symbols?: Set<string>
    methods?: Set<string>
    severities?: Set<string>
    channels?: Set<string>
    aggregationInterval?: string
  }

  function getTopMethodRawS(a: any): string | undefined {
    return a?.top_method || a?.detectionResults?.[0]?.method || undefined
  }

  function matchesFilters(alert: any, f?: ClientFilters | null, channel: string = 'alerts'): boolean {
    if (!f) return true
    // Check channel filter
    if (f.channels && f.channels.size && !f.channels.has(channel)) return false
    const sym = String(alert?.symbol || '').toUpperCase();
    if (f.symbols && f.symbols.size && sym && !f.symbols.has(sym)) return false
    const m = (getTopMethodRawS(alert) || '').toUpperCase();
    if (f.methods && f.methods.size && (!m || !f.methods.has(m))) return false
    const sev = String(alert?.severity || '').toUpperCase();
    if (f.severities && f.severities.size && sev && !f.severities.has(sev)) return false
    return true
  }



export function startAlertWSServer(opts: WSServerOptions = {}) {
  const host = opts.host || process.env.UWS_HOST || '0.0.0.0';
  const port = Number(opts.port || process.env.UWS_PORT || 3000);
  const path = opts.path || process.env.UWS_PATH || '/ws';
  const alertsPath = opts.alertsPath || process.env.ALERT_WS_PATH || '/alerts';

  // Optional TLS: provide cert and key file paths to enable wss
  const key_file_name = process.env.UWS_SSL_KEY_FILE;
  const cert_file_name = process.env.UWS_SSL_CERT_FILE;

  const app: uWS.TemplatedApp = (key_file_name && cert_file_name)
    ? uWS.SSLApp({ key_file_name, cert_file_name })
    : uWS.App();

  // Allow caller to register HTTP routes before listen
  if (opts.register) {
    try { opts.register(app); } catch (e) { console.error('[WS] register error:', (e as any)?.message || e); }
  }

  // Track sockets and per-connection filters by path
  const socketsByPath = new Map<string, Set<any>>();
  const filtersBySocket = new WeakMap<any, ClientFilters | null>();
  function ensure(pathKey: string) {
    let set = socketsByPath.get(pathKey);
    if (!set) { set = new Set<any>(); socketsByPath.set(pathKey, set); }
    return set;
  }

  // Optional method-specific subpaths: /<path>/<METHOD>
  const methodPaths = opts.extraMethodPaths || [];

  // Market-wide types (WS: /<path>/market and /<path>/market/<TYPE>)
  const marketTypes = ['SYNCHRONIZED_MOVEMENT','MARKET_STRESS','SECTOR_ANOMALY'] as const;
  const marketBasePath = `${path}/market`;

  // Base path - supports channel subscriptions for "alerts" and "market"
  app.ws(path, {
    compression: uWS.SHARED_COMPRESSOR,
    maxPayloadLength: 16 * 1024,
    idleTimeout: 60,
    open: (ws) => {
      ensure(path).add(ws);
      filtersBySocket.set(ws, null);
      ws.send(safeStringify({ type: 'welcome', ts: Date.now(), path }));
    },
    message: (ws, message, isBinary) => {
      if (isBinary) return;
      try {
        const txt = Buffer.from(message).toString('utf8');
        const msg = JSON.parse(txt);
        if (msg && (msg.type === 'subscribe' || msg.type === 'update_filters')) {
          console.log(`📊 [Backend] Received ${msg.type} message:`, msg);
          const f = msg.filters || {};
          const symTokens = Array.isArray(f.symbols) ? f.symbols.map((s: any) => String(s || '').trim()).filter(Boolean) : [];
          const expandedSyms = symTokens.length ? expandSymbolsForFeed(symTokens) : [];
          // Build new filters from payload
          const newCf: ClientFilters = {
            symbols: expandedSyms.length ? new Set(expandedSyms.map(s => String(s).toUpperCase())) : undefined,
            methods: Array.isArray(f.methods) && f.methods.length ? new Set(f.methods.map((m: any) => String(m || '').toUpperCase())) : undefined,
            severities: Array.isArray(f.severities) && f.severities.length ? new Set(f.severities.map((s: any) => String(s || '').toUpperCase())) : undefined,
            channels: Array.isArray(f.channels) && f.channels.length ? new Set(f.channels.map((c: any) => String(c || '').toLowerCase())) : new Set(['alerts']), // Default to alerts channel
            aggregationInterval: typeof f.aggregation_interval === 'string' ? f.aggregation_interval : undefined
          };
          // Merge channels on update_filters to avoid losing prior subscriptions (e.g., visualization)
          const prev = filtersBySocket.get(ws) || null;
          if (msg.type === 'update_filters' && prev?.channels) {
            const merged = new Set<string>(prev.channels);
            if (newCf.channels) for (const c of newCf.channels) merged.add(c);
            newCf.channels = merged;
            console.log('📊 [Backend] Merged channels with previous set:', Array.from(prev.channels), '+', Array.from(newCf.channels));
          }
          console.log(`📊 [Backend] Processed filters:`, newCf);
          filtersBySocket.set(ws, newCf);
          ws.send(safeStringify({ type: msg.type === 'subscribe' ? 'subscribed' : 'filters_updated', ts: Date.now(), filters: {
            symbols: newCf.symbols ? Array.from(newCf.symbols) : [],
            methods: newCf.methods ? Array.from(newCf.methods) : [],
            severities: newCf.severities ? Array.from(newCf.severities) : [],
            channels: newCf.channels ? Array.from(newCf.channels) : ['alerts']
          }}));
        }
      } catch {}
    },
    close: (ws) => {
      ensure(path).delete(ws);
    }
  });

  // If NATS is configured, subscribe to base subject and per-method `${subject}.<METHOD>`
  let nc: NatsConnection | null = null;
  const sc = StringCodec();
  const methodSubs: Subscription[] = [];
  let baseSub: Subscription | null = null;
  const marketSubs: Subscription[] = [];
  let marketBaseSub: Subscription | null = null;

  if (opts.nats) {
    const natsUrl = opts.nats.url || process.env.NATS_URL || 'nats://127.0.0.1:4222';
    const baseSubject = opts.nats.subject || process.env.NATS_SUBJECT || 'alerts.v1';
    const name = opts.nats.name || `pad-ws-${Math.random().toString(36).slice(2,6)}`;
    natsConnect({ servers: natsUrl, name }).then(conn => {
      nc = conn;

      // Base subject -> base WS path with "alerts" channel
      baseSub = nc.subscribe(baseSubject);
      (async () => {
        for await (const msg of baseSub!) {
          try {
            const payload = sc.decode(msg.data);
            const alert = JSON.parse(payload) as AnomalyAlert;

            // Send to base path (/ws) with alerts channel
            const baseSet = socketsByPath.get(path);
            if (baseSet) for (const ws of baseSet) { try { const f = filtersBySocket.get(ws) || null; if (matchesFilters(alert, f, 'alerts')) ws.send(payload); } catch {} }

            // Also send to alerts path (/ws/alerts) for backward compatibility
            const alertsSet = socketsByPath.get(`${path}${alertsPath}`);
            if (alertsSet) for (const ws of alertsSet) { try { const f = filtersBySocket.get(ws) || null; if (matchesFilters(alert, f, 'alerts')) ws.send(payload); } catch {} }
          } catch {}
        }
      })().catch(() => {});

      // Method-specific subjects -> method WS subpaths
      for (const m of methodPaths) {
        const subject = `${baseSubject}.${m}`;
        const sub = nc.subscribe(subject);
        methodSubs.push(sub);
        (async () => {
          for await (const msg of sub) {
            try {
              const payload = sc.decode(msg.data);
              const alert = JSON.parse(payload) as AnomalyAlert;
              const subPath = `${path}/${m}`;
              const set = socketsByPath.get(subPath);
              if (set) for (const ws of set) { try { const f = filtersBySocket.get(ws) || null; if (matchesFilters(alert, f)) ws.send(payload); } catch {} }
            } catch {}
          }
        })().catch(() => {});
      }

      // Market: base and typed subjects -> base WS path with "market" channel
      const marketBase = `${baseSubject.replace(/\.v\d+$/, '')}.market.v1`;
      marketBaseSub = nc.subscribe(marketBase);
      (async () => {
        for await (const msg of marketBaseSub!) {
          try {
            const payload = sc.decode(msg.data);

            // Send to base path (/ws) with market channel
            const baseSet = socketsByPath.get(path);
            if (baseSet) for (const ws of baseSet) { try { const f = filtersBySocket.get(ws) || null; if (matchesFilters({}, f, 'market')) ws.send(payload); } catch {} }

            // Also send to market path (/ws/market) for backward compatibility
            const marketSet = socketsByPath.get(marketBasePath);
            if (marketSet) for (const ws of marketSet) { try { ws.send(payload); } catch {} }
          } catch {}
        }
      })().catch(() => {});

      for (const t of marketTypes) {
        const subject = `${marketBase}.${t}`;
        const sub = nc.subscribe(subject);
        marketSubs.push(sub);
        const wsPath = `${marketBasePath}/${t}`;
        (async () => {
          for await (const msg of sub) {
            try {
              const payload = sc.decode(msg.data);
              const set = socketsByPath.get(wsPath);
              if (set) for (const ws of set) { try { ws.send(payload); } catch {} }
            } catch {}
          }
        })().catch(() => {});
      }
    }).catch(e => console.warn('[WS NATS] connect failed:', (e as any)?.message || e));
  }

  // Base alerts path (e.g., /ws/alerts)
  const baseAlertsPath = `${path}${alertsPath}`;
  app.ws(baseAlertsPath, {
    compression: uWS.SHARED_COMPRESSOR,
    maxPayloadLength: 16 * 1024,
    idleTimeout: 60,
    open: (ws) => {
      ensure(baseAlertsPath).add(ws);
      filtersBySocket.set(ws, null);
      ws.send(safeStringify({ type: 'welcome', ts: Date.now(), path: baseAlertsPath }));
    },
    message: (ws, message, isBinary) => {
      if (isBinary) return;
      try {
        const txt = Buffer.from(message).toString('utf8');
        const msg = JSON.parse(txt);
        if (msg && (msg.type === 'subscribe' || msg.type === 'update_filters')) {
          const f = msg.filters || {};
          const symTokens = Array.isArray(f.symbols) ? f.symbols.map((s: any) => String(s || '').trim()).filter(Boolean) : [];
          const expandedSyms = symTokens.length ? expandSymbolsForFeed(symTokens) : [];
          const cf: ClientFilters = {
            symbols: expandedSyms.length ? new Set(expandedSyms.map(s => String(s).toUpperCase())) : undefined,
            methods: Array.isArray(f.methods) && f.methods.length ? new Set(f.methods.map((m: any) => String(m || '').toUpperCase())) : undefined,
            severities: Array.isArray(f.severities) && f.severities.length ? new Set(f.severities.map((s: any) => String(s || '').toUpperCase())) : undefined,
          };
          filtersBySocket.set(ws, cf);
          ws.send(safeStringify({ type: msg.type === 'subscribe' ? 'subscribed' : 'filters_updated', ts: Date.now(), filters: {
            symbols: cf.symbols ? Array.from(cf.symbols) : [],
            methods: cf.methods ? Array.from(cf.methods) : [],
            severities: cf.severities ? Array.from(cf.severities) : [],
          }}));
        }
      } catch {}
    },
    close: (ws) => {
      ensure(baseAlertsPath).delete(ws);
    }
  });

  for (const m of methodPaths) {
    const sub = `${path}${alertsPath}/${m}`;
    app.ws(sub, {
      compression: uWS.SHARED_COMPRESSOR,
      maxPayloadLength: 16 * 1024,
      idleTimeout: 60,
      open: (ws) => {
        ensure(sub).add(ws);
        filtersBySocket.set(ws, null);
        ws.send(safeStringify({ type: 'welcome', ts: Date.now(), path: sub }));
      },
      message: (ws, message, isBinary) => {
        if (isBinary) return;
        try {
          const txt = Buffer.from(message).toString('utf8');
          const msg = JSON.parse(txt);
          if (msg && (msg.type === 'subscribe' || msg.type === 'update_filters')) {
            const f = msg.filters || {};
            const symTokens = Array.isArray(f.symbols) ? f.symbols.map((s: any) => String(s || '').trim()).filter(Boolean) : [];
            const expandedSyms = symTokens.length ? expandSymbolsForFeed(symTokens) : [];
            const cf: ClientFilters = {
              symbols: expandedSyms.length ? new Set(expandedSyms.map(s => String(s).toUpperCase())) : undefined,
              methods: Array.isArray(f.methods) && f.methods.length ? new Set(f.methods.map((m: any) => String(m || '').toUpperCase())) : undefined,
              severities: Array.isArray(f.severities) && f.severities.length ? new Set(f.severities.map((s: any) => String(s || '').toUpperCase())) : undefined,
            };
            filtersBySocket.set(ws, cf);
            ws.send(safeStringify({ type: msg.type === 'subscribe' ? 'subscribed' : 'filters_updated', ts: Date.now(), filters: {
              symbols: cf.symbols ? Array.from(cf.symbols) : [],
              methods: cf.methods ? Array.from(cf.methods) : [],
              severities: cf.severities ? Array.from(cf.severities) : [],
            }}));
          }
        } catch {}
      },
      close: (ws) => {
        ensure(sub).delete(ws);
      }
    });
  }

  // WS paths for market base and types
  console.log(`[WS] Registering market WebSocket at: ${marketBasePath}`);
  app.ws(marketBasePath, {
    compression: uWS.SHARED_COMPRESSOR,
    maxPayloadLength: 16 * 1024,
    idleTimeout: 60,
    open: (ws) => { ensure(marketBasePath).add(ws); ws.send(safeStringify({ type: 'welcome', ts: Date.now(), path: marketBasePath })); },
    message: () => {},
    close: (ws) => { ensure(marketBasePath).delete(ws); }
  })
  for (const t of marketTypes) {
    const subPath = `${marketBasePath}/${t}`
    console.log(`[WS] Registering market type WebSocket at: ${subPath}`);
    app.ws(subPath, {
      compression: uWS.SHARED_COMPRESSOR,
      maxPayloadLength: 16 * 1024,
      idleTimeout: 60,
      open: (ws) => { ensure(subPath).add(ws); ws.send(safeStringify({ type: 'welcome', ts: Date.now(), path: subPath })); },
      message: () => {},
      close: (ws) => { ensure(subPath).delete(ws); }
    })
  }

  // Broadcast alerts to all sockets directly (base path only), applying per-connection filters
  const unsubscribe = (opts.busEnabled ?? true) ? alertBus.onAlert((alert: AnomalyAlert) => {
    const msg = safeStringify(alert);
    const baseSet = socketsByPath.get(path);
    if (baseSet) for (const ws of baseSet) {
      try {
        const f = filtersBySocket.get(ws) || null;
        if (matchesFilters(alert, f)) ws.send(msg);
      } catch {}
    }
  }) : { stop: () => {} } as any;

  // Broadcast visualization tick data to all sockets with visualization channel subscription
  const unsubscribeVisualization = (opts.busEnabled ?? true) ? visualizationBus.onTick((tickData: ProcessedMarkPriceData) => {
    __vizStats.ticks++;
    const msg = safeStringify(tickData);
    const baseSet = socketsByPath.get(path);
    if (WS_VERBOSE) console.log(`📊 [Backend] Broadcasting tick data for ${tickData.symbol} to ${baseSet?.size || 0} connections`);
    if (baseSet) for (const ws of baseSet) {
      try {
        const f = filtersBySocket.get(ws) || null;
        // Must have visualization channel
        if (!f || !f.channels || !f.channels.has('visualization')) continue;
        // If client requested server-side aggregation, do NOT send raw ticks
        if ((f as any)?.aggregationInterval) continue;
        if (WS_VERBOSE) console.log(`📊 [Backend] Checking filters for connection:`, f);
        const matches = matchesFilters(tickData, f, 'visualization');
        if (WS_VERBOSE) console.log(`📊 [Backend] Filter match result: ${matches} for symbol ${tickData.symbol} on visualization channel`);
        if (matches) {
          ws.send(msg);
          __vizStats.sent++;
          if (WS_VERBOSE) console.log(`📊 [Backend] Sent tick data to client`);
        }
      } catch (e) {
        console.error('📊 [Backend] Error sending tick data:', e);
      }
    }
  }) : { stop: () => {} } as any;

  // Broadcast aggregated visualization bars to clients that requested server-side aggregation
  const unsubscribeAggVisualization = (opts.busEnabled ?? true) ? aggregationBus.onAggregate((bar: AggregatedBar) => {
    const baseSet = socketsByPath.get(path);
    if (!baseSet) return;
    for (const ws of baseSet) {
      try {
        const f = filtersBySocket.get(ws) || null;
        // Must have visualization channel
        if (!f || !f.channels || !f.channels.has('visualization')) continue;
        // If client requested a specific aggregation interval, enforce it
        const wantInterval = (f as any).aggregationInterval || undefined;
        if (wantInterval && wantInterval !== bar.interval) continue;
        // Reuse symbol filter logic
        if (!matchesFilters({ symbol: bar.symbol } as any, f, 'visualization')) continue;
        ws.send(safeStringify(bar));
        __vizStats.sent++;
      } catch {}
    }
  }) : { stop: () => {} } as any;

  // Status endpoint
  app.get('/status', (res) => {
    res.writeStatus('200 OK').end('Alert WS server running');
  });

  app.listen(host, port, (token) => {
    if (token) {
      const scheme = (key_file_name && cert_file_name) ? 'wss' : 'ws';
      console.log(`🔊 uWebSockets.js alert server listening on ${scheme}://${host}:${port}${path}`);
    } else {
      console.error('❌ Failed to listen to port', port);
    }
  });

  return {
    stop: () => {
      unsubscribe();
      unsubscribeVisualization();
      unsubscribeAggVisualization();
      // uWS has no direct stop on App; rely on process manager to terminate
    }
  };
}

