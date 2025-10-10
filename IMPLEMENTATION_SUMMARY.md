# TradeMonitor Horizontal Scrolling Visualization - Implementation Summary

## Overview
Implemented a horizontally scrolling visualization for the TradeMonitor component with left-to-right data flow (newest data on left, oldest on right).

## Key Changes

### 1. Data Structure Updates (`TradeMonitor.tsx`)

#### Added to `VisualizationRow` interface:
```typescript
tickCountHistory: number[];  // circular buffer of recent tick counts
medianTickCount: number;     // calculated median for dynamic thickness
```

### 2. Scrolling Direction Reversal

#### Before (Right-to-Left):
- New data appeared on the RIGHT edge
- Old data scrolled off to the LEFT
- World origin represented oldest time

#### After (Left-to-Right):
- New data appears on the LEFT edge
- Old data scrolls off to the RIGHT
- World origin represents newest time (current time)

#### Key Changes in Ticker Loop:
```typescript
// Camera initialization - align "now" with LEFT edge
worldOriginMsRef.current = now;
const camX = 0; // Start at left edge

// Continuous scrolling - move camera RIGHT
worldOriginMsRef.current = Date.now(); // Track current time
row.barsGraphics.x += scrollSpeed; // Move right (positive direction)
```

### 3. Bar Rendering with Vertical Caps

#### Updated `renderAggregatedBars()`:
- **Reversed world coordinates**: `worldX = (worldOriginMsRef.current - bar.endTime) * pxPerMs`
- **Dynamic thickness based on median**: Height calculated as ratio to median tick count, not maxVol
- **Added vertical caps**: 2px wide vertical bars on both ends of each horizontal bar

```typescript
// Main horizontal bar
draw.rect(worldX, y, barW, h);
draw.fill({ color: bar.color, alpha: bar.alpha });

// Left cap (vertical bar at left edge)
draw.rect(worldX, y - 2, capWidth, h + 4);
draw.fill({ color: bar.color, alpha: bar.alpha });

// Right cap (vertical bar at right edge)
draw.rect(worldX + barW - capWidth, y - 2, capWidth, h + 4);
draw.fill({ color: bar.color, alpha: bar.alpha });
```

### 4. Median-Based Dynamic Thickness

#### Rolling Median Calculation in `handleAggregatedBar()`:
```typescript
// Keep circular buffer of last 60 tick counts
const maxHistorySize = 60;
row.tickCountHistory.push(totalCount);
if (row.tickCountHistory.length > maxHistorySize) {
  row.tickCountHistory.shift();
}

// Calculate median
const sorted = [...row.tickCountHistory].sort((a, b) => a - b);
const mid = Math.floor(sorted.length / 2);
row.medianTickCount = sorted.length % 2 === 0
  ? (sorted[mid - 1] + sorted[mid]) / 2
  : sorted[mid];
```

#### Height Calculation:
```typescript
const ratio = bar.totalCount / medianCount;
// Scale: median = 50% height, 2x median = 100% height, 0.5x median = 25% height
const heightRatio = Math.min(1.0, Math.max(0.1, ratio * 0.5));
const h = Math.max(2, heightRatio * barHAvail);
```

### 5. Culling Logic Update

#### Before (Left edge culling):
```typescript
const barRightX = ((bar.endTime - worldOriginMsRef.current) * px) + row.barsGraphics.x;
if (barRightX > -100) { // keep visible
```

#### After (Right edge culling):
```typescript
const barLeftX = ((worldOriginMsRef.current - bar.endTime) * px) + row.barsGraphics.x;
if (barLeftX < width + 100) { // keep visible if not past right edge
```

### 6. Aggregation Interval Support

Updated both `component.tsx` and `component-ready.tsx` to support all intervals:
```typescript
aggregationIntervalMs={{
  '100ms': 100,
  '250ms': 250,
  '500ms': 500,
  '1s': 1000,
  '2s': 2000,
  '5s': 5000,
  '10s': 10000,
  '30s': 30000
}[vizAggregationInterval] || 1000}
```

## Visual Behavior

### Scrolling Effect:
1. New aggregated tick blocks arrive via WebSocket
2. Blocks appear at the LEFT edge (x=0 in screen space)
3. Camera continuously moves RIGHT at constant speed
4. Older blocks scroll rightward and eventually disappear off the right edge
5. Creates a "real-time monitoring dashboard" effect

### Bar Appearance:
- Each bar has a horizontal body with vertical caps on both ends
- Thickness varies based on tick count relative to median:
  - **Thick bars**: High trading activity (above median)
  - **Thin bars**: Low trading activity (below median)
- Alpha/opacity varies based on ratio to median:
  - **Bright (α=1.0)**: ratio ≥ 1.4 (many ticks)
  - **Medium (α=0.65)**: 0.6 < ratio < 1.4 (normal)
  - **Dim (α=0.22)**: ratio ≤ 0.6 (few ticks)

## Data Flow

```
Binance WebSocket (aggTrade)
  ↓
binanceAggTradeIngestor.ts (aggregates into intervals)
  ↓
aggregationBus.ts (emits AggregatedBar with ratioToMedian)
  ↓
wsServer.ts (broadcasts to clients with visualization channel)
  ↓
component.tsx (receives viz_aggregate messages)
  ↓
TradeMonitor.tsx (handleAggregatedBar → renderAggregatedBars)
  ↓
PixiJS Canvas (smooth scrolling visualization)
```

## Configuration

### User Controls (TradeMonitorControls.tsx):
- **Aggregation Interval**: 100ms, 250ms, 500ms, 1s, 2s, 5s
- **History Length**: 5-60 seconds (determines how long data stays visible)
- **Row Visibility**: Toggle individual trading pair rows

### Backend Configuration:
- Default intervals: `[100, 250, 500, 1000, 2000, 5000]` ms
- Configurable via `VIZ_SERVER_INTERVALS` environment variable
- Baseline window for median calculation: 60 seconds

## Testing Recommendations

1. **Visual Verification**:
   - Confirm new bars appear on LEFT edge
   - Verify smooth continuous scrolling to the RIGHT
   - Check that vertical caps are visible on both ends of bars
   - Observe thickness variation based on trading activity

2. **Performance**:
   - Monitor frame rate with debug mode enabled
   - Check memory usage with long-running sessions
   - Verify culling removes off-screen bars

3. **Data Accuracy**:
   - Compare bar heights to actual tick counts
   - Verify median calculation updates correctly
   - Check that different symbols maintain independent medians

## Known Considerations

1. **Median Calculation**: Uses a 60-bar rolling window, so initial bars may have less accurate median until buffer fills
2. **Scrolling Speed**: Fixed at `pxPerMs * (1000/60)` pixels per frame (~60fps)
3. **Cap Width**: Fixed at 2px - may need adjustment for different screen densities
4. **Height Scaling**: Capped at 100% of available row height to prevent overflow

## Files Modified

1. `packages/frontend/src/tealstreet-iterator/TradeMonitor.tsx` - Main visualization logic
2. `packages/frontend/src/tealstreet-iterator/component.tsx` - Aggregation interval mapping
3. `packages/frontend/src/tealstreet-iterator/component-ready.tsx` - Aggregation interval mapping

## Backend Files (No Changes Required)

- `packages/backend/src/realtime/binanceAggTradeIngestor.ts` - Already supports required intervals
- `packages/backend/src/realtime/aggregationBus.ts` - Already calculates ratioToMedian
- `packages/backend/src/realtime/wsServer.ts` - Already broadcasts aggregated bars

