# TealStreet Real-Time Trade Monitor

A high-performance PixiJS-based real-time visualization system for financial tick data, integrated with the TealStreet Price Anomaly Detection (PAD) system.

## Overview

The Trade Monitor provides real-time visualization of trade ticks across 6 different filtered views:
- **All Ticks**: Complete tick stream
- **Buy Ticks**: Price increase indicators (green)
- **Sell Ticks**: Price decrease indicators (red)  
- **Large Volume**: High-volume trades
- **Aggressive Buy**: Market buy orders
- **Aggressive Sell**: Market sell orders

## Architecture

### Core Components

1. **TradeMonitor.tsx** - Main PixiJS visualization component
2. **TickDataProcessor.ts** - Data processing and filtering engine
3. **TradeMonitorControls.tsx** - UI controls and configuration
4. **visualizationBus.ts** - Backend event bus for tick data
5. **wsServer.ts** - Extended WebSocket server with visualization channel

### Data Flow

```
Binance WebSocket → Ingestion → VisualizationBus → WebSocket Server → Frontend → PixiJS Renderer
```

## Setup Instructions

### 1. Backend Setup

The backend WebSocket server has been extended to support a new "visualization" channel:

```bash
# Start WebSocket server with visualization support
cd packages/backend
pnpm run ws:visualization
```

This starts the server on `ws://localhost:3000/ws` with the visualization channel enabled.

### 2. Frontend Integration

The Trade Monitor is integrated into the main TealStreet component:

```typescript
// Toggle the trade monitor
const [showTradeMonitor, setShowTradeMonitor] = useState(false);

// Select symbol for monitoring
const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
```

### 3. WebSocket Subscription

Subscribe to the visualization channel:

```json
{
  "type": "subscribe",
  "filters": {
    "channels": ["visualization"],
    "symbols": ["BTCUSDT"]
  }
}
```

## Performance Optimizations

### Object Pooling
- Graphics objects are pooled and reused to minimize garbage collection
- Pool size is limited to 200 objects to prevent memory bloat
- Automatic cleanup of off-screen elements

### Frame Rate Management
- 60fps target with adaptive rendering
- New ticks limited to 50 per frame to prevent overwhelming
- Position updates every frame, rendering every other frame
- Cleanup operations run every second

### Memory Management
- Efficient culling of off-screen elements
- Fade-out effects for elements approaching screen edge
- Automatic cleanup of expired tick data (5-second window)

### Performance Monitoring
Built-in performance stats display:
- Frame time (target: <16.67ms for 60fps)
- Active tick count
- Object pool size
- Tick rate (ticks per second)

## Customization Guide

### Adding New Visualization Rows

1. **Update TickDataProcessor.ts**:
```typescript
// Add new filter type
type TickFilter = 'all' | 'buy' | 'sell' | 'large_volume' | 'aggressive_buy' | 'aggressive_sell' | 'your_new_filter';

// Implement filter logic
getFilteredTicks(filter: TickFilter): TickData[] {
  // Add your filter logic here
}
```

2. **Update TradeMonitor.tsx**:
```typescript
// Add new row configuration
const rows = [
  // existing rows...
  { name: 'Your New Filter', filter: 'your_new_filter', enabled: true, container: new PIXI.Container() }
];
```

### Customizing Visual Appearance

**Colors** (TradeMonitor.tsx):
```typescript
const colors = {
  buy: 0x52c41a,      // TealStreet green
  sell: 0xff4d4f,     // TealStreet red
  neutral: 0x8c8c8c,  // Neutral gray
  // Add your custom colors
};
```

**Tick Rendering**:
```typescript
// Modify createTickGraphics() function
const lineHeight = Math.min(rowHeight * 0.8, Math.max(10, (tick.volume || 0) * 1000));
const lineWidth = tick.isAggressive ? 2 : 1;
```

### Performance Tuning

**Adjust rendering limits**:
```typescript
// TradeMonitor.tsx - renderTicks()
const maxTicksPerFrame = 50; // Reduce for lower-end devices

// Adjust cleanup frequency
if (now - lastCleanupRef.current > 1000) { // Increase for better performance
```

**Pool size limits**:
```typescript
// TradeMonitor.tsx - returnToPool()
if (tickPoolRef.current.length < 200) { // Adjust pool size
```

## Troubleshooting

### Common Issues

1. **No tick data appearing**:
   - Check WebSocket connection status
   - Verify visualization channel subscription
   - Ensure selected symbol has active trading

2. **Performance issues**:
   - Monitor frame time in performance stats
   - Reduce maxTicksPerFrame if needed
   - Check browser console for errors

3. **Memory leaks**:
   - Verify object pool is working (pool size should stabilize)
   - Check that cleanup is running (active tick count should not grow indefinitely)

### Debug Mode

Enable performance logging:
```typescript
// TradeMonitor.tsx - animate()
if (frameCountRef.current % 300 === 0) { // Every 5 seconds
  console.log('TradeMonitor Performance:', {
    frameTime: performanceRef.current.frameTime.toFixed(2) + 'ms',
    activeTicks: performanceRef.current.activeCount,
    poolSize: performanceRef.current.poolSize,
    tickRate: processorRef.current.getTickRate()
  });
}
```

## API Reference

### TradeMonitor Props
```typescript
interface TradeMonitorProps {
  width: number;           // Canvas width in pixels
  height: number;          // Canvas height in pixels  
  symbol?: string;         // Symbol to monitor (undefined = all symbols)
}
```

### TradeMonitorControls Props
```typescript
interface TradeMonitorControlsProps {
  selectedSymbol: string;
  onSymbolChange: (symbol: string) => void;
  showTradeMonitor: boolean;
  onToggleTradeMonitor: (show: boolean) => void;
  websocketConnected: boolean;
  visualizationRows?: VisualizationRowConfig[];
  onRowToggle?: (rowId: string, enabled: boolean) => void;
  performanceStats?: PerformanceStats;
}
```

### ProcessedMarkPriceData Interface
```typescript
interface ProcessedMarkPriceData {
  symbol: string;
  event_type: string;
  mark_price: number;
  index_price: number;
  estimated_settle_price: number;
  funding_rate: number;
  next_funding_time: string;
  timestamp: Date;
}
```

## Extension Points

The system is designed for easy extension:

1. **New Data Sources**: Extend TickDataProcessor to handle different data formats
2. **Custom Visualizations**: Add new PixiJS rendering modes in TradeMonitor
3. **Additional Filters**: Implement new filtering logic in TickDataProcessor
4. **Performance Metrics**: Add custom performance monitoring
5. **Export Features**: Add data export capabilities

For more advanced customizations, refer to the PixiJS documentation and the existing TealStreet component patterns.
