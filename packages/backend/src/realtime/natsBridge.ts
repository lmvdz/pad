import { connect, NatsConnection, StringCodec, Subscription } from 'nats';
import { alertBus } from '@/realtime/alertBus';
import { marketBus } from '@/realtime/marketBus';
import { AnomalyAlert } from '@/types';
import type { MarketWideAnomalyResult } from '@/services/marketWideDetector';
import type { SectorAnomalyResult } from '@/services/sectorAnalyzer';

const sc = StringCodec();

export type NatsBridgeOptions = {
  url?: string;            // NATS server URL, default: process.env.NATS_URL || 'nats://127.0.0.1:4222'
  subject?: string;        // base subject, default: process.env.NATS_SUBJECT || 'alerts.v1'
  name?: string;           // connection name
};

export class NatsBridge {
  private nc: NatsConnection | null = null;
  private sub: Subscription | null = null;
  private opts: Required<NatsBridgeOptions>;
  private mode: 'publisher' | 'subscriber';

  constructor(mode: 'publisher' | 'subscriber', opts: NatsBridgeOptions = {}) {
    this.mode = mode;
    this.opts = {
      url: opts.url || process.env.NATS_URL || 'nats://127.0.0.1:4222',
      subject: opts.subject || process.env.NATS_SUBJECT || 'alerts.v1',
      name: opts.name || `pad-${mode}-${Math.random().toString(36).slice(2, 8)}`
    };
  }

  async start(): Promise<void> {
    try {
      this.nc = await connect({ servers: this.opts.url, name: this.opts.name });
      console.log(`[NATS] Connected as ${this.opts.name} to ${this.opts.url}`);

      if (this.mode === 'publisher') {
        // Bridge: alertBus -> NATS (per-symbol alerts)
        alertBus.onAlert((alert: AnomalyAlert) => {
          try {
            const msg = JSON.stringify(alert);
            // Publish on base subject
            this.nc!.publish(this.opts.subject, sc.encode(msg));
            // Also publish on method-suffixed subject for filtering
            const order = ['PERCENTAGE_CHANGE', 'Z_SCORE', 'MOVING_AVERAGE_DEVIATION', 'SHORT_HORIZON_SPIKE'];
            let topMethod: string | undefined;
            if (Array.isArray(alert.detectionResults) && alert.detectionResults.length) {
              for (const m of order) {
                const found = alert.detectionResults.find(r => (r as any).method === m);
                if (found) { topMethod = m; break; }
              }
              if (!topMethod) topMethod = (alert.detectionResults[0] as any)?.method || 'UNKNOWN';
            } else {
              topMethod = 'UNKNOWN';
            }
            this.nc!.publish(`${this.opts.subject}.${topMethod}`, sc.encode(msg));
          } catch (e) {
            console.error('[NATS] publish error:', (e as any)?.message || e);
          }
        });

        // Bridge: marketBus -> NATS (market-wide & sector anomalies)
        marketBus.onMarket((anom: MarketWideAnomalyResult | SectorAnomalyResult) => {
          try {
            const base = `${this.opts.subject.replace(/\.v\d+$/, '')}.market.v1`;
            const msg = JSON.stringify(anom);
            this.nc!.publish(base, sc.encode(msg));
            // Publish by type for filtering
            const type = (anom as any)?.type || 'UNKNOWN';
            this.nc!.publish(`${base}.${type}`, sc.encode(msg));
          } catch (e) {
            console.error('[NATS] market publish error:', (e as any)?.message || e);
          }
        });
      } else {
        // Bridge: NATS -> alertBus
        this.sub = this.nc.subscribe(this.opts.subject);
        (async () => {
          for await (const m of this.sub!) {
            try {
              const payload = sc.decode(m.data);
              const alert = JSON.parse(payload) as AnomalyAlert;
              alertBus.emitAlert(alert);
            } catch (e) {
              console.error('[NATS] subscribe decode error:', (e as any)?.message || e);
            }
          }
        })().catch(() => {});
      }
    } catch (e) {
      console.warn('[NATS] Connection failed:', (e as any)?.message || e);
    }
  }

  async stop(): Promise<void> {
    try {
      if (this.sub) {
        try { this.sub.unsubscribe(); } catch {}
        this.sub = null;
      }
      if (this.nc) {
        await this.nc.drain().catch(() => this.nc!.close());
      }
    } catch {}
    this.nc = null;
  }
}

export async function startNatsPublisher(opts: NatsBridgeOptions = {}) {
  const nb = new NatsBridge('publisher', opts);
  await nb.start();
  return nb;
}

export async function startNatsSubscriber(opts: NatsBridgeOptions = {}) {
  const nb = new NatsBridge('subscriber', opts);
  await nb.start();
  return nb;
}

