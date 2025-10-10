import * as React from 'react';
import * as PIXI from 'pixi.js';
import { TickDataProcessor } from './TickDataProcessor';
import type { TickData, TickFilter, ProcessedMarkPriceData } from './TickDataProcessor';

interface TradeMonitorProps {
  width: number;
  height: number;
  // Deprecated: single-symbol mode; multi-symbol rows are preferred
  symbol?: string;
  // Symbols to render as rows (each row shows ALL ticks for that symbol)
  symbols?: string[];
  onTickData?: (data: ProcessedMarkPriceData) => void;
  debug?: boolean;
  // Use pre-aggregated bars from server (recommended)
  useServerAggregation?: boolean;
  // If using server aggregation, pass the interval (ms) to sync bar width
  aggregationIntervalMs?: number;
  // External time window control (ms). Default 60s if not provided
  timeWindowMs?: number;
}

interface VisualizationRow {
  id: string;
  name: string;
  filter: TickFilter;
  container: PIXI.Container;
  graphics: PIXI.Graphics; // reserved (ticks/aux)
  enabled: boolean;
  tickContainer?: PIXI.ParticleContainer; // sprites for ticks
  // Smooth-scroll bars layer (static geometry; camera scrolls)
  barsGraphics: PIXI.Graphics;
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
    calculatedHeight: number;
    calculatedY: number;
  }>
  maxVol: number;
  // Rolling median calculation for dynamic thickness
  tickCountHistory: number[]; // circular buffer of recent tick counts
  medianTickCount: number;
  // Batching optimization: track last rendered bar count to avoid full redraws
  lastRenderedBarCount: number;
}

export type TradeMonitorRef = {
    addTickData: (data: ProcessedMarkPriceData) => void;
    addAggregatedBar: (bar: any) => void;
};

export const TradeMonitor = React.forwardRef<TradeMonitorRef, TradeMonitorProps>(({
  width,
  height,
  symbol = 'BTCUSDT',
  symbols,
  onTickData,
  debug = true,
  useServerAggregation = true,
  aggregationIntervalMs: aggregationIntervalMsProp,
  timeWindowMs: timeWindowMsProp
}: TradeMonitorProps, ref) => {
  const debugRef = React.useRef<boolean>(debug);
  React.useEffect(() => { debugRef.current = debug; }, [debug]);
  React.useEffect(() => {
    if (debugRef.current) console.log('🎯 TradeMonitor mounted with props:', { width, height, symbol, symbols });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const appRef = React.useRef<PIXI.Application | null>(null);
  const processorRef = React.useRef<TickDataProcessor>(new TickDataProcessor());
  const tickerRef = React.useRef<PIXI.Ticker | null>(null);
  const rowsRef = React.useRef<VisualizationRow[]>([]);
  const [isPixiInitialized, setIsPixiInitialized] = React.useState(false);
  const [pixiRestartKey, setPixiRestartKey] = React.useState(0);
  const waitingForRestoreRef = React.useRef(false);
  const initTimeoutRef = React.useRef<number | null>(null);
  const isPixiInitializedRef = React.useRef(false);
  React.useEffect(() => { isPixiInitializedRef.current = isPixiInitialized; }, [isPixiInitialized]);
  const initScheduledRef = React.useRef(false);

  // Server-aggregated bars buffer: symbol -> bars (simplified payload)
  const aggregatedBarsRef = React.useRef<Record<string, Array<{ symbol: string; interval: string; ts_bucket: number; count: number; ratioToMedian?: number; baselineWindowMs?: number; sampleSize?: number }>>>({});
  const tickPoolRef = React.useRef<PIXI.Sprite[]>([]);
  const activeTicksRef = React.useRef<Map<string, PIXI.Sprite>>(new Map());
  const gridContainerRef = React.useRef<PIXI.Container | null>(null);


  const frameCountRef = React.useRef<number>(0);
  const cameraInitializedRef = React.useRef<boolean>(false);

  // World origin to keep coordinates small (avoids float precision issues)
  const worldOriginMsRef = React.useRef<number>(0);

  // Track the count of bars per row to detect when new data is appended
  const previousBarCountsRef = React.useRef<Map<string, number>>(new Map());

	  // Redraw scheduling: render only when new data arrives (for aggregated mode)
	  const needsRedrawRef = React.useRef<boolean>(true);

  // Callback ref to robustly detect when the canvas is actually attached and sized
  const bindCanvasRef = React.useCallback((node: HTMLCanvasElement | null) => {
    if (!node) return;
    canvasRef.current = node;
    let tries = 0;
    const maxTries = 20;
    const checkAttached = () => {
      const attached = node.isConnected;
      const sized = (node.offsetWidth ?? 0) > 0 && (node.offsetHeight ?? 0) > 0;
      if (attached && sized) {
        if (appRef.current || isPixiInitializedRef.current) {
          if (debugRef.current) console.log('Canvas attached and sized; Pixi already initialized; skipping re-init');
          return;
        }
        if (initScheduledRef.current) {
          // Avoid repeated scheduling/log spam while we already scheduled an init
          return;
        }
        initScheduledRef.current = true;
        if (debugRef.current) console.log('Canvas attached and sized; scheduling Pixi init');
        if (initTimeoutRef.current) window.clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = window.setTimeout(() => {
          if (!waitingForRestoreRef.current) setPixiRestartKey((k) => k + 1);
        }, 0);
        return;
      }
      if (tries++ < maxTries) {
        window.requestAnimationFrame(checkAttached);
      } else {
        if (debugRef.current) console.warn('Canvas still not attached/sized after waiting; init will retry later');
      }
    };
    window.requestAnimationFrame(checkAttached);
  }, []);

  // Performance monitoring
  const performanceRef = React.useRef({
    frameTime: 0,
    tickCount: 0,
    poolSize: 0,
    activeCount: 0,
    barsDrawn: 0
  });

  // Configuration: time window controlled by parent (default 60s)
  const timeWindowMs = React.useMemo(() => timeWindowMsProp ?? 60000, [timeWindowMsProp]);
  const timeWindowMsRef = React.useRef(timeWindowMs);
  React.useEffect(() => { timeWindowMsRef.current = timeWindowMs; }, [timeWindowMs]);

  // Pixels per ms for smooth scroll (updated on resize/timeWindow change)
  const pxPerMsRef = React.useRef<number>(width / Math.max(1, timeWindowMs));
  React.useEffect(() => {
    pxPerMsRef.current = width / Math.max(1, timeWindowMs);
  }, [width, timeWindowMs]);
  // Re-align camera on resize/timeWindow change
  React.useEffect(() => { cameraInitializedRef.current = false; }, [width, timeWindowMs]);

  const symbolsList = React.useMemo(() => (Array.isArray(symbols) && symbols.length ? symbols : (symbol ? [symbol] : ['BTCUSDT'])), [symbols, symbol]);
  const rowHeight = Math.max(18, Math.floor(height / Math.max(1, symbolsList.length)));

  // Enhanced TealStreet color scheme
  const colors = {
    buy: 0x52c41a,      // TealStreet green
    sell: 0xff4d4f,     // TealStreet red
    neutral: 0x8c8c8c,  // Neutral gray
    grid: 0x262626,     // Dark grid
    gridMajor: 0x404040, // Major grid lines
    text: 0xffffff,     // White text
    textSecondary: 0xbfbfbf, // Secondary text
    background: 0x0f0f0f, // Very dark background
    rowBorder: 0x1f1f1f, // Row separators
    accent: 0x1890ff    // TealStreet blue accent
  };

  // Aggregation settings and legend state
  const [useAggregated, setUseAggregated] = React.useState(!!useServerAggregation);
  const [aggregationIntervalMs, setAggregationIntervalMs] = React.useState(1000);
  React.useEffect(() => {
    if (typeof aggregationIntervalMsProp === 'number' && aggregationIntervalMsProp > 0) {
      setAggregationIntervalMs(aggregationIntervalMsProp);
    }
  }, [aggregationIntervalMsProp]);
  // Sync aggregated mode with prop to honor caller preference
  React.useEffect(() => { setUseAggregated(!!useServerAggregation); }, [useServerAggregation]);
  const legendRef = React.useRef({ tickRate: 0, trend: 'neutral', buyRatio: 0, volume: 0 });
  // Refs to read latest values inside ticker
  const useAggregatedRef = React.useRef(useAggregated);
  React.useEffect(() => { useAggregatedRef.current = useAggregated; }, [useAggregated]);
  const aggregationIntervalMsRef = React.useRef(aggregationIntervalMs);
  React.useEffect(() => { aggregationIntervalMsRef.current = aggregationIntervalMs; }, [aggregationIntervalMs]);



  // Initialize visualization rows: one row per selected symbol
  const initializeRows = React.useCallback(() => {
    const rows: VisualizationRow[] = symbolsList.map((sym) => {
      const container = new PIXI.Container();
      (container as any).cullable = true;

      const tickContainer = new (PIXI as any).ParticleContainer(5000, { position: true, alpha: true, scale: true, tint: true });
      (tickContainer as any).cullable = true;

      const barsGraphics = new PIXI.Graphics();
      (barsGraphics as any).cullable = true;
      (barsGraphics as any).label = 'bars';

      const graphics = new PIXI.Graphics();
      (graphics as any).cullable = true;
      container.addChild(tickContainer);
      container.addChild(barsGraphics);
      container.addChild(graphics);
      return {
        id: sym,
        name: sym,
        filter: { type: 'all', symbol: sym },
        container,
        graphics,
        enabled: true,
        tickContainer,
        barsGraphics,
        bars: [],
        maxVol: 1,
        tickCountHistory: [],
        medianTickCount: 1,
        lastRenderedBarCount: 0
      };
    });

    rows.forEach((row, index) => {
      row.container.y = index * rowHeight;
      if (appRef.current && appRef.current.renderer) {
        appRef.current.stage.addChild(row.container);
      }
    });

    rowsRef.current = rows;
  }, [symbolsList, rowHeight]);

  // Enhanced object pooling for Sprites (ticks)
  const getPooledSprite = React.useCallback((): PIXI.Sprite => {
    let sprite = tickPoolRef.current.pop();
    if (!sprite) {
      sprite = new PIXI.Sprite(PIXI.Texture.WHITE);
    }
    // Reset defaults
    sprite.alpha = 1;
    sprite.visible = true;
    sprite.tint = 0xffffff;
    sprite.rotation = 0;
    return sprite;
  }, []);

  const returnToPool = React.useCallback((sprite: PIXI.Sprite): void => {
    try {
      // Safety: ensure it's detached
      if (sprite.parent) {
        sprite.parent.removeChild(sprite);
      }
      sprite.alpha = 1;
      sprite.visible = true;
      // Limit pool size
      if (tickPoolRef.current.length < 2000) {
        tickPoolRef.current.push(sprite);
      } else {
        sprite.destroy();
      }
    } catch (e) {
      try { sprite.destroy(); } catch {}
    }
  }, []);

  // Create tick sprite with optimizations (used with ParticleContainer)
  const createTickSprite = React.useCallback((tick: TickData): PIXI.Sprite => {
    const sprite = getPooledSprite();

    // Set color based on tick type
    let color = colors.neutral;
    if (tick.type === 'buy') color = colors.buy;
    else if (tick.type === 'sell') color = colors.sell;

    // Tick visual as vertical rectangle (1-2 px width)
    const lineHeight = Math.min(rowHeight * 0.8, Math.max(10, (tick.volume || 0) * 1000));
    const lineWidth = tick.isAggressive ? 2 : 1;

    sprite.tint = color;
    sprite.width = lineWidth;
    sprite.height = lineHeight;
    sprite.x = 0; // set later
    sprite.y = (rowHeight - lineHeight) / 2;

    return sprite;
  }, [rowHeight, colors, getPooledSprite]);

  // Optimized tick position updates with efficient culling
  const updateTickPositions = React.useCallback(() => {
    const currentTime = Date.now();
    const toRemove: string[] = [];

    // Batch position updates for better performance
    activeTicksRef.current.forEach((graphics, tickId) => {
      try {
        // Parse tick timestamp from ID (format: timestamp_rowIndex_random)
        const tickTimestamp = parseInt(tickId.split('_')[0]);
        const timeOffset = currentTime - tickTimestamp;
        const xPosition = width - (timeOffset / timeWindowMs) * width;

        if (xPosition < -20) {
          // Mark for removal (off-screen with buffer)
          toRemove.push(tickId);
        } else {
          // Update position
          graphics.x = xPosition;

          // Fade out ticks as they approach the edge
          if (xPosition < 50) {
            graphics.alpha = Math.max(0.1, xPosition / 50);
          } else {
            graphics.alpha = 1;
          }
        }
      } catch (error) {
        // Invalid tick ID, mark for removal
        toRemove.push(tickId);
      }
    });

    // Batch remove off-screen ticks
    toRemove.forEach(tickId => {
      const graphics = activeTicksRef.current.get(tickId);
      if (graphics) {
        graphics.parent?.removeChild(graphics);
        returnToPool(graphics);
        activeTicksRef.current.delete(tickId);
      }
    });

    // Update performance stats
    performanceRef.current.activeCount = activeTicksRef.current.size;
    performanceRef.current.poolSize = tickPoolRef.current.length;
  }, [width, timeWindowMs, returnToPool]);

  // Optimized rendering with batching, spatial culling, and ParticleContainer
  const renderTicks = React.useCallback(() => {
    const currentTime = Date.now();
    const maxTicksPerFrame = 50; // Limit new tick creations per frame
    let ticksAdded = 0;

    rowsRef.current.forEach((row, rowIndex) => {
      if (!row.enabled || ticksAdded >= maxTicksPerFrame) return;

      const sym = (row.filter as any)?.symbol;
      const start = currentTime - timeWindowMs - 1000; // 1s buffer
      const end = currentTime + 250; // small forward buffer

      // Spatial/time window query first, then apply filter type
      const windowTicks = processorRef.current.getTicksInTimeRange(start, end, sym);

      // Approximate dynamic threshold for large_volume using window sample
      let volumeThreshold = 0;
      if (row.filter.type === 'large_volume') {
        const vols = windowTicks.map(t => t.volume || 0).filter(v => v > 0).sort((a, b) => a - b);
        if (vols.length > 0) volumeThreshold = vols[Math.floor(vols.length * 0.75)] || 0;
      }

      const filteredTicks = windowTicks.filter(tick => {
        switch (row.filter.type) {
          case 'all': return true;
          case 'buy': return tick.type === 'buy';
          case 'sell': return tick.type === 'sell';
          case 'large_volume': return (tick.volume || 0) > volumeThreshold;
          case 'aggressive_buy': return tick.type === 'buy' && tick.isAggressive;
          case 'aggressive_sell': return tick.type === 'sell' && tick.isAggressive;
          default: return true;
        }
      });

      for (const tick of filteredTicks) {
        if (ticksAdded >= maxTicksPerFrame) break;

        const tickKey = `${tick.timestamp}_${rowIndex}_${tick.id.slice(-6)}`;
        if (activeTicksRef.current.has(tickKey)) continue;

        const timeOffset = currentTime - tick.timestamp;
        const xPosition = width - (timeOffset / timeWindowMs) * width;

        // Only create sprites for visible ticks
        if (xPosition >= -20 && xPosition <= width + 20) {
          const sprite = createTickSprite(tick);
          sprite.x = xPosition;
          // y already set in create
          if (row.tickContainer) row.tickContainer.addChild(sprite);
          else row.container.addChild(sprite);
          activeTicksRef.current.set(tickKey, sprite);
          ticksAdded++;
        }
      }
    });

    performanceRef.current.tickCount = ticksAdded;
  }, [createTickSprite, width, timeWindowMs]);


  // Helper function to draw a single bar with gaps and caps
  const drawBar = React.useCallback((draw: PIXI.Graphics, bar: VisualizationRow['bars'][0], pxPerMs: number) => {
    const barW = bar.interval * pxPerMs;
    // REVERSED: world coordinates now go from right (old) to left (new)
    // worldOriginMsRef represents the "newest" time at x=0 (left edge)
    const worldX = (worldOriginMsRef.current - bar.endTime) * pxPerMs; // right edge in world space

    // Use pre-calculated visual properties (immutable after bar creation)
    const h = bar.calculatedHeight;
    const y = bar.calculatedY;

    // Add small gap between blocks for visual separation (1px on each side = 2px total gap)
    const gapSize = 1;
    const capWidth = 2; // Width of vertical caps

    // Main horizontal bar (reduced by gap on each side)
    draw.rect(worldX + gapSize, y, barW - (gapSize * 2), h);
    draw.fill({ color: bar.color, alpha: bar.alpha });

    // Left cap (vertical bar at left edge, after gap)
    draw.rect(worldX + gapSize, y - 2, capWidth, h + 4);
    draw.fill({ color: bar.color, alpha: bar.alpha });

    // Right cap (vertical bar at right edge, before gap)
    draw.rect(worldX + barW - capWidth - gapSize, y - 2, capWidth, h + 4);
    draw.fill({ color: bar.color, alpha: bar.alpha });
  }, []);

  // Aggregated bar rendering: draw bars in world coordinates onto barsGraphics
  // New data appears on LEFT, scrolls to RIGHT (reversed from original)
  // Optimized: Only redraw when bars are added/removed, not every frame
  const renderAggregatedBars = React.useCallback(() => {
    const pxPerMs = pxPerMsRef.current;

    rowsRef.current.forEach((row) => {
      if (!row.enabled) return;

      const currentBarCount = row.bars.length;
      const lastRenderedCount = row.lastRenderedBarCount;

      // Optimization: Only redraw if bar count changed (bars added or culled)
      // This avoids full geometry rebuild every frame
      if (currentBarCount === lastRenderedCount) {
        return; // No change, skip redraw
      }

      const draw = row.barsGraphics;
      draw.clear();

      // Batch all bars into a single Graphics object
      // PixiJS v8 automatically batches these draw calls into a single GPU draw call
      for (const bar of row.bars) {
        drawBar(draw, bar, pxPerMs);
      }

      // Update the last rendered count
      row.lastRenderedBarCount = currentBarCount;
    });
  }, [drawBar]);

  // Keep latest render/update functions in refs for ticker
  const updateTickPositionsRef = React.useRef<() => void>(() => {});
  React.useEffect(() => { updateTickPositionsRef.current = updateTickPositions; }, [updateTickPositions]);
  const renderTicksRef = React.useRef<() => void>(() => {});
  React.useEffect(() => { renderTicksRef.current = renderTicks; }, [renderTicks]);
  const renderAggregatedBarsRef = React.useRef<() => void>(() => {});
  React.useEffect(() => { renderAggregatedBarsRef.current = renderAggregatedBars; }, [renderAggregatedBars]);


  // Enhanced grid drawing with TealStreet styling (container reused)
  const drawGrid = React.useCallback(() => {
    if (!appRef.current || !appRef.current.renderer) return;

    let grid = gridContainerRef.current;
    if (!grid) {
      grid = new PIXI.Container();
      grid.label = 'grid';
      gridContainerRef.current = grid;
      appRef.current.stage.addChildAt(grid, 0);
      // Ensure a primary graphics child exists
      const g = new PIXI.Graphics();
      grid.addChild(g);
    }

    // Primary graphics is child[0]
    const graphics = grid.children.find((c) => c instanceof PIXI.Graphics) as PIXI.Graphics;
    graphics.clear();

    // Background
    graphics.rect(0, 0, width, height).fill(colors.background);

    // Remove all children except the primary graphics; will recreate labels/indicators
    for (let i = grid.children.length - 1; i >= 0; i--) {
      const child = grid.children[i];
      if (child !== graphics) {
        grid.removeChild(child);
      }
    }

    // Vertical time grid: dashed lines every 5 seconds with labels at top
    const stepMs = 5000; // 5s
    const steps = Math.floor(timeWindowMs / stepMs);
    for (let i = 1; i <= steps; i++) {
      const x = Math.floor(width - (i * stepMs / timeWindowMs) * width) + 0.5;
      const dash = 6, gap = 6;
      graphics.setStrokeStyle({ width: 1, color: colors.gridMajor, alpha: 0.4 });
      for (let y = 0; y < height; y += (dash + gap)) {
        graphics.moveTo(x, y);
        graphics.lineTo(x, Math.min(height, y + dash));
        graphics.stroke();
      }
      const label = new PIXI.Text({
        text: `-${i * 5}s`,
        style: { fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif', fontSize: 10, fill: colors.textSecondary }
      });
      label.x = Math.max(0, Math.min(width - 24, x - 12));
      label.y = 2;
      grid.addChild(label);
    }

    // Horizontal row separators
    for (let i = 1; i < rowsRef.current.length; i++) {
      const y = i * rowHeight;
      graphics.setStrokeStyle({ width: 1, color: colors.rowBorder, alpha: 0.8 });
      graphics.moveTo(0, y);
      graphics.lineTo(width, y);
      graphics.stroke();
    }

    // Enhanced row labels with background
    rowsRef.current.forEach((row, index) => {
      const labelBg = new PIXI.Graphics();
      labelBg.roundRect(8, index * rowHeight + 6, 140, 22, 4).fill({ color: colors.background, alpha: 0.9 });
      grid.addChild(labelBg);

      const text = new PIXI.Text({
        text: row.name,
        style: { fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif', fontSize: 12, fill: colors.text, fontWeight: '600' }
      });
      text.x = 12;
      text.y = index * rowHeight + 10;
      grid.addChild(text);

      const indicator = new PIXI.Graphics();
      indicator.setStrokeStyle({ width: 2, color: colors.accent, alpha: 0.8 });
      indicator.moveTo(4, index * rowHeight + 17);
      indicator.lineTo(8, index * rowHeight + 17);
      indicator.stroke();
      grid.addChild(indicator);
    });
  }, [width, height, rowHeight, timeWindowMs, colors]);

  // Redraw grid when dimensions or time window change
  React.useEffect(() => {
    drawGrid();
  }, [drawGrid, timeWindowMs, width, height]);



  // Initialize PixiJS application - use useLayoutEffect to ensure DOM is ready
  React.useLayoutEffect(() => {
    if (!canvasRef.current) return;

    let app: PIXI.Application | null = null;
    let ticker: PIXI.Ticker | null = null;

    // Use a React-friendly approach that doesn't replace the canvas
    const initializePixi = async () => {
      try {
        // Prevent multiple initializations
        if (appRef.current || isPixiInitialized) {
          if (debugRef.current) console.log('PixiJS already initialized, skipping');
          return;
        }

        // Detailed canvas availability check (debug)
        if (debugRef.current) console.log('Canvas availability check:', {
          canvasRef: !!canvasRef.current,
          parentElement: !!canvasRef.current?.parentElement,
          isConnected: canvasRef.current?.isConnected,
          offsetWidth: canvasRef.current?.offsetWidth,
          offsetHeight: canvasRef.current?.offsetHeight
        });

        if (!canvasRef.current) {
          console.error('Canvas ref is null');
          setIsPixiInitialized(false);
          return;
        }

        if (!canvasRef.current.parentElement) {
          console.error('Canvas parent element is null');
          setIsPixiInitialized(false);
          return;
        }

        if (!canvasRef.current.isConnected) {
          console.error('Canvas is not connected to DOM');
          setIsPixiInitialized(false);
          return;
        }

        if (debugRef.current) console.log('Starting PixiJS initialization with existing canvas');

        // Create application and wait for it to be ready, using our existing canvas
        app = new PIXI.Application();

        // Initialize the application with our existing canvas
        await app.init({
          canvas: canvasRef.current,
          width,
          height,
          backgroundColor: colors.background,
          antialias: false,
          resolution: 1,
          autoDensity: true
        });

        // Renderer tuning for performance
        try { (app.renderer as any).roundPixels = true; } catch {}
        try { (app.renderer as any).useContextAlpha = false; } catch {}
        try { (app.ticker as any).maxFPS = 60; } catch {}


        // Debug: Log what we got from PixiJS after initialization
        if (debugRef.current) console.log('PixiJS Application initialized:', {
          app: !!app,
          stage: !!app?.stage,
          renderer: !!app?.renderer,
          canvas: !!app?.canvas,
          canvasMatches: app?.canvas === canvasRef.current
        });

        // Check if app was initialized successfully
        if (app && app.stage && app.renderer) {
          if (debugRef.current) console.log('PixiJS Application setup completed successfully');

          appRef.current = app;
          setIsPixiInitialized(true);
          initScheduledRef.current = false;

          // Add WebGL context loss handling
          const canvas = canvasRef.current;
          const handleContextLost = (event: Event) => {
            console.warn('WebGL context lost, preventing default');
            event.preventDefault();
            waitingForRestoreRef.current = true;
            setIsPixiInitialized(false);
            // Do NOT reinitialize until we get a restore event
          };

          const handleContextRestored = () => {
            if (debugRef.current) console.log('WebGL context restored');
            waitingForRestoreRef.current = false;
            setIsPixiInitialized(false);
            // Reinitialize on next tick
            setTimeout(() => setPixiRestartKey((k) => k + 1), 0);
          };

          canvas.addEventListener('webglcontextlost', handleContextLost);
          canvas.addEventListener('webglcontextrestored', handleContextRestored);

          // Store event handlers for cleanup
          (canvas as any)._pixiContextHandlers = {
            lost: handleContextLost,
            restored: handleContextRestored
          };

          // Initialize category rows and grid
          initializeRows();

          // Draw or update grid via reusable container
          drawGrid();

          // Start animation ticker (capped to 60fps)
          ticker = new PIXI.Ticker();
          try { (ticker as any).maxFPS = 60; } catch {}

          ticker.add(() => {
            const frameStart = performance.now();
            frameCountRef.current++;

            if (useAggregatedRef.current) {
              // Smooth continuous scroll: move camera a fixed amount per frame
              // REVERSED: new data on LEFT, scrolls to RIGHT
              const pxPerMs = pxPerMsRef.current;
              const scrollSpeed = pxPerMs * (1000 / 60); // px per frame at ~60fps

              // Initialize camera alignment once so "now" (newest) aligns with LEFT edge and set world origin
              if (!cameraInitializedRef.current) {
                const now = Date.now();
                worldOriginMsRef.current = now;
                // Camera starts at x=0 (left edge shows newest data)
                const camX = 0;
                for (const row of rowsRef.current) {
                  row.barsGraphics.x = camX;
                  // Initialize bar counts for each row
                  previousBarCountsRef.current.set(row.id, row.bars.length);
                }
                cameraInitializedRef.current = true;
              } else {
                const now = Date.now();

                for (const row of rowsRef.current) {
                  if (!row.enabled) continue;

                  // Smart scrolling: only scroll when new data has been appended AND
                  // the newest data (left edge) is in danger of being clipped from view
                  const previousBarCount = previousBarCountsRef.current.get(row.id) || 0;
                  const currentBarCount = row.bars.length;
                  const hasNewData = currentBarCount > previousBarCount;

                  if (hasNewData) {
                    // Update the tracked count
                    previousBarCountsRef.current.set(row.id, currentBarCount);

                    // Update world origin when new data arrives (not every frame)
                    // This keeps bar positions stable in world coordinates
                    worldOriginMsRef.current = now;

                    // Find the newest bar (most recent endTime)
                    let newestBar = row.bars[0];
                    for (const bar of row.bars) {
                      if (bar.endTime > newestBar.endTime) {
                        newestBar = bar;
                      }
                    }

                    // Calculate the leftmost position of the newest bar in screen space
                    // worldX is the right edge of the bar in world coordinates
                    const px = pxPerMs;
                    const worldX = (worldOriginMsRef.current - newestBar.endTime) * px;
                    const barLeftX = worldX + row.barsGraphics.x; // Left edge in screen space

                    // Only scroll if the newest bar's left edge is approaching or beyond the left viewport edge
                    // Use a small buffer (50px) to start scrolling before it's completely clipped
                    const leftEdgeBuffer = 50;
                    const shouldScroll = barLeftX < leftEdgeBuffer;

                    if (shouldScroll) {
                      // Move camera RIGHT (positive direction) to scroll old data off to the right
                      row.barsGraphics.x += scrollSpeed;
                    }
                  }

                  // Culling: remove bars that have fully scrolled off-screen to the RIGHT
                  const px = pxPerMs;
                  let firstVisibleIndex = 0;
                  for (let i = 0; i < row.bars.length; i++) {
                    const bar = row.bars[i];
                    // Calculate left edge position in screen space
                    const barLeftX = ((worldOriginMsRef.current - bar.endTime) * px) + row.barsGraphics.x;
                    // If bar's left edge is beyond right edge of screen (+ buffer), it's off-screen
                    if (barLeftX < width + 100) { // keep a small buffer
                      firstVisibleIndex = i;
                      break;
                    }
                  }
                  if (firstVisibleIndex > 0) {
                    row.bars.splice(0, firstVisibleIndex);
                    // Update bar count after culling
                    previousBarCountsRef.current.set(row.id, row.bars.length);
                    needsRedrawRef.current = true;
                  }
                }

                // Only redraw geometry when needed (new bars or culling)
                if (needsRedrawRef.current) {
                  needsRedrawRef.current = false;
                  renderAggregatedBarsRef.current();
                }
              }
            } else {
              // Raw tick mode: update positions and render
              updateTickPositionsRef.current();
              renderTicksRef.current();
            }
            if (appRef.current && appRef.current.render) {
              appRef.current.render();
            }

            // Performance monitoring (every 60 frames ~1s at 60fps)
            if (frameCountRef.current % 60 === 0) {
              performanceRef.current.frameTime = performance.now() - frameStart;
              try {
                const sym0 = symbolsList[0];
                const tickRate = processorRef.current.getTickRate(sym0, 1000);
                const trend = processorRef.current.getRecentTrend(aggregationIntervalMsRef.current, timeWindowMsRef.current, sym0);
                const allBuckets = processorRef.current.getAggregatedBucketsForFilter({ type: 'all', symbol: sym0 }, aggregationIntervalMsRef.current, timeWindowMsRef.current);
                const last = allBuckets[allBuckets.length - 1];
                const buyRatio = last && last.totalCount > 0 ? last.buyCount / last.totalCount : 0;
                const volume = last ? last.volume : 0;
                legendRef.current = { tickRate, trend, buyRatio, volume } as any;
              } catch {}
              if (debugRef.current) console.log('Performance:', {
                frameTime: performanceRef.current.frameTime.toFixed(2) + 'ms',
                activeTicks: performanceRef.current.activeCount,
                poolSize: performanceRef.current.poolSize,
                tickRate: processorRef.current.getTickRate()
              });
            }
          });
          ticker.start();
          tickerRef.current = ticker;
        } else {

          console.error('PixiJS Application initialized but stage/renderer not available');
          setIsPixiInitialized(false);
          app = null;
        }
      } catch (error) {
        console.error('Error creating PixiJS Application:', error);
        setIsPixiInitialized(false);
        initScheduledRef.current = false;
        app = null;
      }
    };

    // Bounded retry init with backoff to avoid storms but handle late DOM attachment
    let attempts = 0;
    const maxRetries = 12;
    const tryInitialize = () => {
      // If an app already exists, don't start another init loop
      if (appRef.current) {
        if (debugRef.current) console.log('Pixi app already exists; skipping init loop');
        return;
      }
      if (waitingForRestoreRef.current) {
        if (debugRef.current) console.log('Skipping Pixi init: waiting for GL context restore');
        return;
      }
      if (canvasRef.current && canvasRef.current.isConnected) {
        initializePixi();
        return;
      }
      attempts++;
      if (attempts <= maxRetries) {
        const delay = Math.min(100 * Math.pow(2, attempts - 1), 1000);
        if (debugRef.current) console.warn(`Canvas not ready; retrying Pixi init in ${delay}ms (attempt ${attempts}/${maxRetries})`);
        if (initTimeoutRef.current) window.clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = window.setTimeout(tryInitialize, delay);
      } else {
        console.error('Failed to initialize PixiJS after maximum retries - canvas never became available');
        setIsPixiInitialized(false);
      }
    };

    if (initTimeoutRef.current) window.clearTimeout(initTimeoutRef.current);
    initTimeoutRef.current = window.setTimeout(tryInitialize, 100);

    return () => {
      initScheduledRef.current = false;
      // Cleanup all active ticks
      try {
        activeTicksRef.current.forEach(graphics => {
          if (graphics && graphics.destroy) {
            graphics.destroy();
          }
        });
        activeTicksRef.current.clear();
      } catch (error) {
        console.error('Error cleaning up active ticks:', error);
      }

      // Cleanup pool
      try {
        tickPoolRef.current.forEach(graphics => {
          if (graphics && graphics.destroy) {
            graphics.destroy();
          }
        });
        tickPoolRef.current.length = 0;
      } catch (error) {
        console.error('Error cleaning up tick pool:', error);
      }

      // Cleanup PixiJS
      try {
        if (tickerRef.current && tickerRef.current.destroy) {
          tickerRef.current.destroy();
        }
      } catch (error) {
        console.error('Error destroying ticker:', error);
      }

      try {
        if (appRef.current && appRef.current.destroy) {
          // Remove WebGL context event listeners before destroying
          if (canvasRef.current && (canvasRef.current as any)._pixiContextHandlers) {
            const handlers = (canvasRef.current as any)._pixiContextHandlers;
            canvasRef.current.removeEventListener('webglcontextlost', handlers.lost);
            canvasRef.current.removeEventListener('webglcontextrestored', handlers.restored);
            delete (canvasRef.current as any)._pixiContextHandlers;
          }
          appRef.current.destroy(true, { children: true, texture: true, textureSource: true });
        }
      } catch (error) {
        console.error('Error destroying PixiJS app:', error);
      }

      if (initTimeoutRef.current) { window.clearTimeout(initTimeoutRef.current); initTimeoutRef.current = null; }
      appRef.current = null;
      tickerRef.current = null;
      waitingForRestoreRef.current = false;
      setIsPixiInitialized(false);
    };
  }, [pixiRestartKey]); // Re-init only on GL reset

  // Resize Pixi renderer on dimension changes without reinitializing
  React.useEffect(() => {
    if (appRef.current && appRef.current.renderer) {
      try {
        appRef.current.renderer.resize(width, height);
        drawGrid();
      } catch (e) {
        if (debugRef.current) console.warn('Resize failed (renderer not ready?):', e);
      }
    }
  }, [width, height, drawGrid]);

  // Batch incoming ticks into 16ms frames to lower churn
  const tickQueueRef = React.useRef<ProcessedMarkPriceData[]>([]);
  const tickFlushTimerRef = React.useRef<number | null>(null);
  const flushTickQueue = React.useCallback(() => {
    const batch = tickQueueRef.current;
    tickQueueRef.current = [];
    tickFlushTimerRef.current = null;
    if (!batch.length) return;
    for (const d of batch) processorRef.current.processMarkPriceData(d);
    if (onTickData) {
      try { for (const d of batch) onTickData(d); } catch {}
    }
    // only raw tick mode needs continuous movement; for aggregated mode, request redraw here
    if (useAggregatedRef.current) needsRedrawRef.current = true;
  }, [onTickData]);

  const handleTickData = React.useCallback((data: ProcessedMarkPriceData) => {
    if (debugRef.current) console.log('🎯 TradeMonitor received tick data:', data);
    tickQueueRef.current.push(data);
    if (tickFlushTimerRef.current == null) {
      tickFlushTimerRef.current = window.setTimeout(flushTickQueue, 16);
    }
  }, [flushTickQueue]);

  // Handle incoming aggregated bar from server (simplified tick-density payload)
  const handleAggregatedBar = React.useCallback((bar: { symbol: string; interval: string; ts_bucket: number; count: number; ratioToMedian?: number; baselineWindowMs?: number; sampleSize?: number }) => {
    if (!bar || !bar.symbol) return;
    const sym = bar.symbol.toUpperCase();

    if (debugRef.current) console.log('📊 Aggregated bar received:', { symbol: sym, interval: bar.interval, ts_bucket: bar.ts_bucket, count: bar.count, ratioToMedian: bar.ratioToMedian });

    // Keep legacy buffer (compatibility with render paths using aggregatedBarsRef)
    const buf = aggregatedBarsRef.current[sym] || (aggregatedBarsRef.current[sym] = []);
    buf.push(bar as any);
    const now = Date.now();
    const windowStart = now - timeWindowMsRef.current - (aggregationIntervalMsRef.current || 0);
    aggregatedBarsRef.current[sym] = buf.filter(b => (b.ts_bucket + (aggregationIntervalMsRef.current || 0)) >= windowStart);

    // Find row and append new bar meta; mark for redraw
    const row = rowsRef.current.find(r => r.id === sym);
    if (!row) { needsRedrawRef.current = true; return; }

    const totalCount = bar.count ?? 0;
    let color = colors.accent;

    // Update rolling median calculation for this row
    // Keep a circular buffer of recent tick counts (last 60 bars = ~60 seconds at 1s interval)
    const maxHistorySize = 60;
    row.tickCountHistory.push(totalCount);
    if (row.tickCountHistory.length > maxHistorySize) {
      row.tickCountHistory.shift();
    }

    // Calculate median from history
    if (row.tickCountHistory.length > 0) {
      const sorted = [...row.tickCountHistory].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      row.medianTickCount = sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
      // Ensure median is at least 1 to avoid division by zero
      row.medianTickCount = Math.max(1, row.medianTickCount);
    }

    const ratio = typeof bar.ratioToMedian === 'number' ? bar.ratioToMedian : 1;
    const isMany = ratio >= 1.4;
    const isFew = ratio <= 0.6;
    const alpha = isMany ? 1.0 : isFew ? 0.22 : 0.65;

    const intervalMs = aggregationIntervalMsRef.current || 1000;

    // Calculate visual properties ONCE at bar creation time (immutable)
    // These values are frozen and will never change, ensuring visual stability
    const barHAvail = Math.max(2, rowHeight - 8);
    const medianCount = row.medianTickCount || 1;
    const heightRatio = Math.min(1.0, Math.max(0.1, (totalCount / medianCount) * 0.5));
    const calculatedHeight = Math.max(2, heightRatio * barHAvail);
    const calculatedY = Math.floor((rowHeight - calculatedHeight) / 2);

    const meta = {
      endTime: (bar.ts_bucket || 0) + intervalMs,
      volume: 0,
      totalCount,
      buyCount: 0,
      sellCount: 0,
      interval: intervalMs,
      color,
      alpha,
      // Pre-calculated visual properties (immutable after creation)
      calculatedHeight,
      calculatedY
    };
    row.bars.push(meta);

    // Mark for geometry rebuild; geometry will be drawn lazily in ticker
    needsRedrawRef.current = true;

  }, [colors, rowHeight]);



  React.useImperativeHandle(ref, () => ({
    addTickData: handleTickData,
    addAggregatedBar: handleAggregatedBar
  }));

  return (
    <div style={{ display: 'flex', gap: 12 }}>
      <div style={{
        position: 'relative',
        width,
        height,
        borderRadius: '8px',
        overflow: 'hidden',
        backgroundColor: '#0f0f0f',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)'
      }}>
      <canvas
        ref={bindCanvasRef}
        style={{
          display: 'block',
          width: '100%',
          height: '100%'
        }}
      />

      {/* Loading indicator when PixiJS is not initialized */}
      {!isPixiInitialized && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          color: 'rgba(255, 255, 255, 0.7)',
          fontSize: '14px',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif'
        }}>
          Initializing Trade Monitor...
        </div>
      )}






      {/* Scrolling direction indicator */}
      {useAggregatedRef.current && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            fontSize: '11px',
            color: 'rgba(255, 255, 255, 0.4)',
            fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
        >
          <span style={{ fontWeight: '600' }}>NEW</span>
          <span style={{ fontSize: '14px' }}>→</span>
          <span style={{ fontWeight: '300' }}>OLD</span>
        </div>
      )}

      {/* Performance indicator */}
      <div
        style={{
          position: 'absolute',
          bottom: 8,
          right: 8,
          fontSize: '10px',
          color: 'rgba(255, 255, 255, 0.5)',
          fontFamily: 'monospace',
          pointerEvents: 'none'
        }}
      >
        {performanceRef.current.frameTime > 16.67 ? '⚠️' : '✓'}
        {performanceRef.current.frameTime.toFixed(1)}ms
      </div>
      </div>

    </div>
  );
});

// Export both named and default
export default TradeMonitor;
