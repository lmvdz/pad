# TradeMonitor Visual Fixes - Detailed Diagrams

## Fix 1: Viewport Scrolling Issue

### Problem Visualization
```
Time: 0s - Data arrives, scrolling starts
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
└─────────────────────────────────────────┘

Time: 2s - No new data, but viewport keeps scrolling
┌─────────────────────────────────────────┐
│                                    [OLD]│
│                 ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌│ ← Data scrolled out of view!
└─────────────────────────────────────────┘
```

### Solution Visualization
```
Scenario 1: Slow data arrival (plenty of room on left)
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
└─────────────────────────────────────────┘
New bar arrives → barLeftX = 200px > 50px buffer
→ shouldScroll = false (no scrolling needed)

Scenario 2: Rapid data arrival (newest bar approaching edge)
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌▌█▌│
└─────────────────────────────────────────┘
New bar arrives → barLeftX = 30px < 50px buffer
→ shouldScroll = true (scroll to keep data visible!)

Scenario 3: No new data
┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
└─────────────────────────────────────────┘
No new bars → hasNewData = false
→ shouldScroll = false (viewport stays stable)
```

### Code Flow
```
┌─────────────────────────────────────────────────────────┐
│ handleAggregatedBar()                                   │
│   - New bar arrives                                     │
│   - row.bars.push(meta)                                 │
│   - needsRedrawRef.current = true                       │
└─────────────────────────────────────────────────────────┘
                          ↓
┌─────────────────────────────────────────────────────────┐
│ ticker.add() - Every frame (~60 FPS)                    │
│   1. Check if new data: currentBarCount > previousCount │
│   2. If new data:                                       │
│      - Find newest bar (max endTime)                    │
│      - Calculate barLeftX in screen space               │
│      - shouldScroll = barLeftX < 50px buffer            │
│      - if (shouldScroll) { scroll viewport }            │
│   3. If no new data: no scrolling                       │
└─────────────────────────────────────────────────────────┘
```

## Fix 2: Block Thickness Animation Lag

### Problem Visualization
```
Frame 1: New bar arrives (animProgress = 0)
┌─────────────────────────────────────────┐
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌ │ ← Thin (0% height)
└─────────────────────────────────────────┘

Frame 2-20: Bar animates to full height
┌─────────────────────────────────────────┐
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│ ← Growing...
└─────────────────────────────────────────┘
animProgress += 0.05 per frame (20 frames to complete)

Problem: 
- Recalculates height every frame
- Triggers redraw every frame
- Causes visual lag with many bars
```

### Solution Visualization
```
Frame 1: New bar arrives
┌─────────────────────────────────────────┐
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│ ← Full height immediately
└─────────────────────────────────────────┘

No animation:
- Height calculated once
- Rendered immediately
- No per-frame updates
- Better performance
```

### Removed Code
```typescript
// REMOVED: Animation progress tracking
for (const bar of row.bars) {
  if (bar.animProgress != null && bar.animProgress < 1) {
    bar.animProgress = Math.min(1, bar.animProgress + 0.05); // ❌ Removed
  }
}

// REMOVED: Smooth volume scaling
if ((row.targetMaxVol || 0) > row.maxVol) {
  row.maxVol = Math.min(row.targetMaxVol!, row.maxVol * 1.05); // ❌ Removed
  needsRedrawRef.current = true;
}

// REMOVED: Animation properties
const meta = {
  // ...
  animProgress: 0  // ❌ Removed
};
```

## Fix 3: Visual Gap Between Blocks

### Problem Visualization
```
No gaps - blocks touch each other:
┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐
│  ││  ││  ││  ││  ││  ││  ││  │
│  ││  ││  ││  ││  ││  ││  ││  │
└──┘└──┘└──┘└──┘└──┘└──┘└──┘└──┘
 ↑↑
 No gap - hard to distinguish individual blocks
```

### Solution Visualization
```
With 1px gaps on each side (2px total):
┌─┐  ┌─┐  ┌─┐  ┌─┐  ┌─┐  ┌─┐  ┌─┐  ┌─┐
│ │  │ │  │ │  │ │  │ │  │ │  │ │  │ │
│ │  │ │  │ │  │ │  │ │  │ │  │ │  │ │
└─┘  └─┘  └─┘  └─┘  └─┘  └─┘  └─┘  └─┘
   ↑↑
   2px gap - clearly separated blocks
```

### Detailed Block Structure
```
BEFORE (no gap):
worldX                    worldX + barW
  ↓                            ↓
  ┌────────────────────────────┐
  │                            │
  │    Main horizontal bar     │
  │                            │
  └────────────────────────────┘
  ↑                            ↑
Left cap                   Right cap
(2px wide)                 (2px wide)

AFTER (with 1px gap on each side):
worldX                    worldX + barW
  ↓                            ↓
  │┌──────────────────────────┐│
  ││                          ││
  ││  Main horizontal bar     ││
  ││                          ││
  │└──────────────────────────┘│
  ↑↑                          ↑↑
  Gap                         Gap
  (1px)                       (1px)
```

### Code Changes
```typescript
// BEFORE
draw.rect(worldX, y, barW, h);                           // Full width
draw.rect(worldX, y - 2, capWidth, h + 4);               // Left cap at edge
draw.rect(worldX + barW - capWidth, y - 2, capWidth, h + 4); // Right cap at edge

// AFTER
const gapSize = 1;
draw.rect(worldX + gapSize, y, barW - (gapSize * 2), h); // Reduced width
draw.rect(worldX + gapSize, y - 2, capWidth, h + 4);     // Left cap after gap
draw.rect(worldX + barW - capWidth - gapSize, y - 2, capWidth, h + 4); // Right cap before gap
```

## Combined Effect

### Before All Fixes
```
Issues:
1. Continuous scrolling (data scrolls out of view)
2. Animation lag (blocks grow slowly, causing stuttering)
3. No gaps (blocks blend together)

┌─────────────────────────────────────────┐
│                                    [OLD]│ ← Data scrolled away
│                 ████████████████████████│ ← Blocks touching
│                                         │    Animating slowly
└─────────────────────────────────────────┘
```

### After All Fixes
```
Improvements:
1. Conditional scrolling (data stays in view)
2. No animation (instant rendering, smooth performance)
3. Visual gaps (clear block separation)

┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│ ← Data visible
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│ ← Gaps between blocks
│                                         │    Instant rendering
└─────────────────────────────────────────┘
```

## Performance Comparison

### Before
```
Per Frame (60 FPS):
├─ Scroll calculation: Always
├─ Animation updates: 2 × number of bars
├─ Height recalculation: Every animated bar
├─ Redraw trigger: Every frame with animations
└─ Total: High CPU usage

Example with 60 bars:
- 60 FPS × 60 bars × 2 animations = 7,200 calculations/second
```

### After
```
Per Frame (60 FPS):
├─ Scroll calculation: Only when data arrives
├─ Animation updates: None
├─ Height recalculation: Only on new data
├─ Redraw trigger: Only when needed
└─ Total: Minimal CPU usage

Example with 60 bars:
- Only when new data arrives (e.g., 1/second)
- 1 calculation per new bar
```

## Testing Checklist

- [ ] Viewport stops scrolling when no new data arrives
- [ ] Viewport resumes scrolling within 200ms of new data
- [ ] Blocks render at full height immediately (no animation)
- [ ] No visual lag or stuttering with many bars
- [ ] 2px gap visible between adjacent blocks
- [ ] Gaps visible on both horizontal bar and vertical caps
- [ ] Individual time buckets clearly distinguishable
- [ ] Frame time improved (check performance monitor)
- [ ] Data stays visible in viewport longer

