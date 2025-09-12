# Environment Configuration Guide

This document explains all environment variables the app reads from `.env` and how to tune them.

## 1) InfluxDB (required)

- `INFLUXDB_URL` — InfluxDB HTTP endpoint (e.g., `http://localhost:8181`)
- `API_TOKEN` — InfluxDB token (secret)
- `DATABASE` — Database/bucket (e.g., `crypto_mark_prices`)

## 2) Anomaly detection (ANOMALY_*)

- `ANOMALY_DETECTION_ENABLED` — Toggle detection on/off ("true"/"false"). Default: true

Windows and moving average:
- `ANOMALY_SHORT_TERM_WINDOW_MINUTES` — Default: 60
- `ANOMALY_LONG_TERM_WINDOW_MINUTES` — Default: 1440
- `ANOMALY_MOVING_AVERAGE_WINDOW_SECONDS` — Default: 30

Thresholds:
- `ANOMALY_Z_SCORE_THRESHOLD` / `ANOMALY_CRITICAL_Z_SCORE_THRESHOLD` — Default: 3.0 / 5.0
- `ANOMALY_PERCENTAGE_CHANGE_THRESHOLD` / `ANOMALY_CRITICAL_PERCENTAGE_CHANGE_THRESHOLD` — Default: 0.05 / 0.15 (decimals)
- `ANOMALY_MOVING_AVERAGE_DEVIATION_THRESHOLD` / `ANOMALY_CRITICAL_MOVING_AVERAGE_DEVIATION_THRESHOLD` — Default: 0.03 / 0.10 (decimals)

Baselines and data requirements:
- `ANOMALY_BASELINE_CACHE_TTL_MINUTES` — Default: 5
- `ANOMALY_MIN_DATA_POINTS` — Default: 30
- `ANOMALY_MONITORED_SYMBOLS` — Comma-separated list; empty = all

Persistence and dedup:
- `ANOMALY_PERSIST_ALERTS` — Store anomalies in Influx ("true"/"false"). Default: false
- `ANOMALY_ALERT_MEASUREMENT` — Measurement name. Default: `anomalies`
- `ANOMALY_ALERT_DEDUP_WINDOW_SECONDS` — Cross-method per-symbol dedup window. Default: 60

Short-horizon spike detection:
- `ANOMALY_SHORT_SPIKE_WINDOW_SECONDS` — Default: 10
- `ANOMALY_SHORT_SPIKE_MEDIUM` / `ANOMALY_SHORT_SPIKE_HIGH` / `ANOMALY_SHORT_SPIKE_CRITICAL` — 0.005 / 0.01 / 0.02
- `ANOMALY_SPIKE_COOLDOWN_SECONDS` — Default: 30

## 3) Analytics (read-only polling)

Polling:
- `ANALYTICS_POLL_INTERVAL_MS` — Interval between polls (ms). Default: 250
- `ANALYTICS_LOOKBACK_SECONDS` — Query lookback (s). Default: 10
- `ANALYTICS_FETCH_LIMIT` — Max rows per poll. Default: 2000
- `ANALYTICS_SYMBOLS` — Comma-separated symbol filter; empty = all

Console output controls:
- `ANALYTICS_PRINT_ALERTS` — '1' to print alert lines, '0' to suppress. Default: '1'
- `ANALYTICS_MIN_SEVERITY` — LOW|MEDIUM|HIGH|CRITICAL. Default: MEDIUM
- `ANALYTICS_MAX_ALERTS_PER_POLL` — Cap alert lines per poll. Default: 10
- `ANALYTICS_SUMMARY_ONLY` — '1' to suppress banner logs in alertService. Default: '0'

Rolling aggregate (compact summary line):
- `ANALYTICS_AGG_SUMMARY_EVERY_MS` — Print every N ms. Default: 10000 (10s)
- `ANALYTICS_ROLLING_WINDOW_SEC` — Rolling window size. Default: 10
- `ANALYTICS_TOP_SYMBOLS_COUNT` — Top-N symbols in aggregate. Default: 5
- `ANALYTICS_AGG_PRINT_WHEN_ZERO` — '1' to print even if zero total. Default: '0'

Notes:
- Aggregate prints at end-of-poll when the interval elapses; expect minor jitter (~poll interval).
- Δ% is printed per symbol when a meaningful baseline is available (preferring percentage-change, then z-score, then moving average results).

## 4) NATS Core messaging

NATS is used for real-time message routing between analytics and WebSocket servers.

- `NATS_URL` — NATS server connection URL. Default: `nats://127.0.0.1:4222`
- `NATS_SUBJECT` — Base subject for alert messages. Default: `alerts.v1`
- `NATS_PUBLISH_ENABLED` — Enable publishing alerts to NATS from analytics. Default: `1`
- `NATS_SUBSCRIBE_ENABLED` — Enable subscribing to NATS in dedicated servers. Default: `1`

**NATS Server Setup:**
Before using NATS features, ensure a NATS server is running:
```bash
# Install NATS server (see main README for detailed instructions)
# macOS: brew install nats-io/nats/nats-server
# Linux: download from https://github.com/nats-io/nats-server/releases

# Start NATS server
nats-server -p 4222

# Or use the provided script
pnpm run start:nats
```

## 5) Ingestion (if you run the ingestion process)

- `INGEST_BATCH_SIZE` — Default: 200
- `INGEST_FLUSH_MS` — Default: 200
- `INGEST_MAX_RETRIES` — Default: 3
- `INGEST_BASE_DELAY_MS` — Backoff base ms. Default: 1000
- `INGEST_LOG_INTERVAL_MS` — Periodic ingestion stats log ms. Default: 10000

## 6) Example .env (quiet but informative)

```
INFLUXDB_URL=http://localhost:8181
API_TOKEN=your_token
DATABASE=crypto_mark_prices

ANOMALY_DETECTION_ENABLED=true
ANOMALY_Z_SCORE_THRESHOLD=4
ANOMALY_CRITICAL_Z_SCORE_THRESHOLD=6
ANOMALY_PERCENTAGE_CHANGE_THRESHOLD=0.06
ANOMALY_CRITICAL_PERCENTAGE_CHANGE_THRESHOLD=0.12
ANOMALY_MOVING_AVERAGE_DEVIATION_THRESHOLD=0.05
ANOMALY_CRITICAL_MOVING_AVERAGE_DEVIATION_THRESHOLD=0.12
ANOMALY_SHORT_SPIKE_WINDOW_SECONDS=10
ANOMALY_SHORT_SPIKE_MEDIUM=0.008
ANOMALY_SHORT_SPIKE_HIGH=0.015
ANOMALY_SHORT_SPIKE_CRITICAL=0.03
ANOMALY_SPIKE_COOLDOWN_SECONDS=120
ANOMALY_ALERT_DEDUP_WINDOW_SECONDS=120

ANALYTICS_POLL_INTERVAL_MS=1000
ANALYTICS_LOOKBACK_SECONDS=10
ANALYTICS_FETCH_LIMIT=2000
ANALYTICS_SYMBOLS=
ANALYTICS_PRINT_ALERTS=1
ANALYTICS_MIN_SEVERITY=HIGH
ANALYTICS_MAX_ALERTS_PER_POLL=3
ANALYTICS_SUMMARY_ONLY=1

ANALYTICS_AGG_SUMMARY_EVERY_MS=10000
ANALYTICS_ROLLING_WINDOW_SEC=10
ANALYTICS_TOP_SYMBOLS_COUNT=5
ANALYTICS_AGG_PRINT_WHEN_ZERO=0

NATS_URL=nats://127.0.0.1:4222
NATS_SUBJECT=alerts.v1
NATS_PUBLISH_ENABLED=1
NATS_SUBSCRIBE_ENABLED=1

INGEST_BATCH_SIZE=200
INGEST_FLUSH_MS=200
INGEST_MAX_RETRIES=3
INGEST_BASE_DELAY_MS=1000
INGEST_LOG_INTERVAL_MS=10000
```

