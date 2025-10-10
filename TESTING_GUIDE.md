# TradeMonitor Horizontal Scrolling Visualization - Testing Guide

## Prerequisites

1. **Backend Running**: Ensure the backend WebSocket server is running with Binance aggTrade ingestor
2. **Frontend Running**: Start the frontend development server
3. **WebSocket Connection**: Verify WebSocket connection is established

## Test Scenarios

### 1. Visual Verification - Scrolling Direction

**Objective**: Confirm new data appears on LEFT and scrolls to RIGHT

**Steps**:
1. Open the application and enable Trade Monitor
2. Select a trading pair (e.g., BTCUSDT)
3. Set aggregation interval to 1s
4. Set history length to 30s
5. Observe the visualization

**Expected Results**:
- ✅ New bars appear at the LEFT edge of the screen
- ✅ Bars continuously scroll from LEFT to RIGHT
- ✅ Older bars disappear off the RIGHT edge
- ✅ "NEW → OLD" indicator visible in top-left corner
- ✅ Smooth, continuous scrolling motion

**Visual Reference**:
```
[NEW → OLD]
┌─────────────────────────────────────────┐
│ ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌ │  ← Bars with vertical caps
│ ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌ │
│ ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌ │
└─────────────────────────────────────────┘
  ↑                                       ↑
  NEW                                    OLD
```

### 2. Bar Visual Style - Vertical Caps

**Objective**: Verify bars have vertical caps on both ends

**Steps**:
1. Enable Trade Monitor with 1s aggregation
2. Zoom in or use browser dev tools to inspect bars closely
3. Look for vertical bars (caps) at both ends of each horizontal bar

**Expected Results**:
- ✅ Each bar has a horizontal body
- ✅ Left edge has a vertical cap (2px wide, extends 2px above/below)
- ✅ Right edge has a vertical cap (2px wide, extends 2px above/below)
- ✅ Caps are the same color and alpha as the bar body

**Visual Detail**:
```
Single bar structure:
┌─┐
│ ├──────────────┬─┐
│ │              │ │  ← Horizontal bar with vertical caps
│ ├──────────────┴─┘
└─┘
 ↑                ↑
Left cap      Right cap
```

### 3. Dynamic Thickness - Median-Based Scaling

**Objective**: Verify bar thickness varies based on tick count relative to median

**Steps**:
1. Enable Trade Monitor with 1s aggregation
2. Set history length to 60s (to build up median history)
3. Wait for 60 seconds to fill the median calculation buffer
4. Observe bar thickness variations across different trading pairs

**Expected Results**:
- ✅ Bars with tick counts above median are THICKER
- ✅ Bars with tick counts below median are THINNER
- ✅ Thickness scales proportionally to ratio (median = 50% height)
- ✅ Different symbols maintain independent median calculations

**Test Cases**:
| Tick Count | Median | Ratio | Expected Height | Expected Alpha |
|------------|--------|-------|-----------------|----------------|
| 100        | 100    | 1.0   | ~50%            | 0.65 (medium)  |
| 200        | 100    | 2.0   | 100% (capped)   | 1.0 (bright)   |
| 50         | 100    | 0.5   | ~25%            | 0.22 (dim)     |
| 140        | 100    | 1.4   | ~70%            | 1.0 (bright)   |
| 60         | 100    | 0.6   | ~30%            | 0.22 (dim)     |

### 4. Aggregation Interval Testing

**Objective**: Verify all aggregation intervals work correctly

**Steps**:
For each interval (100ms, 250ms, 500ms, 1s, 2s, 5s):
1. Select the interval from the dropdown
2. Observe bar width and update frequency
3. Verify bars appear at the correct rate

**Expected Results**:
- ✅ 100ms: Very narrow bars, high update frequency
- ✅ 250ms: Narrow bars, frequent updates
- ✅ 500ms: Medium bars, moderate updates
- ✅ 1s: Standard bars, 1 per second
- ✅ 2s: Wide bars, 1 every 2 seconds
- ✅ 5s: Very wide bars, 1 every 5 seconds

**Bar Width Calculation**:
```
Bar width (px) = interval (ms) × pxPerMs
pxPerMs = width / timeWindowMs

Example (width=1200px, timeWindow=60s):
- pxPerMs = 1200 / 60000 = 0.02 px/ms
- 100ms bar = 100 × 0.02 = 2px
- 1s bar = 1000 × 0.02 = 20px
- 5s bar = 5000 × 0.02 = 100px
```

### 5. History Length (Time Window) Testing

**Objective**: Verify history length controls how long data stays visible

**Steps**:
For each time window (5s, 10s, 15s, 30s, 45s, 60s):
1. Select the time window from the dropdown
2. Mark a specific bar visually
3. Time how long it takes to scroll off the right edge

**Expected Results**:
- ✅ 5s: Bars disappear after ~5 seconds
- ✅ 10s: Bars disappear after ~10 seconds
- ✅ 15s: Bars disappear after ~15 seconds
- ✅ 30s: Bars disappear after ~30 seconds
- ✅ 45s: Bars disappear after ~45 seconds
- ✅ 60s: Bars disappear after ~60 seconds

### 6. Multi-Symbol Row Testing

**Objective**: Verify each trading pair has its own row with independent median

**Steps**:
1. Enable multiple trading pairs (e.g., BTCUSDT, ETHUSDT, BNBUSDT)
2. Observe that each has its own row
3. Compare bar thickness across different symbols

**Expected Results**:
- ✅ Each symbol has a separate horizontal row
- ✅ Each row maintains its own median calculation
- ✅ Bar thickness is relative to that symbol's median, not global
- ✅ High-volume symbols (BTC) may have different thickness patterns than low-volume symbols

### 7. Performance Testing

**Objective**: Verify smooth performance under various conditions

**Steps**:
1. Enable debug mode to see frame time
2. Test with different configurations:
   - Single symbol, 1s interval, 30s window
   - 5 symbols, 100ms interval, 60s window
   - 10 symbols, 5s interval, 60s window

**Expected Results**:
- ✅ Frame time consistently < 16.67ms (60fps)
- ✅ No visible stuttering or lag
- ✅ Smooth scrolling motion
- ✅ Performance indicator shows ✓ (not ⚠️)

**Performance Metrics**:
```
Target: 60fps = 16.67ms per frame
Acceptable: 30fps = 33.33ms per frame
Poor: < 30fps = > 33.33ms per frame
```

### 8. WebSocket Data Flow Testing

**Objective**: Verify correct handling of server-aggregated data

**Steps**:
1. Open browser dev tools → Network → WS
2. Enable Trade Monitor
3. Observe WebSocket messages

**Expected Messages**:
```json
// Subscription confirmation
{
  "type": "subscribed",
  "filters": {
    "channels": ["visualization"],
    "aggregation_interval": "1s"
  }
}

// Aggregated bar data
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

**Expected Results**:
- ✅ Subscription includes "visualization" channel
- ✅ `aggregation_interval` matches selected interval
- ✅ Receiving `viz_aggregate` messages at expected rate
- ✅ `ratioToMedian` field is present and reasonable (0.1 - 5.0)

### 9. Edge Cases

#### 9.1 No Data / Sparse Data
**Steps**: Select a low-volume trading pair
**Expected**: Thin bars with low alpha, smooth scrolling continues

#### 9.2 High-Volume Spike
**Steps**: Wait for a market event causing high volume
**Expected**: Thick bright bars appear, median adjusts gradually

#### 9.3 Connection Loss
**Steps**: Disconnect WebSocket
**Expected**: Scrolling continues, no new bars appear, existing bars scroll off

#### 9.4 Rapid Interval Changes
**Steps**: Quickly switch between 100ms, 1s, 5s intervals
**Expected**: Visualization adapts smoothly, no crashes or visual glitches

### 10. Visual Regression Testing

**Objective**: Compare with reference image provided

**Steps**:
1. Configure: BTCUSDT, 1s interval, 30s window
2. Wait for stable visualization
3. Take screenshot
4. Compare with reference image

**Expected Similarities**:
- ✅ Horizontal bars with vertical caps
- ✅ Varying thickness based on activity
- ✅ Color scheme matches
- ✅ Smooth continuous appearance

## Debugging Tips

### Enable Debug Mode
- Check "Debug" checkbox in TradeMonitor controls
- Console will show detailed logs:
  - `🎯 TradeMonitor mounted with props`
  - `📊 Aggregated bar received`
  - `📊 Raw WebSocket message received`

### Common Issues

**Issue**: Bars not appearing
- Check WebSocket connection status
- Verify "visualization" channel is subscribed
- Check browser console for errors

**Issue**: Scrolling in wrong direction
- Verify `worldOriginMsRef.current = Date.now()` is updating
- Check camera movement: `row.barsGraphics.x += scrollSpeed` (positive)

**Issue**: Bars too thick/thin
- Check median calculation: `row.medianTickCount`
- Verify tick count history is populating
- Wait 60 seconds for median buffer to fill

**Issue**: Poor performance
- Reduce number of symbols
- Increase aggregation interval
- Decrease history length
- Check for memory leaks (culling working?)

## Success Criteria

All tests pass with:
- ✅ Correct scrolling direction (left-to-right)
- ✅ Vertical caps visible on all bars
- ✅ Dynamic thickness based on median
- ✅ Smooth 60fps performance
- ✅ Accurate data representation
- ✅ Responsive to user controls
- ✅ Stable under various conditions

