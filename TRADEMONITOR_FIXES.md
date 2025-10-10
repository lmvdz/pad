# TradeMonitor Visualization Fixes

## Summary
Fixed three critical issues in the TradeMonitor canvas rendering logic to improve performance and visual clarity.

## Issues Fixed

### 1. Viewport Scrolling Issue ✅
**Problem**: The viewport was scrolling continuously at a fixed speed regardless of whether new data was being appended. After a few seconds, data would move out of view because the viewport scrolled faster than data arrived.

**Solution**:
- Added `previousBarCountsRef` to track the number of bars per row and detect when new data is appended
- Implemented smart scrolling logic that only scrolls when:
  1. New data has been appended (bar count increased)
  2. AND the newest data at the left edge is in danger of being clipped from view (position < 50px buffer)
- This ensures the viewport only auto-scrolls when necessary to keep the most recent data visible

**Changes**:
```typescript
// Added tracking ref for bar counts per row
const previousBarCountsRef = React.useRef<Map<string, number>>(new Map());

// In ticker loop - smart scrolling logic
const previousBarCount = previousBarCountsRef.current.get(row.id) || 0;
const currentBarCount = row.bars.length;
const hasNewData = currentBarCount > previousBarCount;

if (hasNewData) {
  // Update the tracked count
  previousBarCountsRef.current.set(row.id, currentBarCount);

  // Find the newest bar (most recent endTime)
  let newestBar = row.bars[0];
  for (const bar of row.bars) {
    if (bar.endTime > newestBar.endTime) {
      newestBar = bar;
    }
  }

  // Calculate the leftmost position of the newest bar in screen space
  const px = pxPerMs;
  const worldX = (worldOriginMsRef.current - newestBar.endTime) * px;
  const barLeftX = worldX + row.barsGraphics.x; // Left edge in screen space

  // Only scroll if the newest bar's left edge is approaching the left viewport edge
  const leftEdgeBuffer = 50;
  const shouldScroll = barLeftX < leftEdgeBuffer;

  if (shouldScroll) {
    row.barsGraphics.x += scrollSpeed;
  }
}
```

### 2. Block Thickness Animation Causing Lag ✅
**Problem**: Animation effects on block thickness/height were causing performance lag. Additionally, blocks were recalculating their visual properties (height, thickness, opacity) on every render cycle, causing them to grow and shrink as the median changed.

**Root Cause**: The `renderAggregatedBars` function was recalculating bar height based on `row.medianTickCount` on every render. Since the median changes as new data arrives, existing bars would visually change even though they should remain stable.

**Solution**:
- Calculate visual properties (height, Y position) exactly **once** when the bar is created
- Store these calculated values as immutable properties in the bar metadata
- During rendering, use the stored values directly without recalculation
- Only the bar's horizontal position changes as it scrolls; appearance is frozen

**Changes**:
```typescript
// Added to bar metadata interface:
interface VisualizationRow {
  bars: Array<{
    // ... existing properties
    // Pre-calculated visual properties (immutable after creation)
    calculatedHeight: number;
    calculatedY: number;
  }>
}

// In handleAggregatedBar - calculate visual properties ONCE at creation:
const barHAvail = Math.max(2, rowHeight - 8);
const medianCount = row.medianTickCount || 1;
const heightRatio = Math.min(1.0, Math.max(0.1, (totalCount / medianCount) * 0.5));
const calculatedHeight = Math.max(2, heightRatio * barHAvail);
const calculatedY = Math.floor((rowHeight - calculatedHeight) / 2);

const meta = {
  // ... other properties
  calculatedHeight,  // Frozen at creation
  calculatedY        // Frozen at creation
};

// In renderAggregatedBars - use pre-calculated values:
const h = bar.calculatedHeight;  // No recalculation!
const y = bar.calculatedY;        // No recalculation!
```

### 3. Missing Visual Gap Between Blocks ✅
**Problem**: Adjacent tick blocks were drawn directly next to each other with no visual separation, making it difficult to distinguish individual time buckets.

**Solution**: 
- Added a 1px gap on each side of each block (2px total gap between adjacent blocks)
- Applied gap to both the main horizontal bar and the vertical caps
- Gap is subtle but clearly separates one time bucket from the next

**Changes**:
```typescript
// In renderAggregatedBars function:
const gapSize = 1;

// Main horizontal bar (reduced by gap on each side)
draw.rect(worldX + gapSize, y, barW - (gapSize * 2), h);

// Left cap (after gap)
draw.rect(worldX + gapSize, y - 2, capWidth, h + 4);

// Right cap (before gap)
draw.rect(worldX + barW - capWidth - gapSize, y - 2, capWidth, h + 4);
```

## Visual Comparison

### Before:
```
Issues:
- Continuous scrolling (even without data)
- Blocks touching (no gaps)
- Blocks growing/shrinking as median changes
- Visual instability

┌─────────────────────────────────────────┐
│████████████████████████████████████████ │ ← Blocks changing size
│                                         │    Blocks touching
│                                         │    Scrolls continuously
└─────────────────────────────────────────┘
```

### After:
```
Improvements:
- Smart scrolling (only when needed)
- Visual gaps between blocks
- Blocks frozen at creation (stable appearance)
- Only position changes (smooth scrolling)

┌─────────────────────────────────────────┐
│▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌│ ← Stable size
│                                         │    Clear gaps
│                                         │    Smart scrolling
└─────────────────────────────────────────┘
```

## Performance Impact

### Before:
- Continuous scrolling: 60 FPS × scroll calculations
- Height recalculation: Every bar, every frame (60 FPS × bar count)
- Visual instability: Bars growing/shrinking constantly
- Visual lag when many bars are visible
- Data scrolls out of view prematurely

### After:
- Smart scrolling: Only when newest data approaches edge
- Height calculation: Once per bar at creation time
- Visual stability: Bars frozen after creation
- Improved frame time and responsiveness
- Data stays in view longer
- Predictable, stable appearance

## Files Modified

1. **packages/frontend/src/tealstreet-iterator/TradeMonitor.tsx**
   - Added `lastDataUpdateRef` tracking (line 92)
   - Updated `VisualizationRow` interface (removed animation properties)
   - Modified `renderAggregatedBars` to add gaps between blocks
   - Updated ticker loop to implement conditional scrolling
   - Removed animation logic from ticker loop
   - Updated `handleAggregatedBar` to set lastDataUpdateRef and remove animation properties
   - Updated `initializeRows` to remove targetMaxVol initialization

## Testing Recommendations

1. **Verify scrolling behavior**:
   - Start the visualization with no data
   - Confirm viewport does NOT scroll
   - Add data slowly (e.g., 1 bar per 2 seconds)
   - Confirm viewport does NOT scroll until the newest bar approaches the left edge (< 50px)
   - Add data rapidly (e.g., multiple bars per second)
   - Confirm viewport scrolls smoothly to keep newest data visible
   - Stop data and confirm scrolling stops immediately

2. **Verify visual stability**:
   - Observe existing bars as new data arrives
   - Confirm bars do NOT change height/thickness after creation
   - Verify only horizontal position changes (scrolling)
   - Check that median changes only affect new bars, not existing ones

3. **Verify performance**:
   - Monitor frame time with many visible bars
   - Confirm no visual lag or stuttering
   - Check that blocks render immediately at correct size
   - Verify smooth, stable appearance

4. **Verify visual gaps**:
   - Zoom in on the canvas
   - Confirm 2px gap between adjacent blocks
   - Verify gaps are visible on both horizontal bar and vertical caps
   - Ensure blocks are clearly distinguishable

## Configuration

The left edge buffer can be adjusted to control when scrolling starts:
```typescript
// In ticker loop (line ~715)
const leftEdgeBuffer = 50; // Adjust buffer as needed
```

Recommended values:
- 0px: Scroll only when data is at the very edge (may clip briefly)
- 50px: Balanced - starts scrolling before data reaches edge (current setting)
- 100px: More aggressive - scrolls earlier to keep more buffer space

The gap size can also be adjusted:
```typescript
// In renderAggregatedBars (line ~426)
const gapSize = 1; // Adjust for wider/narrower gaps
```

Recommended values:
- 0.5px: Minimal gap
- 1px: Subtle but clear (current setting)
- 2px: More pronounced separation

