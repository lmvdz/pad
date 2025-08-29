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

4. **Configure environment variables**:
   ```bash
   cp .env.example .env
   # Edit .env with your InfluxDB credentials and desired settings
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

### Start the Application

```bash
# Development mode with hot reload
pnpm run dev

# Production mode
node dist/index.js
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

## Support

For issues and questions:
1. Check the troubleshooting section
2. Review existing issues
3. Create a new issue with detailed information

## Troubleshooting

### Common Issues

1. **InfluxDB Connection Errors**: Verify URL and token in `.env`
2. **No Anomalies Detected**: Check thresholds and ensure sufficient historical data
3. **High Memory Usage**: Adjust cache TTL or monitored symbols
4. **Slow Performance**: Review database query performance and cache hit rates

### Debug Mode

Enable detailed logging by setting log levels in your environment or modifying the console output in the source code.
