# Visual Comparison: Before vs After

## Scrolling Direction

### BEFORE (Right-to-Left)
```
Time flows →

┌─────────────────────────────────────────┐
│                                    [OLD]│
│  ████  ████  ████  ████  ████  ████  ██│
│  ████  ████  ████  ████  ████  ████  ██│
│  ████  ████  ████  ████  ████  ████  ██│
│[NEW]                                    │
└─────────────────────────────────────────┘
  ↑                                       ↑
  New data appears here          Old data here
  (scrolls from right)           (disappears left)
```

### AFTER (Left-to-Right) ✅
```
Time flows →

┌─────────────────────────────────────────┐
│[NEW]                               [OLD]│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
│  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█│
│                                         │
└─────────────────────────────────────────┘
  ↑                                       ↑
  New data appears here          Old data disappears here
  (left edge, x=0)               (scrolls off right)
```

## Bar Visual Style

### BEFORE (Simple Rectangles)
```
Single bar:
┌──────────────┐
│              │  ← Simple rectangle
│              │
└──────────────┘

Multiple bars:
┌──┐┌──┐┌──┐┌──┐┌──┐
│  ││  ││  ││  ││  │
│  ││  ││  ││  ││  │
└──┘└──┘└──┘└──┘└──┘
```

### AFTER (Horizontal Bars with Vertical Caps) ✅
```
Single bar:
┌─┐
│ ├──────────────┬─┐
│ │              │ │  ← Horizontal bar with vertical caps
│ ├──────────────┴─┘
└─┘
 ↑                ↑
Left cap      Right cap

Multiple bars:
┌─┐    ┌─┐    ┌─┐    ┌─┐    ┌─┐
│ ├────┤ ├────┤ ├────┤ ├────┤ │
│ │    │ │    │ │    │ │    │ │
│ ├────┤ ├────┤ ├────┤ ├────┤ │
└─┘    └─┘    └─┘    └─┘    └─┘
```

## Dynamic Thickness

### BEFORE (Based on MaxVol)
```
All bars scaled to maximum volume in window:

Scenario: Max volume = 100 ticks

Bar with 100 ticks: ████████████ (100% height)
Bar with 50 ticks:  ██████       (50% height)
Bar with 25 ticks:  ███          (25% height)

Problem: When max volume changes, all bars rescale
```

### AFTER (Based on Median) ✅
```
All bars scaled to median volume for that symbol:

Scenario: Median = 50 ticks

Bar with 100 ticks: ████████████ (100% height, ratio=2.0, bright)
Bar with 70 ticks:  ████████     (70% height, ratio=1.4, bright)
Bar with 50 ticks:  ██████       (50% height, ratio=1.0, medium)
Bar with 30 ticks:  ███          (30% height, ratio=0.6, dim)
Bar with 25 ticks:  ██           (25% height, ratio=0.5, dim)

Benefit: Stable scaling, highlights deviations from normal
```

## Thickness Scaling Formula

### BEFORE
```typescript
height = (tickCount / maxVol) × availableHeight

Issues:
- Unstable when maxVol changes
- All bars rescale together
- Hard to identify anomalies
```

### AFTER ✅
```typescript
ratio = tickCount / medianTickCount
heightRatio = min(1.0, max(0.1, ratio × 0.5))
height = heightRatio × availableHeight

Benefits:
- Stable scaling (median changes slowly)
- Easy to spot high/low activity
- Independent per symbol
```

## Alpha (Opacity) Mapping

### BEFORE
```
Based on ratioToMedian from server:
- ratio ≥ 1.4: alpha = 1.0 (bright)
- 0.6 < ratio < 1.4: alpha = 0.65 (medium)
- ratio ≤ 0.6: alpha = 0.22 (dim)
```

### AFTER ✅
```
Same as before (no change):
- ratio ≥ 1.4: alpha = 1.0 (bright) ← High activity
- 0.6 < ratio < 1.4: alpha = 0.65 (medium) ← Normal
- ratio ≤ 0.6: alpha = 0.22 (dim) ← Low activity

Visual effect:
Bright bars: ████████ (many ticks)
Medium bars: ▓▓▓▓▓▓▓▓ (normal ticks)
Dim bars:    ░░░░░░░░ (few ticks)
```

## Multi-Symbol Display

### BEFORE
```
6 category rows (All, Buy, Sell, Large Volume, etc.):

All:            ████████████████████████
Buy:            ████████████████████████
Sell:           ████████████████████████
Large Volume:   ████████████████████████
Aggressive Buy: ████████████████████████
Aggressive Sell:████████████████████████
```

### AFTER ✅
```
One row per selected symbol:

BTCUSDT:  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌
ETHUSDT:  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌
BNBUSDT:  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌
ADAUSDT:  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌
SOLUSDT:  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌  ▌█▌

Each symbol has independent median calculation
```

## Coordinate System

### BEFORE (Right-to-Left)
```
World Space:
worldOriginMsRef = oldest time
worldX = (barEndTime - worldOrigin) × pxPerMs
→ Newer bars have larger worldX (right side)

Camera Movement:
barsGraphics.x -= scrollSpeed
→ Camera moves left, bars appear to move left

Screen Space:
Left edge (x=0): OLD data
Right edge (x=width): NEW data
```

### AFTER (Left-to-Right) ✅
```
World Space:
worldOriginMsRef = newest time (Date.now())
worldX = (worldOrigin - barEndTime) × pxPerMs
→ Newer bars have smaller worldX (left side)

Camera Movement:
barsGraphics.x += scrollSpeed
→ Camera moves right, bars appear to move right

Screen Space:
Left edge (x=0): NEW data
Right edge (x=width): OLD data
```

## Culling Logic

### BEFORE
```typescript
// Remove bars that scrolled off LEFT edge
const barRightX = ((bar.endTime - worldOrigin) × px) + camera.x
if (barRightX > -100) {
  // Keep (still visible or in buffer)
} else {
  // Remove (off-screen to the left)
}
```

### AFTER ✅
```typescript
// Remove bars that scrolled off RIGHT edge
const barLeftX = ((worldOrigin - bar.endTime) × px) + camera.x
if (barLeftX < width + 100) {
  // Keep (still visible or in buffer)
} else {
  // Remove (off-screen to the right)
}
```

## Visual Indicators

### BEFORE
```
Performance indicator only:
┌─────────────────────────────────────────┐
│                                         │
│                                         │
│                                         │
│                              ✓ 12.3ms  │
└─────────────────────────────────────────┘
```

### AFTER ✅
```
Scrolling direction + performance:
┌─────────────────────────────────────────┐
│ NEW → OLD                               │
│                                         │
│                                         │
│                              ✓ 12.3ms  │
└─────────────────────────────────────────┘
```

## Time Window Options

### BEFORE
```
Options: 30s, 60s, 2m, 3m, 5m
Default: 60s
```

### AFTER ✅
```
Options: 5s, 10s, 15s, 30s, 45s, 60s
Default: 60s
Range: 5-60 seconds (as per requirements)
```

## Aggregation Interval Options

### BEFORE
```
Supported in backend: 100ms, 250ms, 500ms, 1s, 2s, 5s
Mapped in frontend: 1s, 5s, 10s, 30s
```

### AFTER ✅
```
Supported in backend: 100ms, 250ms, 500ms, 1s, 2s, 5s
Mapped in frontend: 100ms, 250ms, 500ms, 1s, 2s, 5s
Full alignment between backend and frontend
```

## Summary of Changes

| Aspect | Before | After |
|--------|--------|-------|
| **Scrolling Direction** | Right → Left | Left → Right ✅ |
| **New Data Position** | Right edge | Left edge ✅ |
| **Old Data Position** | Left edge | Right edge ✅ |
| **Bar Style** | Simple rectangle | Horizontal + vertical caps ✅ |
| **Thickness Basis** | MaxVol | Median ✅ |
| **Thickness Stability** | Unstable | Stable ✅ |
| **Row Type** | 6 categories | Per symbol ✅ |
| **Median Calculation** | None | 60-bar rolling window ✅ |
| **Time Window Range** | 30s-5m | 5s-60s ✅ |
| **Interval Mapping** | Partial | Complete ✅ |
| **Visual Indicators** | Performance only | Direction + Performance ✅ |

## Expected Visual Result

```
┌──────────────────────────────────────────────────────────┐
│ NEW → OLD                                     ✓ 12.3ms  │
├──────────────────────────────────────────────────────────┤
│ BTCUSDT                                                  │
│ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█│
├──────────────────────────────────────────────────────────┤
│ ETHUSDT                                                  │
│ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█│
├──────────────────────────────────────────────────────────┤
│ BNBUSDT                                                  │
│ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█▌ ▌█│
└──────────────────────────────────────────────────────────┘
  ↑                                                        ↑
  New bars appear here                    Old bars disappear here
  (continuous left-to-right scrolling)
```

**Key Visual Features**:
1. Bars have vertical caps on both ends (▌█▌ shape)
2. Thickness varies based on trading activity
3. Bright bars = high activity, dim bars = low activity
4. Smooth continuous scrolling from left to right
5. Each symbol has its own row with independent scaling

