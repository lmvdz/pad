# Price Anomaly Detection Bot

A real-time cryptocurrency price anomaly detection system that monitors Binance futures mark prices and detects unusual price movements using statistical analysis.

## Features

- **Real-time Data Ingestion**: WebSocket connection to Binance futures mark price stream
- **Multiple Detection Algorithms**:
  - Z-score analysis for statistical outliers
  - Percentage change detection for rapid price movements
  - Moving average deviation detection for trend anomalies
- **Configurable Thresholds**: Customizable sensitivity levels and time windows
- **Performance Monitoring**: Built-in metrics and performance tracking
- **Robust Error Handling**: Fault-tolerant design that doesn't impact data ingestion
- **Caching System**: Efficient baseline calculation with time-based caching
- **Comprehensive Logging**: Structured alerts with detailed anomaly information

## Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Binance       │    │   WebSocket      │    │   Data          │
│   WebSocket     │───▶│   Handler        │───▶│   Transformer   │
│   Stream        │    │                  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                                         │
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   InfluxDB      │◀───│   Data Storage   │◀───│   Validation    │
│   v3            │    │                  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         │
         ▼
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Baseline      │    │   Anomaly        │    │   Alert         │
│   Service       │───▶│   Detector       │───▶│   Service       │
│   (Cached)      │    │                  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

## Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd price-anomaly-bot
   ```

2. **Install dependencies**:
   ```bash
   pnpm install
   ```

3. **Set up InfluxDB v3**:
   ```bash
   # Run the provided installation script
   ./install_influxdb3.sh
   ```

4. **Set up NATS Server**:

   The application uses NATS Core for real-time message routing between components. You need to install and run a NATS server.

   **Installation Options:**

   **macOS (using Homebrew):**
   ```bash
   brew install nats-io/nats/nats-server
   ```

   **Linux (download binary):**
   ```bash
   # Download the latest release for your architecture
   # Visit https://github.com/nats-io/nats-server/releases for latest version
   wget https://github.com/nats-io/nats-server/releases/download/v2.10.7/nats-server-v2.10.7-linux-amd64.tar.gz
   tar -xzf nats-server-v2.10.7-linux-amd64.tar.gz
   sudo mv nats-server-v2.10.7-linux-amd64/nats-server /usr/local/bin/
   chmod +x /usr/local/bin/nats-server
   ```

   **Windows:**
   ```bash
   # Download from https://github.com/nats-io/nats-server/releases
   # Extract and add to PATH, or place in project directory
   ```

   **Using Go (any platform):**
   ```bash
   go install github.com/nats-io/nats-server/v2@latest
   # Ensure $GOPATH/bin is in your PATH
   ```

   **Docker (alternative):**
   ```bash
   docker run -p 4222:4222 -p 8222:8222 nats:latest
   ```

   **Start NATS Server:**
   ```bash
   # Start manually on default port 4222
   nats-server -p 4222

   # Or use the provided script (automatically finds binary)
   pnpm run start:nats
   ```

   **Verify NATS is running:**
   ```bash
   # Check if NATS is listening on port 4222
   curl http://localhost:8222/varz
   # Should return JSON with server information
   ```

5. **Configure environment variables**:
   ```bash
   cp .env.example .env
   # Edit .env with your InfluxDB credentials, NATS URL, and desired settings
   ```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `INFLUXDB_URL` | InfluxDB server URL | `http://localhost:8181` |
| `API_TOKEN` | InfluxDB authentication token | Required |
| `ANOMALY_DETECTION_ENABLED` | Enable/disable anomaly detection | `true` |
| `ANOMALY_SHORT_TERM_WINDOW_MINUTES` | Short-term baseline window | `60` |
| `ANOMALY_LONG_TERM_WINDOW_MINUTES` | Long-term baseline window | `1440` |
| `ANOMALY_Z_SCORE_THRESHOLD` | Z-score threshold for anomalies | `3.0` |
| `ANOMALY_CRITICAL_Z_SCORE_THRESHOLD` | Critical Z-score threshold | `5.0` |
| `ANOMALY_PERCENTAGE_CHANGE_THRESHOLD` | Percentage change threshold | `0.05` (5%) |
| `ANOMALY_CRITICAL_PERCENTAGE_CHANGE_THRESHOLD` | Critical percentage change | `0.15` (15%) |
| `ANOMALY_MOVING_AVERAGE_DEVIATION_THRESHOLD` | MA deviation threshold | `0.03` (3%) |
| `ANOMALY_CRITICAL_MOVING_AVERAGE_DEVIATION_THRESHOLD` | Critical MA deviation | `0.10` (10%) |
| `ANOMALY_BASELINE_CACHE_TTL_MINUTES` | Cache TTL for baselines | `5` |
| `ANOMALY_MIN_DATA_POINTS` | Minimum data points for baseline | `30` |
| `ANOMALY_MONITORED_SYMBOLS` | Comma-separated symbols to monitor | Empty (all symbols) |
| `NATS_URL` | NATS server connection URL | `nats://127.0.0.1:4222` |
| `NATS_SUBJECT` | Base subject for NATS messaging | `alerts.v1` |
| `NATS_PUBLISH_ENABLED` | Enable publishing to NATS | `1` |
| `NATS_SUBSCRIBE_ENABLED` | Enable subscribing from NATS | `1` |

### Detection Methods

1. **Z-Score Analysis**: Detects prices that deviate significantly from the statistical mean
2. **Percentage Change**: Identifies rapid price movements as a percentage of baseline
3. **Moving Average Deviation**: Catches deviations from recent price trends

### Severity Levels

- **LOW**: Minor anomalies within configured thresholds
- **MEDIUM**: Moderate anomalies requiring attention
- **HIGH**: Significant anomalies indicating potential issues
- **CRITICAL**: Extreme anomalies requiring immediate attention

## Usage

### Complete Development Workflow

For a full development setup, start the services in this order (each in a separate terminal):

```bash
# 1. Start InfluxDB (database for storing price data and anomalies)
pnpm run start:influx
# or manually: influxdb3 serve --without-auth --object-store memory --node-id=node0 --http-bind=0.0.0.0:8181

# 2. Start NATS server (message broker for real-time communication)
pnpm run start:nats
# or manually: nats-server -p 4222

# 3. Start the frontend in dev mode (web interface for viewing alerts)
cd packages/frontend
pnpm run dev

# 4. Start the ingestion process (collects live price data from Binance)
cd packages/backend
pnpm run ingestion

# 5. Start the analytics process (detects anomalies and publishes alerts)
cd packages/backend
pnpm run analytics

# 6. Start the WebSocket alerts server (serves real-time alerts to clients)
cd packages/backend
pnpm run ws:alerts
```

**Service Overview:**
- **InfluxDB** (port 8181): Stores historical price data and detected anomalies
- **NATS** (port 4222): Routes real-time messages between analytics and WebSocket server
- **Frontend** (port varies): Web interface for monitoring alerts and market data
- **Ingestion**: Connects to Binance WebSocket and stores price data
- **Analytics**: Analyzes price data for anomalies and publishes alerts
- **WebSocket Server** (port 3001): Provides real-time alerts to web clients via WebSocket

**Default Ports:**
- InfluxDB: `8181` (HTTP API)
- NATS: `4222` (client connections), `8222` (monitoring)
- WebSocket Server: `3001` (alerts), `3000` (analytics WS)
- Frontend: Check terminal output for dev server port

### Quick Start (All-in-One)

```bash
# Development mode with all services (uses concurrently)
pnpm run dev

# Production mode
node dist/index.js
```

### Quick Reference - Development Commands

```bash
# Infrastructure
pnpm run start:influx    # Start InfluxDB on port 8181
pnpm run start:nats      # Start NATS server on port 4222

# Data Pipeline
pnpm run ingestion       # Start Binance data ingestion
pnpm run analytics       # Start anomaly detection

# Real-time Services
pnpm run ws:alerts       # Start WebSocket server (port 3001)

# Frontend
cd packages/frontend && pnpm run dev  # Start frontend dev server

# Utilities
pnpm run create-influx-token  # Generate InfluxDB token
curl http://localhost:8222/varz  # Check NATS status
```

### Running Tests

```bash
# Run all tests
pnpm run test:all

# Run specific test suites
pnpm run test:anomaly      # Unit tests for anomaly detection
pnpm run test:integration  # Integration tests
pnpm run test:config       # Configuration validation tests
pnpm run test:performance  # Performance benchmarks
```

### Example Output

When an anomaly is detected, you'll see structured alerts like:

```
================================================================================
🚨 🔴 PRICE ANOMALY DETECTED 🔴
================================================================================
Alert ID: 123e4567-e89b-12d3-a456-426614174000
Symbol: BTCUSDT
Severity: HIGH
Timestamp: 2024-01-15T10:30:45.123Z
Current Price: 52500
Message: HIGH anomaly detected for BTCUSDT at 52500 using Z_SCORE, PERCENTAGE_CHANGE

Detection Results:

  1. Z_SCORE:
     Score: 4.2500
     Threshold: 3.0000
     Severity: HIGH
     Message: Price 52500 is 4.25 standard deviations above the mean (50000.00)

  2. PERCENTAGE_CHANGE:
     Score: 0.0500
     Threshold: 0.0500
     Severity: MEDIUM
     Message: Price increase of 5.00% detected (52500 vs baseline 50000.00)
================================================================================
```

## API Reference

### AnomalyService

Main service orchestrating anomaly detection:

```typescript
const anomalyService = new AnomalyService(influxClient, config);

// Process data for anomalies
const alert = await anomalyService.processForAnomalies(processedData);

// Get service statistics
const stats = anomalyService.getStats();

// Get performance summary
const summary = anomalyService.getPerformanceSummary();
```

### Configuration Management

```typescript
import { getAnomalyConfig, validateAnomalyConfig } from './config/anomalyConfig';

// Load and validate configuration
const config = getAnomalyConfig();

// Validate custom configuration
validateAnomalyConfig(customConfig);
```

## Performance

The system is designed for high-performance real-time processing:

- **Detection Time**: < 50ms average per symbol
- **Concurrent Processing**: Handles 20+ concurrent detections efficiently
- **Memory Usage**: Optimized caching with configurable TTL
- **Database Impact**: Minimal with intelligent caching strategy

## Monitoring

Built-in performance monitoring tracks:

- Detection timing and success rates
- Cache hit rates and performance
- Anomaly counts by severity and symbol
- System health and uptime

Access monitoring data:

```typescript
const stats = anomalyService.getStats();
const summary = anomalyService.getPerformanceSummary();
const health = await anomalyService.healthCheck();
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## License

ISC License - see LICENSE file for details.

## Real-time Alerts via WebSocket (uWebSockets.js)

The backend can broadcast every generated anomaly alert to WebSocket subscribers using uWebSockets.js.

- Default server: enabled when running analytics (toggle via `UWS_ENABLED`)
- Default bind: `ws://0.0.0.0:3000/ws`
- Health check: a GET to `/` on the same port returns a simple text message

Environment variables:

- `UWS_ENABLED`: "1" to start server from analytics (default "1")
- `UWS_HOST`: host to bind (default `0.0.0.0`)
- `UWS_PORT`: port (default `3000`)
- `UWS_PATH`: WebSocket path (default `/ws`)
- `UWS_SSL_KEY_FILE`: path to TLS key (enables wss if set with cert)
- `UWS_SSL_CERT_FILE`: path to TLS cert (enables wss if set with key)

Quick start / local smoke:

```bash
# 0) Ensure NATS server is running (required for real-time features)
nats-server -p 4222
# or use the provided script:
pnpm --filter packages/backend run start:nats

# 1) Install dependency (already in backend):
pnpm --filter packages/backend add uNetworking/uWebSockets.js#v20.52.0

# 2) Start analytics (also starts WS server if UWS_ENABLED=1)
pnpm --filter packages/backend run analytics -- --mode development
# or run a looped smoke server (emits test alerts every 1s on ws://127.0.0.1:3002/ws):
pnpm --filter packages/backend run ws:serve

# 3) Verify with a tiny client (reads .env)
pnpm --filter packages/backend exec tsx src/realtime/ws-smoke-client.ts
```

Mode overlays:
- Copy the examples:
  - cp packages/backend/.env.development.example packages/backend/.env.development
  - cp packages/backend/.env.production.example packages/backend/.env.production
- When running with -- --mode development, .env.development overlays .env
- Similarly, .env.production overlays .env for production runs

### Environment profiles and variables

Recommended profiles:
- Development: use `.env` + `.env.development` (run with `-- --mode development`)
- Production: use `.env` + `.env.production` (run with `-- --mode production`)

Key variables (set in `.env` and override per profile as needed):
- InfluxDB: `INFLUXDB_URL`, `API_TOKEN`, `DATABASE`
- Persistence: `ANOMALY_PERSIST_ALERTS=true`, `ANOMALY_ALERT_MEASUREMENT=anomalies`
- Analytics tuning: `ANALYTICS_POLL_INTERVAL_MS`, `ANALYTICS_LOOKBACK_SECONDS`, `ANALYTICS_FETCH_LIMIT`, `ANALYTICS_SYMBOLS`
- NATS Core: `NATS_URL`, `NATS_SUBJECT`, `NATS_PUBLISH_ENABLED`, `NATS_SUBSCRIBE_ENABLED`
- Dedicated WS/HTTP: `ALERT_WS_HOST`, `ALERT_WS_PORT`, `ALERT_WS_PATH`
- In-process WS (analytics): `UWS_ENABLED`, `UWS_HOST`, `UWS_PORT`, `UWS_PATH`

Minimal `.env` example (edit tokens/URLs):
- `INFLUXDB_URL=http://127.0.0.1:8181`
- `API_TOKEN=REPLACE_ME`
- `DATABASE=crypto_mark_prices`
- `ANOMALY_PERSIST_ALERTS=true`
- `NATS_URL=nats://127.0.0.1:4222`
- `NATS_SUBJECT=alerts.v1`
- `ALERT_WS_HOST=127.0.0.1`
- `ALERT_WS_PORT=3001`
- `ALERT_WS_PATH=/alerts`


### Environment variables reference

- INFLUXDB_URL: InfluxDB HTTP URL. Default: none (required for analytics and /alerts).
- API_TOKEN: InfluxDB API token. Default: none (required for analytics and /alerts).
- DATABASE: InfluxDB database/bucket. Default: none (required for analytics and /alerts).
- ANOMALY_PERSIST_ALERTS: Enable writing alerts to Influx. Default: false (enable by setting to "true").
- ANOMALY_ALERT_MEASUREMENT: Measurement name for alerts. Default: "anomalies".
- ANOMALIES_MEASUREMENT: Alternate measurement name used by /alerts if set. Default: unset.

Analytics tuning
- ANALYTICS_POLL_INTERVAL_MS: Poll loop interval. Default: 250.
- ANALYTICS_LOOKBACK_SECONDS: Query lookback window. Default: 10.
- ANALYTICS_FETCH_LIMIT: Max rows per poll. Default: 2000.
- ANALYTICS_SYMBOLS: Comma-separated symbols to filter (empty = all). Default: empty.
- ANALYTICS_PRINT_ALERTS: Print per-alert lines. Default: 1 (set to 0 to suppress).
- ANALYTICS_MIN_SEVERITY: Minimum severity to print/consider in console output. Default: MEDIUM.
- ANALYTICS_MAX_ALERTS_PER_POLL: Cap per-poll printed alerts. Default: 10.
- ANALYTICS_AGG_SUMMARY_EVERY_MS: Aggregate print throttle. Default: 10000.
- ANALYTICS_ROLLING_WINDOW_SEC: Aggregate window size. Default: 10.
- ANALYTICS_TOP_SYMBOLS_COUNT: Top symbols to show in aggregate. Default: 5.
- ANALYTICS_AGG_PRINT_WHEN_ZERO (AGG_PRINT_WHEN_ZERO): Print aggregate when zero. Default: 0 (false).
- ANALYTICS_AGG_PRINT_ENABLED (AGG_PRINT_ENABLED): Enable aggregate prints. Default: 0 (false).

In-process WebSocket (analytics)
- UWS_ENABLED: Start WS inside analytics. Default: 1.
- UWS_HOST: Bind host. Default: 0.0.0.0.
- UWS_PORT: Port. Default: 3000.
- UWS_PATH: Path. Default: /ws.
- UWS_SSL_KEY_FILE / UWS_SSL_CERT_FILE: Enable TLS when both set. Default: unset.

Dedicated WS/HTTP server (NATS-routed)
- ALERT_WS_HOST: Bind host. Default: 0.0.0.0.
- ALERT_WS_PORT: Port. Default: 3001.
- ALERT_WS_PATH: Base path for WS and HTTP. Default: /alerts.
- WS_TEST_EMIT: If "1", periodically emits test alerts. Default: 0.

NATS Core bridge
- NATS_URL: NATS server URL. Default: nats://127.0.0.1:4222.
- NATS_SUBJECT: Base subject. Default: alerts.v1.
- NATS_PUBLISH_ENABLED: Publish from analytics. Default: 1.
- NATS_SUBSCRIBE_ENABLED: Subscribe in dedicated server. Default: 1.

Smoke client
- WS_SMOKE_URL: WS URL to connect in the smoke client. Default: ws://127.0.0.1:3001/ws or /alerts depending on usage.
- WS_SMOKE_TIMEOUT_MS: Client timeout. Default: 7000.



Frontend note:
- The included Tealstreet demo uses `wss://` by default; for local non‑TLS dev, either
  - enable TLS with `UWS_SSL_KEY_FILE`/`UWS_SSL_CERT_FILE`, or
  - temporarily change the demo to use `ws://` while developing

### Dedicated NATS‑routed WS + HTTP server

The standalone server subscribes to NATS Core (no Docker required) and exposes WS endpoints and an HTTP history API.

- Base WS endpoint (all alerts):
  - `ws://<host>:<port>/ws/alerts` (subscribes to `alerts.v1`)
- Method-specific WS endpoints (deterministic top_method):
  - `ws://<host>:<port>/ws/alerts/PERCENTAGE_CHANGE` (subscribes to `alerts.v1.PERCENTAGE_CHANGE`)
  - `ws://<host>:<port>/ws/alerts/Z_SCORE` (subscribes to `alerts.v1.Z_SCORE`)
  - `ws://<host>:<port>/ws/alerts/MOVING_AVERAGE_DEVIATION` (subscribes to `alerts.v1.MOVING_AVERAGE_DEVIATION`)
  - `ws://<host>:<port>/ws/alerts/SHORT_HORIZON_SPIKE` (subscribes to `alerts.v1.SHORT_HORIZON_SPIKE`)
- HTTP history endpoint (backed by Influx):
  - `GET http://<host>:<port>/alerts?symbol=...&severity=...&top_method=...&limit=...&since=...&until=...`

Run it:

```bash
# 0) Copy and edit env (use .env, or .env.development / .env.production overlays)
cp packages/backend/.env.example packages/backend/.env
# Edit packages/backend/.env to set:
# NATS_URL=nats://127.0.0.1:4222
# NATS_SUBJECT=alerts.v1
# ALERT_WS_HOST=0.0.0.0
# ALERT_WS_PORT=3001
# ALERT_WS_PATH=/alerts
# INFLUXDB_URL=...
# API_TOKEN=...
# DATABASE=...

# 1) Start NATS server (see installation section above for setup instructions)
nats-server -p 4222
# or use the provided script:
pnpm --filter packages/backend run start:nats

# 2) Start dedicated WS/HTTP server (reads .env automatically)
pnpm --filter packages/backend run ws:alerts

# 3) Fetch recent alerts (HTTP)
curl "http://127.0.0.1:3001/alerts?top_method=PERCENTAGE_CHANGE&limit=20"
# Connect websocket (all alerts)
wscat -c ws://127.0.0.1:3001/ws/alerts
# Connect websocket (method-specific)
wscat -c ws://127.0.0.1:3001/ws/alerts/PERCENTAGE_CHANGE
```

NATS publishing (analytics):
- Analytics publishes to `alerts.v1` and `alerts.v1.<TOP_METHOD>`
- `TOP_METHOD` selection priority: PERCENTAGE_CHANGE > Z_SCORE > MOVING_AVERAGE_DEVIATION > SHORT_HORIZON_SPIKE (fallback: highest severity)

## Support

For issues and questions:
1. Check the troubleshooting section
2. Review existing issues
3. Create a new issue with detailed information

## Troubleshooting

### Common Issues

1. **InfluxDB Connection Errors**: Verify URL and token in `.env`
2. **NATS Connection Errors**: Ensure NATS server is running on the configured port (default 4222)
   - Check if NATS is running: `curl http://localhost:8222/varz`
   - Verify `NATS_URL` in `.env` matches your NATS server configuration
   - For Docker: ensure port 4222 is properly exposed
3. **No Anomalies Detected**: Check thresholds and ensure sufficient historical data
4. **High Memory Usage**: Adjust cache TTL or monitored symbols
5. **Slow Performance**: Review database query performance and cache hit rates
6. **WebSocket Connection Issues**: Verify NATS server is running and WebSocket server can connect to it
7. **Services Not Communicating**: Ensure services are started in the correct order (see Development Workflow)
8. **No Data in Frontend**: Check that ingestion is running and InfluxDB is accessible
9. **No Anomaly Alerts**: Verify analytics process is running and has sufficient historical data

### Dedicated Alert WS Server

Run a standalone uWebSockets.js alert server (no analytics process):

```bash
# Start dedicated server on 0.0.0.0:3001/ws (reads .env)
pnpm --filter packages/backend run ws:alerts

# Optional: emit test alerts to validate connectivity (set in .env)
# WS_TEST_EMIT=1
```

### Debug Mode

Enable detailed logging by setting log levels in your environment or modifying the console output in the source code.
