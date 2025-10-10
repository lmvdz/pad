# Visual Stability Fix - Immutable Bar Properties

## Problem Statement

The aggregated bar blocks in TradeMonitor were visually unstable - they would grow and shrink on every render cycle, creating a distracting and confusing user experience.

### Root Cause

The `renderAggregatedBars` function was recalculating bar height on every render based on the current `row.medianTickCount`:

```typescript
// BEFORE - Recalculated every render (60 FPS)
const renderAggregatedBars = React.useCallback(() => {
  rowsRef.current.forEach((row) => {
    const medianCount = row.medianTickCount || 1;  // ← Changes as new data arrives
    
    for (const bar of row.bars) {
      // Recalculate height every frame
      const ratio = bar.totalCount / medianCount;  // ← Ratio changes!
      const heightRatio = Math.min(1.0, Math.max(0.1, ratio * 0.5));
      const h = Math.max(2, heightRatio * barHAvail);  // ← Height changes!
      const y = Math.floor((rowHeight - h) / 2);  // ← Y position changes!
      
      // Draw with recalculated values
      draw.rect(worldX, y, barW, h);
    }
  });
}, [rowHeight]);
```

### Why This Caused Instability

1. **Median changes over time**: As new bars arrive, `row.medianTickCount` is recalculated from the rolling 60-bar history
2. **Existing bars affected**: When the median changes, ALL existing bars recalculate their height relative to the new median
3. **Visual instability**: A bar that was 50% height might become 40% or 60% height as the median shifts
4. **Constant recalculation**: This happens 60 times per second (every frame)

### Example Scenario

```
Time T=0: Median = 100 ticks
Bar A (100 ticks): ratio = 1.0 → height = 50% → 25px tall

Time T=5s: New data arrives, median changes to 120 ticks
Bar A (100 ticks): ratio = 0.83 → height = 41% → 20px tall  ← Bar shrunk!

Time T=10s: More data, median changes to 80 ticks
Bar A (100 ticks): ratio = 1.25 → height = 62% → 31px tall  ← Bar grew!
```

Bar A's tick count never changed (100), but its visual height kept changing as the median shifted.

## Solution: Immutable Visual Properties

Calculate visual properties **once** at bar creation time and freeze them.

### Implementation

#### 1. Extended Bar Metadata Interface

```typescript
interface VisualizationRow {
  bars: Array<{ 
    endTime: number; 
    volume: number; 
    totalCount: number; 
    buyCount: number; 
    sellCount: number; 
    interval: number; 
    color: number; 
    alpha: number;
    // Pre-calculated visual properties (immutable after creation)
    calculatedHeight: number;  // ← Frozen at creation
    calculatedY: number;        // ← Frozen at creation
  }>
}
```

#### 2. Calculate Once at Creation

```typescript
// In handleAggregatedBar - when new bar is created
const handleAggregatedBar = React.useCallback((bar) => {
  // ... existing code to update median ...
  
  // Calculate visual properties ONCE using current median
  const barHAvail = Math.max(2, rowHeight - 8);
  const medianCount = row.medianTickCount || 1;  // Current median at creation time
  const heightRatio = Math.min(1.0, Math.max(0.1, (totalCount / medianCount) * 0.5));
  const calculatedHeight = Math.max(2, heightRatio * barHAvail);
  const calculatedY = Math.floor((rowHeight - calculatedHeight) / 2);
  
  const meta = {
    // ... other properties ...
    calculatedHeight,  // Frozen forever
    calculatedY        // Frozen forever
  };
  row.bars.push(meta);
}, [colors, rowHeight]);
```

#### 3. Use Pre-Calculated Values in Rendering

```typescript
// In renderAggregatedBars - use stored values
const renderAggregatedBars = React.useCallback(() => {
  rowsRef.current.forEach((row) => {
    for (const bar of row.bars) {
      // Use pre-calculated values (no recalculation!)
      const h = bar.calculatedHeight;  // ← Immutable
      const y = bar.calculatedY;        // ← Immutable
      
      // Only position changes as bar scrolls
      const worldX = (worldOriginMsRef.current - bar.endTime) * pxPerMs;
      
      // Draw with frozen visual properties
      draw.rect(worldX, y, barW, h);
    }
  });
}, [rowHeight]);
```

## Visual Behavior

### Before Fix: Unstable

```
Frame 1 (median = 100):
┌─────────────────────────────────────────┐
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│ ← All bars medium height
└─────────────────────────────────────────┘

Frame 60 (median = 120, 1 second later):
┌─────────────────────────────────────────┐
│  ▌▌  ▌▌  ▌▌  ▌▌  ▌▌  ▌▌  ▌▌  ▌█│ ← Old bars shrunk!
└─────────────────────────────────────────┘

Frame 120 (median = 80, 2 seconds later):
┌─────────────────────────────────────────┐
│  ▌██▌ ▌██▌ ▌██▌ ▌██▌ ▌██▌ ▌██▌ ▌██▌ ▌█│ ← Old bars grew!
└─────────────────────────────────────────┘
```

### After Fix: Stable

```
Frame 1 (median = 100):
┌─────────────────────────────────────────┐
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│ ← Bars created at medium height
└─────────────────────────────────────────┘

Frame 60 (median = 120, 1 second later):
┌─────────────────────────────────────────┐
│ ▌█▌ ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌ │ ← Old bars unchanged!
└─────────────────────────────────────────┘    New bar smaller (based on new median)

Frame 120 (median = 80, 2 seconds later):
┌─────────────────────────────────────────┐
│▌██▌▌█▌ ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│ ← Old bars unchanged!
└─────────────────────────────────────────┘    New bar taller (based on new median)
```

## Key Principles

### 1. Calculate Once
Visual properties are calculated exactly once when the bar is created, using the median value at that moment in time.

### 2. Freeze Forever
Once calculated, these properties never change. They are immutable.

### 3. Only Position Changes
As the bar scrolls across the screen, only its X position changes. Height, Y position, color, and alpha remain constant.

### 4. New Bars Reflect Current State
Each new bar is calculated using the current median, so it reflects the current baseline. This creates a visual history of how activity levels have changed over time.

## Benefits

### 1. Visual Stability
Users can track individual bars as they scroll across the screen without them morphing in size.

### 2. Performance
No recalculation needed during rendering - just use stored values. Reduces CPU usage significantly.

### 3. Historical Context
The visualization becomes a true historical record. A tall bar from 30 seconds ago shows that activity was high *relative to the median at that time*.

### 4. Predictable Behavior
Users can understand what they're seeing. A bar's appearance is determined by the data it represents, not by what happens later.

## Performance Impact

### Before: Recalculation Every Frame

```
Per frame (60 FPS):
- For each row (e.g., 5 rows)
  - For each bar (e.g., 60 bars)
    - Calculate ratio: 1 division
    - Calculate heightRatio: 2 comparisons, 1 multiplication
    - Calculate height: 1 comparison, 1 multiplication
    - Calculate Y: 1 subtraction, 1 division, 1 floor

Total: 60 FPS × 5 rows × 60 bars × 6 operations = 108,000 operations/second
```

### After: Use Pre-Calculated Values

```
Per frame (60 FPS):
- For each row (e.g., 5 rows)
  - For each bar (e.g., 60 bars)
    - Read calculatedHeight: 1 memory access
    - Read calculatedY: 1 memory access

Total: 60 FPS × 5 rows × 60 bars × 2 operations = 36,000 operations/second

Reduction: 67% fewer operations
```

### At Bar Creation (once per bar)

```
When new bar arrives:
- Calculate ratio: 1 division
- Calculate heightRatio: 2 comparisons, 1 multiplication
- Calculate height: 1 comparison, 1 multiplication
- Calculate Y: 1 subtraction, 1 division, 1 floor
- Store values: 2 memory writes

Total: ~10 operations per new bar (happens once)
```

## Edge Cases Handled

### 1. Row Height Changes
If `rowHeight` changes (e.g., window resize), existing bars keep their calculated values. New bars will use the new row height. This is acceptable because:
- Window resizes are rare
- The visualization will naturally update as old bars scroll off and new bars appear
- Immediate recalculation would defeat the purpose of visual stability

### 2. Median Initialization
The median is initialized to 1 to avoid division by zero. The first few bars may have unusual heights until the median stabilizes, but this is expected behavior.

### 3. Empty History
If `row.tickCountHistory` is empty, the median defaults to 1, ensuring calculations always work.

## Testing Scenarios

### Test 1: Stable Median
1. Send bars with consistent tick counts (e.g., 100 ticks each)
2. Observe that all bars have the same height
3. Verify bars don't change height as they scroll

### Test 2: Changing Median
1. Send bars with increasing tick counts (50, 100, 150, 200...)
2. Observe that early bars are tall (relative to low median)
3. Observe that later bars are shorter (relative to high median)
4. Verify early bars don't shrink as median increases

### Test 3: Spike Detection
1. Send normal bars (100 ticks each)
2. Send one spike bar (500 ticks)
3. Observe spike bar is very tall
4. Send more normal bars (100 ticks each)
5. Verify spike bar stays tall as it scrolls
6. Verify new normal bars are shorter (median increased)

## Summary

The visual stability fix ensures that:
1. ✅ Bars are calculated once at creation
2. ✅ Visual properties are immutable
3. ✅ Only position changes during scrolling
4. ✅ Performance is improved (67% fewer operations)
5. ✅ User experience is predictable and stable
6. ✅ Historical context is preserved

This creates a professional, stable visualization that users can trust and understand.

