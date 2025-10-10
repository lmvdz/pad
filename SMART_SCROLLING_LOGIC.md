# Smart Scrolling Logic - TradeMonitor

## Overview

The TradeMonitor viewport now implements intelligent auto-scrolling that only activates when necessary to keep the most recent data visible. This prevents unnecessary scrolling and ensures data remains in view longer.

## Scrolling Conditions

The viewport will **only** scroll when **both** of these conditions are met:

1. **New data has been appended** - A new bar has been added to the canvas (bar count increased)
2. **Newest data is approaching the left edge** - The leftmost position of the newest bar is within 50px of the left viewport edge

## Why This Approach?

### Problem with Time-Based Scrolling
The previous approach scrolled whenever data arrived within the last 200ms, which had issues:
- Scrolled even when there was plenty of room for new data on the left
- Didn't account for actual viewport position
- Could scroll unnecessarily with slow data arrival
- Viewport position wasn't tied to actual data visibility

### Benefits of Position-Based Scrolling
The new approach checks the actual screen position of the newest data:
- ✅ Only scrolls when data is actually in danger of being clipped
- ✅ Viewport remains stable when data arrives slowly
- ✅ Automatically adjusts to different aggregation intervals
- ✅ Prevents data from scrolling out of view prematurely
- ✅ More intuitive behavior for users

## Implementation Details

### 1. Tracking Bar Counts

```typescript
// Track the count of bars per row to detect when new data is appended
const previousBarCountsRef = React.useRef<Map<string, number>>(new Map());
```

Each row's bar count is tracked. When a new bar is added, the count increases, triggering the scrolling check.

### 2. Detecting New Data

```typescript
const previousBarCount = previousBarCountsRef.current.get(row.id) || 0;
const currentBarCount = row.bars.length;
const hasNewData = currentBarCount > previousBarCount;
```

Simple comparison: if current count > previous count, new data has arrived.

### 3. Finding the Newest Bar

```typescript
// Find the newest bar (most recent endTime)
let newestBar = row.bars[0];
for (const bar of row.bars) {
  if (bar.endTime > newestBar.endTime) {
    newestBar = bar;
  }
}
```

The newest bar is the one with the highest `endTime` value.

### 4. Calculating Screen Position

```typescript
// Calculate the leftmost position of the newest bar in screen space
const px = pxPerMs;
const worldX = (worldOriginMsRef.current - newestBar.endTime) * px;
const barLeftX = worldX + row.barsGraphics.x; // Left edge in screen space
```

**Coordinate System**:
- `worldOriginMsRef.current` = current time (newest possible data)
- `newestBar.endTime` = timestamp of the newest bar's right edge
- `worldX` = position in world coordinates (negative for older data)
- `row.barsGraphics.x` = camera offset (increases as viewport scrolls right)
- `barLeftX` = final position on screen (0 = left edge of viewport)

### 5. Scrolling Decision

```typescript
// Only scroll if the newest bar's left edge is approaching the left viewport edge
const leftEdgeBuffer = 50;
const shouldScroll = barLeftX < leftEdgeBuffer;

if (shouldScroll) {
  row.barsGraphics.x += scrollSpeed;
}
```

If the bar's left edge is less than 50px from the left edge of the viewport, start scrolling.

## Visual Examples

### Example 1: Slow Data Arrival (No Scrolling Needed)

```
Initial state:
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
└─────────────────────────────────────────┘
barLeftX = 200px

New bar arrives (after 5 seconds):
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│ ▌█▌ ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌ │
└─────────────────────────────────────────┘
barLeftX = 180px > 50px buffer
→ shouldScroll = false
→ Viewport stays stable
```

### Example 2: Rapid Data Arrival (Scrolling Triggered)

```
Initial state:
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌│
└─────────────────────────────────────────┘
barLeftX = 30px

New bar arrives (after 1 second):
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌│
└─────────────────────────────────────────┘
barLeftX = 10px < 50px buffer
→ shouldScroll = true
→ Viewport scrolls right to make room

After scrolling:
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│ ▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█│
└─────────────────────────────────────────┘
barLeftX = 60px (restored to safe distance)
```

### Example 3: No New Data (No Scrolling)

```
State at time T:
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
└─────────────────────────────────────────┘
currentBarCount = 8

State at time T+5s (no new data):
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
└─────────────────────────────────────────┘
currentBarCount = 8 (unchanged)
→ hasNewData = false
→ No scrolling check performed
→ Viewport completely stable
```

## Edge Cases Handled

### 1. Multiple Rows with Different Data Rates
Each row tracks its own bar count independently. Fast-updating rows scroll while slow-updating rows remain stable.

### 2. Bar Culling
When bars are culled (removed from the right edge), the bar count is updated to prevent false "new data" detection:
```typescript
if (firstVisibleIndex > 0) {
  row.bars.splice(0, firstVisibleIndex);
  // Update bar count after culling
  previousBarCountsRef.current.set(row.id, row.bars.length);
  needsRedrawRef.current = true;
}
```

### 3. Initialization
On first render, all rows initialize their bar counts to prevent immediate scrolling:
```typescript
for (const row of rowsRef.current) {
  row.barsGraphics.x = camX;
  // Initialize bar counts for each row
  previousBarCountsRef.current.set(row.id, row.bars.length);
}
```

### 4. Different Aggregation Intervals
The logic works with any aggregation interval (100ms, 1s, 5s, etc.) because it checks actual screen position, not time-based thresholds.

## Configuration

### Left Edge Buffer

The buffer determines how close the newest bar can get to the left edge before scrolling starts:

```typescript
const leftEdgeBuffer = 50; // pixels
```

**Recommended values**:
- `0px` - Scroll only when data touches the edge (may briefly clip)
- `25px` - Minimal buffer, very conservative scrolling
- `50px` - Balanced (current setting)
- `100px` - Aggressive, scrolls early to maintain large buffer
- `200px` - Very aggressive, keeps newest data well away from edge

### Scroll Speed

The scroll speed is calculated based on the time window and viewport width:

```typescript
const scrollSpeed = pxPerMs * (1000 / 60); // px per frame at ~60fps
```

This ensures smooth scrolling that matches the data arrival rate.

## Performance Characteristics

### Computational Complexity
- **Per frame**: O(n) where n = number of bars in row (only when new data arrives)
- **No new data**: O(1) - simple bar count comparison
- **Memory**: O(r) where r = number of rows (one count per row)

### Frame Budget
- **With new data**: ~0.1ms per row (find newest bar + position calc)
- **Without new data**: ~0.001ms per row (count comparison only)
- **Total impact**: Negligible, even with many rows

## Testing Scenarios

### Scenario 1: Slow Data (1 bar per 5 seconds)
- **Expected**: Viewport remains stable, no scrolling
- **Verify**: Data accumulates on left side without scrolling

### Scenario 2: Medium Data (1 bar per second)
- **Expected**: Occasional scrolling when buffer is consumed
- **Verify**: Smooth scrolling maintains ~50px buffer

### Scenario 3: Rapid Data (10 bars per second)
- **Expected**: Continuous smooth scrolling
- **Verify**: Newest data always visible, no clipping

### Scenario 4: Intermittent Data (bursts)
- **Expected**: Scrolling during bursts, stable between bursts
- **Verify**: Viewport adapts to data rate changes

### Scenario 5: No Data
- **Expected**: Completely stable viewport
- **Verify**: No scrolling, no position changes

## Debugging

Enable debug logging to see scrolling decisions:

```typescript
if (debugRef.current && hasNewData) {
  console.log('Scrolling check:', {
    rowId: row.id,
    barCount: currentBarCount,
    newestBarEndTime: newestBar.endTime,
    barLeftX,
    shouldScroll
  });
}
```

## Summary

The smart scrolling logic ensures:
1. ✅ Viewport only scrolls when necessary
2. ✅ Data stays visible longer
3. ✅ Smooth, predictable behavior
4. ✅ Adapts to any data rate
5. ✅ Minimal performance impact
6. ✅ Intuitive user experience

