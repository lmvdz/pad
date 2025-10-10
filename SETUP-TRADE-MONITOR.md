# TealStreet Trade Monitor Setup Guide

Complete setup instructions for the PixiJS Real-Time Trade Monitor integration.

## Prerequisites

- Node.js 18+ 
- pnpm package manager
- Existing TealStreet PAD system running
- InfluxDB v3 instance
- NATS message broker

## Quick Start

### 1. Install Dependencies

The required dependencies have already been added:

**Backend** (`packages/backend/package.json`):
- No new dependencies required (uses existing WebSocket infrastructure)

**Frontend** (`packages/frontend/package.json`):
- `pixi.js@^8.13.2` - High-performance WebGL rendering

### 2. Start the Visualization WebSocket Server

```bash
cd packages/backend
pnpm run ws:visualization
```

This starts the enhanced WebSocket server with visualization channel support on `ws://localhost:3000/ws`.

### 3. Start the Frontend Development Server

```bash
cd packages/frontend
pnpm run dev
```

### 4. Enable Trade Monitor

1. Open the TealStreet interface in your browser
2. Click the "Live Ticks" button in the header
3. Select a symbol (BTCUSDT, ETHUSDT, etc.) or "All Symbols"
4. The real-time trade monitor will appear above the alerts list

## Development Workflow

### Testing with Existing Data

The system integrates with the existing `pnpm run ws:alerts` workflow:

```bash
# Terminal 1: Start ingestion and WebSocket server
cd packages/backend
pnpm run ws:visualization

# Terminal 2: Start frontend
cd packages/frontend  
pnpm run dev

# Terminal 3: (Optional) Monitor logs
cd packages/backend
tail -f logs/ingestion.log
```

### Component Structure

```
packages/frontend/src/tealstreet-iterator/
├── TradeMonitor.tsx              # Main PixiJS visualization
├── TickDataProcessor.ts          # Data processing engine
├── TradeMonitorControls.tsx      # UI controls
├── component.tsx                 # Updated main component
└── README-TradeMonitor.md        # Detailed documentation
```

```
packages/backend/src/realtime/
├── visualizationBus.ts           # Event bus for tick data
├── wsServer.ts                   # Extended WebSocket server
└── run-ws-with-visualization.ts  # Startup script
```

## Configuration

### Environment Variables

The system uses existing environment variables. Key ones for visualization:

```bash
# .env file
ENABLE_INGESTION=true              # Enable data ingestion
WS_PORT=3000                       # WebSocket server port
INFLUXDB_URL=your_influxdb_url     # InfluxDB connection
NATS_URL=your_nats_url             # NATS message broker
```

### WebSocket Channels

The system now supports three channels:

1. **alerts** - Anomaly detection alerts (existing)
2. **market** - Market-wide anomalies (existing)  
3. **visualization** - Real-time tick data (new)

### Symbol Configuration

Supported symbols (configurable in TradeMonitorControls.tsx):
- BTCUSDT
- ETHUSDT  
- BNBUSDT
- ADAUSDT
- SOLUSDT
- ALL (all symbols)

## Performance Considerations

### Hardware Requirements

**Minimum**:
- 4GB RAM
- Integrated graphics
- 2-core CPU

**Recommended**:
- 8GB+ RAM
- Dedicated graphics card
- 4+ core CPU

### Browser Compatibility

- Chrome 90+ (recommended)
- Firefox 88+
- Safari 14+
- Edge 90+

WebGL 2.0 support required for optimal performance.

### Performance Tuning

**High-frequency trading environments**:
```typescript
// TradeMonitor.tsx - Reduce rendering frequency
const maxTicksPerFrame = 25; // Reduce from 50

// Increase cleanup frequency  
if (now - lastCleanupRef.current > 500) { // Reduce from 1000ms
```

**Lower-end devices**:
```typescript
// Reduce canvas resolution
<TradeMonitor 
  width={Math.min(window.innerWidth - 100, 800)} // Reduce from 1200
  height={300} // Reduce from 400
/>
```

## Integration with Existing Systems

### TealStreet Component Build Process

The Trade Monitor is fully compatible with the existing build process:

```bash
cd packages/frontend
pnpm run build  # Generates tealstreet-ready component
```

### Responsive Design

The component automatically adapts to:
- Different screen sizes
- TealStreet dark theme
- Existing layout patterns
- Mobile devices (with reduced performance)

### WebSocket Integration

Uses the existing PAD_WebSocket singleton:
- Automatic reconnection
- Filter management
- Error handling
- Connection status monitoring

## Monitoring and Debugging

### Performance Monitoring

Built-in performance stats accessible via the "Stats" button:
- Frame time (target: <16.67ms)
- Active tick count
- Object pool size  
- Tick rate (ticks/second)

### Debug Console

Enable detailed logging:
```typescript
// TradeMonitor.tsx - Uncomment performance logging
console.log('TradeMonitor Performance:', stats);
```

### WebSocket Debugging

Monitor WebSocket messages in browser DevTools:
1. Open DevTools → Network tab
2. Filter by "WS" (WebSocket)
3. Click on the WebSocket connection
4. View Messages tab for real-time data flow

### Common Issues

**No data appearing**:
```bash
# Check WebSocket server
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Key: test" -H "Sec-WebSocket-Version: 13" http://localhost:3000/ws
```

**Performance issues**:
- Check browser console for errors
- Monitor memory usage in DevTools
- Verify WebGL support: `chrome://gpu/`

**Build issues**:
```bash
# Clear cache and rebuild
cd packages/frontend
rm -rf node_modules/.cache
pnpm install
pnpm run build
```

## Production Deployment

### Build Optimization

```bash
cd packages/frontend
NODE_ENV=production pnpm run build
```

### Server Configuration

For production WebSocket server:
```bash
# Use PM2 or similar process manager
pm2 start packages/backend/src/realtime/run-ws-with-visualization.ts --name "trade-monitor-ws"
```

### Load Balancing

For high-traffic environments:
- Use sticky sessions for WebSocket connections
- Consider horizontal scaling with Redis pub/sub
- Monitor memory usage and connection counts

## Support

For issues or questions:
1. Check the troubleshooting section in README-TradeMonitor.md
2. Review browser console for errors
3. Verify WebSocket connection status
4. Check performance stats for bottlenecks

The Trade Monitor is designed to integrate seamlessly with existing TealStreet workflows while providing high-performance real-time visualization capabilities.
