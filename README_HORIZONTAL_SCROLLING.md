# TradeMonitor Horizontal Scrolling Visualization

## Overview

This implementation provides a real-time horizontally scrolling visualization for the TradeMonitor component, displaying server-aggregated tick data with the following characteristics:

- **Scrolling Direction**: NEW data on LEFT → OLD data on RIGHT
- **Visual Style**: Horizontal bars with vertical caps on both ends
- **Dynamic Thickness**: Bar height based on tick count relative to median
- **Smooth Animation**: Continuous 60fps scrolling triggered by WebSocket data
- **Configurable**: Adjustable aggregation intervals (100ms-5s) and history length (5-60s)

## Key Features

### 1. Left-to-Right Scrolling
- New aggregated tick blocks appear at the **LEFT edge** (x=0)
- Existing data continuously scrolls from **LEFT to RIGHT**
- Older data eventually moves off-screen to the **RIGHT**
- Creates a real-time monitoring dashboard effect

### 2. Visual Bar Style
Each tick block is rendered as:
```
┌─┐
│ ├──────────────┬─┐
│ │  Horizontal  │ │  ← Main bar body
│ ├──────────────┴─┘
└─┘
 ↑                ↑
Left cap      Right cap
```

- **Horizontal bar**: Main body showing the time interval
- **Vertical caps**: 2px wide bars on both ends (extends 2px above/below)
- **Color**: Based on symbol (from color palette)
- **Alpha**: Based on ratio to median (bright=many ticks, dim=few ticks)

### 3. Dynamic Thickness (Median-Based)

Bar height is calculated relative to the **median tick count** for that specific trading pair:

| Ratio to Median | Height | Alpha | Interpretation |
|----------------|--------|-------|----------------|
| ≥ 1.4          | Thick  | 1.0   | High activity  |
| 0.6 - 1.4      | Medium | 0.65  | Normal activity|
| ≤ 0.6          | Thin   | 0.22  | Low activity   |

**Formula**:
```typescript
ratio = tickCount / medianTickCount
heightRatio = min(1.0, max(0.1, ratio * 0.5))
height = heightRatio * availableRowHeight
```

**Median Calculation**:
- Rolling window of last 60 tick counts per symbol
- Recalculated on each new bar
- Independent for each trading pair

## Configuration

### User Controls

#### Aggregation Interval
Controls the time bucket size for aggregating ticks:
- **100ms**: Very high frequency, narrow bars
- **250ms**: High frequency
- **500ms**: Medium frequency
- **1s**: Standard (default)
- **2s**: Lower frequency, wider bars
- **5s**: Low frequency, very wide bars

#### History Length (Time Window)
Controls how long data remains visible before scrolling off:
- **5s**: Fast scrolling, short history
- **10s**: Quick overview
- **15s**: Moderate history
- **30s**: Standard view
- **45s**: Extended history
- **60s**: Maximum history (default)

#### Row Visibility
Toggle individual trading pair rows on/off

### Backend Configuration

**Environment Variables**:
```bash
# Aggregation intervals (comma-separated)
VIZ_SERVER_INTERVALS=100,250,500,1000,2000,5000

# Baseline window for median calculation (ms)
# Default: 60000 (60 seconds)
```

## Technical Implementation

### Coordinate System

**World Space** (scrolling):
- `worldOriginMsRef` = current time (Date.now())
- Bar position: `worldX = (worldOrigin - barEndTime) × pxPerMs`
- Newer bars have smaller worldX (closer to 0)

**Screen Space** (fixed):
- Left edge (x=0) shows newest data
- Right edge (x=width) shows oldest data
- Camera offset: `barsGraphics.x` (increases over time)

**Scrolling**:
```typescript
// Each frame (~60fps)
worldOriginMsRef.current = Date.now()
barsGraphics.x += scrollSpeed  // Move camera right
```

### Data Flow

1. **Binance WebSocket** → aggTrade events
2. **binanceAggTradeIngestor** → aggregate into time buckets
3. **aggregationBus** → calculate ratioToMedian, emit AggregatedBar
4. **wsServer** → broadcast to clients with visualization channel
5. **component.tsx** → receive viz_aggregate messages
6. **TradeMonitor** → handleAggregatedBar → update median → render

### Performance Optimizations

- **Culling**: Remove bars that scroll off-screen (barLeftX > width + 100)
- **Lazy Rendering**: Only redraw geometry when needed (new bars or culling)
- **Batch Updates**: Process multiple bars per frame (up to 50)
- **Efficient Median**: O(n log n) sort only on new data
- **Fixed Frame Rate**: Capped at 60fps

## Usage Example

```typescript
<TradeMonitor
  ref={tradeMonitorRef}
  width={1200}
  height={400}
  symbols={['BTCUSDT', 'ETHUSDT', 'BNBUSDT']}
  debug={false}
  useServerAggregation={true}
  aggregationIntervalMs={1000}  // 1 second
  timeWindowMs={60000}          // 60 seconds
/>
```

## WebSocket Message Format

### Subscription
```json
{
  "type": "subscribe",
  "filters": {
    "symbols": ["BTCUSDT", "ETHUSDT"],
    "channels": ["visualization"],
    "aggregation_interval": "1s"
  }
}
```

### Aggregated Bar Data
```json
{
  "type": "viz_aggregate",
  "symbol": "BTCUSDT",
  "interval": "1s",
  "ts_bucket": 1234567890000,
  "count": 42,
  "ratioToMedian": 1.2,
  "baselineWindowMs": 60000,
  "sampleSize": 60
}
```

## Visual Indicators

### On-Screen Overlays

**Scrolling Direction** (top-left):
```
NEW → OLD
```

**Performance Indicator** (bottom-right):
```
✓ 12.3ms  (good performance)
⚠️ 18.5ms  (degraded performance)
```

## Files Modified

1. **TradeMonitor.tsx**
   - Added `tickCountHistory` and `medianTickCount` to `VisualizationRow`
   - Reversed scrolling direction (left-to-right)
   - Updated `renderAggregatedBars()` with vertical caps and median-based height
   - Updated camera movement and culling logic
   - Added median calculation in `handleAggregatedBar()`

2. **TradeMonitorControls.tsx**
   - Updated time window options (5s-60s)

3. **component.tsx** & **component-ready.tsx**
   - Added support for all aggregation intervals (100ms-5s)

## Troubleshooting

### Bars not appearing
- Check WebSocket connection status
- Verify "visualization" channel is subscribed
- Check browser console for errors
- Ensure backend is running with Binance ingestor

### Scrolling in wrong direction
- Verify implementation: `barsGraphics.x += scrollSpeed` (positive)
- Check `worldOriginMsRef.current = Date.now()` is updating
- Inspect worldX calculation: `(worldOrigin - barEndTime) × pxPerMs`

### Bars too thick/thin
- Wait 60 seconds for median buffer to fill
- Check `row.medianTickCount` in debug mode
- Verify tick count history is populating

### Poor performance
- Reduce number of symbols
- Increase aggregation interval (e.g., 1s → 5s)
- Decrease history length (e.g., 60s → 30s)
- Check frame time in performance indicator

## Testing

See `TESTING_GUIDE.md` for comprehensive test scenarios including:
- Visual verification of scrolling direction
- Bar style and vertical caps
- Dynamic thickness based on median
- Aggregation interval testing
- History length testing
- Multi-symbol row testing
- Performance testing
- WebSocket data flow testing

## Future Enhancements

Potential improvements:
- [ ] Adjustable cap width based on screen density
- [ ] Configurable height scaling factor
- [ ] Color coding based on buy/sell ratio
- [ ] Hover tooltips showing exact tick counts
- [ ] Zoom controls for time scale
- [ ] Export visualization as video/GIF
- [ ] Customizable color schemes
- [ ] Volume-weighted thickness option

## References

- **PixiJS Documentation**: https://pixijs.com/
- **Binance WebSocket API**: https://binance-docs.github.io/apidocs/futures/en/
- **Implementation Summary**: `IMPLEMENTATION_SUMMARY.md`
- **Testing Guide**: `TESTING_GUIDE.md`

