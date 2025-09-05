import * as React from 'react';

const { antd, icons, toast, utils, orders } = api;
const { dayjs } = utils;

const wssRegex = /^wss?:\/\//;

const headerStyle: React.CSSProperties = {
  textAlign: 'center',
  display: 'flex',
  alignItems: 'center',
  color: '#fff',
  paddingInline: 48,
  lineHeight: 0,
  height: 30,
  backgroundColor: '#0000'
};

const contentStyle: React.CSSProperties = {
  textAlign: 'center',
  minHeight: 120,
  lineHeight: '120px',
  color: '#fff',
  margin: '0.5em auto',
  backgroundColor: '#0000',
  padding: '1em'
};

const layoutStyle: React.CSSProperties = {
  padding: '1em',
  borderRadius: 8,
  width: 'calc(100%)',
  maxWidth: 'calc(100%)',
  color: "#fff",
  backgroundColor: '#0000'
};

const scheme = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'ws' : 'ws';

type Alert = {
  id: string;
  symbol: string;
  severity: SeverityOption;
  top_method: string;
  message: string;
  current_price: number;
  baseline_value: number;
  top_score: number;
  top_threshold: number;
  result_count: number;
  time: string;
  timestamp: string | number;
};

type NormalizedAlert = Alert & {
  _timeMs: number;
}

function normalizeAlert(a: Alert): NormalizedAlert {
  const timeMs = a.time ? Number(a.time) : (a.timestamp ? new Date(a.timestamp).getTime() : 0);
  return { ...a, _timeMs: timeMs };
};

const getSeverityIcon = (severity: SeverityOption) => {
  switch (severity) {
    case "CRITICAL":
      return (<div className="w-6 h-6 text-red-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
      </div>);
    case "HIGH":
      return (<div className="w-6 h-6 text-amber-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>
      </div>);
    case "MEDIUM":
      return (<div className="w-6 h-6 text-yellow-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
      </div>);
    case "LOW":
      return (<div className="w-6 h-6 text-blue-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
      </div>);
  }
}

const trendingUp = () => {
  return (<div className="w-6 h-6 text-green-400">
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/></svg>
  </div>);
}

const trendingDown = () => {
  return (<div className="w-6 h-6 text-red-400">
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="M16 17h6v-6"/><path d="m22 17-8.5-8.5-5 5L2 7"/></svg>
  </div>);
}



function oldestMs(list: any[]) { return list.length ? (list[list.length-1]?._timeMs ?? 0) : 0 };

const METHOD_OPTIONS = ['PERCENTAGE_CHANGE', 'Z_SCORE', 'MOVING_AVERAGE_DEVIATION', 'SHORT_HORIZON_SPIKE'] as const satisfies ReadonlyArray<string>;
type MethodOption = (typeof METHOD_OPTIONS)[number];

const SEVERITY_OPTIONS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const satisfies ReadonlyArray<string>;
type SeverityOption = (typeof SEVERITY_OPTIONS)[number];

function severityColor(sev: SeverityOption) {
  switch (sev) {
    case 'LOW': return 'gold';
    case 'MEDIUM': return 'orange';
    case 'HIGH': return 'red';
    case 'CRITICAL': return 'magenta';
    default: return 'default';
  }
};

function getTopMethodRaw(a: any) {
  return a.top_method || a.detectionResults?.[0]?.method || '';
};

function methodLabelFromRaw(raw: string) {
  if (!raw) return '';
  return raw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (l: string) => l.toUpperCase());
};

function getTopMethod(a: any) {
  const raw = getTopMethodRaw(a);
  return methodLabelFromRaw(raw);
};

function getPrice(a: any): number { return a.current_price ?? a.detectionResults?.[0]?.currentValue ?? a.rawData?.mark_price };

function getBaseline(a: any): number { return a.baseline_value ?? a.detectionResults?.[0]?.baselineValue ?? a.rawData?.index_price };

function getDeltaPct(price: number, baseline: number) {
  return (typeof price === 'number' && typeof baseline === 'number' && isFinite(baseline) && baseline !== 0) ? ((price - baseline) / baseline) * 100 : 0;
};

const alertItemGridStyle = {
  display: 'grid',
  gridTemplateColumns: '75px 100px 140px 1fr 1fr 60px 60px 200px',
  columnGap: 12,
  alignItems: 'center',
  width: '100%',
  paddingLeft: 8,
  paddingRight: 8
} as const satisfies React.CSSProperties;

const numStyle: React.CSSProperties = { fontFamily: 'monospace', justifySelf: 'end' };

function renderAlertItem(a: NormalizedAlert, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) {
  const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
  const price = markPrices[hyperliquidSymbol] ?? getPrice(a);
  const base = getBaseline(a);
  const pct = getDeltaPct(price, base);
  const method = getTopMethod(a);
  const sev = a.severity;
  const color = severityColor(sev);

  const isUp = typeof pct === 'number' && pct > 0;
  const isDown = typeof pct === 'number' && pct < 0;
  const bg = isUp ? 'rgba(0, 200, 83, 0.08)' : isDown ? 'rgba(244, 67, 54, 0.08)' : 'transparent';
  const left = isUp ? '#00C853' : isDown ? '#F44336' : '#d9d9d9';
  const pctColor = isUp ? '#00C853' : isDown ? '#F44336' : undefined;

  const fmt = (v: any, d = 5) => (typeof v === 'number' && isFinite(v)) ? v.toFixed(d) : '-'
  return (
    <antd.List.Item key={a.id} style={{ background: bg, borderLeft: `4px solid ${left}`, borderRadius: 2, margin: '0.35em 0' }}>
      <div style={alertItemGridStyle}>
        <antd.Tag color={color} style={{ justifySelf: 'start' }}>{sev}</antd.Tag>
        <a style={{ cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => api.utils.setActiveSymbol(a.symbol.replace('USDC', '').replace('USDT', '') + '-PERP')}><strong>{a.symbol}</strong></a>
        <span style={{ opacity: 0.9 }}>{method}</span>
        <span style={numStyle}>{fmt(base)}</span>
        <span style={numStyle}>{fmt(price)}</span>
        <span style={{ ...numStyle, color: pctColor }}>{typeof pct === 'number' ? pct.toFixed(2) + '%' : '-'}</span>
        <span style={{ opacity: 0.9 }}>{dayjs(a._timeMs).fromNow()}</span>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <antd.Button variant="outlined">Long 5%</antd.Button>
          <antd.Button variant="outlined" danger>Short 5%</antd.Button>
        </div>
      </div>
    </antd.List.Item>
  )
};

// Alternative List Item layouts
function renderAlertItemCompact(a: any, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) {
  const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
  const price = markPrices[hyperliquidSymbol] ?? getPrice(a);
  const base = getBaseline(a);
  const pct = getDeltaPct(price, base);
  const sev = a.severity
  const color = severityColor(sev)
  const isUp = typeof pct === 'number' && pct > 0
  const isDown = typeof pct === 'number' && pct < 0
  const pctColor = isUp ? '#00C853' : isDown ? '#F44336' : undefined
  const gridStyle = {
    display: 'grid',
    gridTemplateColumns: '70px 1fr 90px 70px',
    alignItems: 'center',
    columnGap: 10,
    width: '100%'
  } as const
  const numStyle: React.CSSProperties = { fontFamily: 'monospace', justifySelf: 'end' }
  const fmt = (v: any, d = 4) => (typeof v === 'number' && isFinite(v)) ? v.toFixed(d) : '-'
  return (
    <antd.List.Item key={a.id} style={{ margin: '0.25em 0' }}>
      <div style={gridStyle}>
        <antd.Tag color={color} style={{ justifySelf: 'start' }}>{sev}</antd.Tag>
        <a style={{ cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => api.utils.setActiveSymbol(a.symbol.replace('USDC', '').replace('USDT', '')+'-PERP')}><strong>{a.symbol}</strong></a>
        <span style={numStyle}>{fmt(price)}</span>
        <span style={{ ...numStyle, color: pctColor }}>{typeof pct === 'number' ? pct.toFixed(2) + '%' : '-'}</span>
      </div>
    </antd.List.Item>
  )
}

function renderAlertItemCard(a: any, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) {
  const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
  const price = markPrices[hyperliquidSymbol] ?? getPrice(a);
  const base = getBaseline(a);
  const pct = getDeltaPct(price, base);
  const sev = a.severity
  const color = severityColor(sev)
  const isUp = typeof pct === 'number' && pct > 0
  const isDown = typeof pct === 'number' && pct < 0
  const pctColor = isUp ? '#00C853' : isDown ? '#F44336' : undefined
  const numStyle: React.CSSProperties = { fontFamily: 'monospace' }
  const fmt = (v: any, d = 5) => (typeof v === 'number' && isFinite(v)) ? v.toFixed(d) : '-'
  return (
    <antd.List.Item key={a.id} style={{ margin: '0.5em 0' }}>
      <antd.Card size="small" style={{ width: '100%', background: 'rgba(255,255,255,0.02)' }} title={(<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <antd.Tag color={color}>{sev}</antd.Tag>
        <a style={{ cursor: 'pointer' }} onClick={() => api.utils.setActiveSymbol(a.symbol.replace('USDC', '').replace('USDT', '')+'-PERP')}><strong>{a.symbol}</strong></a>
      </div>)}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <div>Method: {getTopMethod(a)}</div>
          <div style={numStyle}>Price: {fmt(price)}</div>
          <div style={numStyle}>Base: {fmt(base)}</div>
          <div style={{ ...numStyle, color: pctColor }}>Δ%: {typeof pct === 'number' ? pct.toFixed(2) + '%' : '-'}</div>
        </div>
      </antd.Card>
    </antd.List.Item>
  )
}

function renderAlertItemMinimal(a: any, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) {
  const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
  const price = markPrices[hyperliquidSymbol] ?? getPrice(a);
  const base = getBaseline(a);
  const pct = getDeltaPct(price, base);
  const isUp = typeof pct === 'number' && pct > 0
  const isDown = typeof pct === 'number' && pct < 0
  const pctColor = isUp ? '#00C853' : isDown ? '#F44336' : undefined
  const fmt = (v: any, d = 4) => (typeof v === 'number' && isFinite(v)) ? v.toFixed(d) : '-'
  return (
    <antd.List.Item key={a.id} style={{ margin: '0.15em 0' }}>
      <div style={{ display: 'flex', gap: 10, width: '100%', alignItems: 'baseline' }}>
        <strong>{a.symbol}</strong>
        <span style={{ opacity: 0.8 }}>{getTopMethod(a)}</span>
        <span style={{ fontFamily: 'monospace' }}>{fmt(getPrice(a))}</span>
        <span style={{ fontFamily: 'monospace', color: pctColor }}>{typeof pct === 'number' ? pct.toFixed(2) + '%' : '-'}</span>
      </div>
    </antd.List.Item>
  )
}

// Banner-style List Item layout
function renderAlertItemBanner(a: any, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) {
  const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
  const price = markPrices[hyperliquidSymbol] ?? getPrice(a);
  const base = getBaseline(a);
  const pct = getDeltaPct(price, base);

  const sev = a.severity
  const color = severityColor(sev)

  const isUp = typeof pct === 'number' && pct > 0
  const isDown = typeof pct === 'number' && pct < 0
  const pctColor = isUp ? '#00C853' : isDown ? '#F44336' : '#d9d9d9'


  // Rough "past X seconds" text from alert time
  const now = Date.now()
  const ms = Math.max(0, now - (a._timeMs || now))
  const secs = Math.max(1, Math.round(ms / 1000))
  const agoText = secs >= 60 ? `${Math.floor(secs/60)} mins` : `${secs} seconds`

  const chipStyle: React.CSSProperties = {
    borderRadius: 6,
    padding: '8px 12px',
    textAlign: 'left',
    fontFamily: 'system-ui, sans-serif'
  }

  return (
    <antd.List.Item key={a.id} style={{ margin: '0.45em 0' }}>
      <div style={{ minWidth: '666px', width: '100%', border: `1px solid ${color}`, borderRadius: 8, background: 'rgba(0,0,0,0.25)', padding: 10 }}>
        <div style={{ display: 'flex', gap: 12 }}>

          {/* Main content */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Header row */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <antd.Tag color={color}>{sev}</antd.Tag>
              </div>
            </div>

            {/* Title line */}
            <div style={{ fontSize: 14, textAlign: 'start' }}>
              <a style={{ cursor: 'pointer' }} onClick={() => api.utils.setActiveSymbol(a.symbol.replace('USDC', '').replace('USDT', '')+'-PERP')}>
                <strong>{a.symbol}</strong>
              </a>{' '}
              <span style={{ color: pctColor, fontWeight: 600 }}>{typeof pct === 'number' ? (pct > 0 ? '+' : '') + pct.toFixed(2) + '%' : '-'}</span>{' '}
              <span style={{ opacity: 0.75 }}>in the past {agoText}</span>
            </div>

            {/* Chips row */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              <antd.Button style={{...chipStyle, color: 'rgba(0, 200, 83, 0.73)', background: 'rgba(0,200,83,0.10)', border: `1px solid #00C85340` }}>
                <div style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 600 }}>1k</div>
              </antd.Button>
              <antd.Button style={{...chipStyle, color: 'rgba(0, 200, 83, 0.73)', background: 'rgba(0,200,83,0.10)', border: `1px solid #00C85340` }}>
                <div style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 600 }}>100k</div>
              </antd.Button>
              <antd.Button style={{...chipStyle, color: 'rgba(244,67,54, 0.73)', background: 'rgba(244,67,54,0.10)', border: `1px solid #F4433640` }}>
                <div style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 600 }}>1k</div>
              </antd.Button>
              <antd.Button style={{...chipStyle, color: 'rgba(244,67,54, 0.73)', background: 'rgba(244,67,54,0.10)', border: `1px solid #F4433640` }}>
                <div style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 600 }}>100k</div>
              </antd.Button>
            </div>

            {/* Footer row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.7, fontSize: 12 }}>
              <span>{dayjs(a._timeMs).format('HH:mm:ss')}</span>
              <span>{dayjs(a._timeMs).fromNow()}</span>
            </div>
          </div>
        </div>
      </div>
    </antd.List.Item>
  )
}

function getMarketPrice(symbol: string): number | undefined {
  try {
    return api.exchange.getTicker(symbol)?.mark
  } catch {
    return undefined
  }
}

function handleQuickOrder(symbol: string, side: 'buy' | 'sell', size: number) {
  console.log('handleQuickOrder', symbol, side, size)
  const markPrice = getMarketPrice(symbol);
  if (markPrice) {
    orders.placeMarketOrder(symbol, 'hyperliquid', side, { amount: size / markPrice, reduceOnly: false })
  } else {
    toast.error('No mark price available')
  }
}

function renderAlertItemGlass(a: NormalizedAlert, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) {

  const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
  const markPrice = markPrices[hyperliquidSymbol]
  const price = markPrice ?? getPrice(a);
  const base = getBaseline(a);
  const pct = getDeltaPct(price, base);


  return (
    <antd.Card key={a.id} className={`frosted-glass-card ${a.severity.toLowerCase()} relative overflow-hidden`} style={{ margin: '1.5rem 0', textAlign: 'start' }}>
      <div className="flex items-center justify-between">
        {/* Left Section - Severity and Pair */}
        <div className="flex flex-col gap-2 w-40">
          <div className="flex items-center gap-2">
            {getSeverityIcon(a.severity)}
            <div
              className={`text-xs font-medium p-1 rounded-sm
                ${a.severity === "CRITICAL" ? "bg-red-500/20 text-red-300" : ""}
                ${a.severity === "HIGH" ? "bg-amber-500/20 text-amber-300" : ""}
                ${a.severity === "MEDIUM" ? "bg-yellow-500/20 text-yellow-300" : ""}
                ${a.severity === "LOW" ? "bg-blue-500/20 text-blue-300" : ""}
              `}
            >
              {a.severity.toUpperCase()}
            </div>
          </div>
          <h3 className="font-serif text-lg font-bold text-white">
            <a style={{ cursor: 'pointer' }} onClick={() => api.utils.setActiveSymbol(hyperliquidSymbol)}>{hyperliquidSymbol}</a>
          </h3>
        </div>

        {/* Center Section - Price Information */}
        <div className="flex items-center gap-8">
          <div className="w-32 text-left">
            <div className="text-xl font-bold text-white font-sans">{price}</div>
            <div className="flex items-center gap-2">
              {pct >= 0 ? (
                trendingUp()
              ) : (
                trendingDown()
              )}
              <span
                className={`font-sans font-semibold ${
                  pct >= 0 ? "price-positive" : "price-negative"
                }`}
              >
                {pct >= 0 ? "+" : ""}
                {pct.toFixed(2)}%
              </span>
            </div>
          </div>

          {/* <div className="w-28 text-left">
            <div className="text-xs text-gray-500 font-sans mb-1">24h Volume</div>
            <div className="text-sm text-gray-300 font-sans font-medium">{formatVolume(a.volume)}</div>
          </div> */}

          <div className="w-28 text-left">
            <div className="text-xs text-gray-500 font-sans mb-1">Time</div>
            <div className="text-xs text-gray-400 font-sans">{dayjs(a._timeMs).fromNow()}</div>
          </div>
        </div>

        {/* Right Section - Action Buttons */}
        <div className="flex gap-2">
          <antd.Button
            onClick={() => handleQuickOrder(hyperliquidSymbol, "buy", longShortSettings.long1)}
            className="action-button !bg-green-600/20 !hover:bg-green-600/30 !border !border-green-500/30 !text-green-300 font-sans font-medium px-3 py-2 text-sm w-16 cursor-pointer"
            variant='outlined'
          >
            <antd.Tooltip title={`Long ${(longShortSettings.long1 / price).toFixed(4)} ${hyperliquidSymbol}`}>
              <span>${longShortSettings.long1.toLocaleString('en-US', { maximumFractionDigits: 0, notation: 'compact' })}</span>
            </antd.Tooltip>
          </antd.Button>
          <antd.Button
            onClick={() => handleQuickOrder(hyperliquidSymbol, "buy", longShortSettings.long2)}
            className="action-button !bg-green-600/20 !hover:bg-green-600/30 !border !border-green-500/30 !text-green-300 font-sans font-medium px-3 py-2 text-sm w-16 cursor-pointer"
            variant="outlined"
          >
            <antd.Tooltip title={`Long ${(longShortSettings.long2 / price).toFixed(4)} ${hyperliquidSymbol}`}>
              <span>${longShortSettings.long2.toLocaleString('en-US', { maximumFractionDigits: 0, notation: 'compact' })}</span>
            </antd.Tooltip>
          </antd.Button>
          <antd.Button
            onClick={() => handleQuickOrder(hyperliquidSymbol, "sell", longShortSettings.short1)}
            className="action-button !bg-red-600/20 !hover:bg-red-600/30 !border !border-red-500/30 !text-red-300 font-sans font-medium px-3 py-2 text-sm w-16 cursor-pointer"
            variant="outlined"
          >
            <antd.Tooltip title={`Short ${(longShortSettings.short1 / price).toFixed(4)} ${hyperliquidSymbol}`}>
              <span>${longShortSettings.short1.toLocaleString('en-US', { maximumFractionDigits: 0, notation: 'compact' })}</span>
            </antd.Tooltip>
          </antd.Button>
          <antd.Button
            onClick={() => handleQuickOrder(hyperliquidSymbol, "sell", longShortSettings.short2)}
            className="action-button !bg-red-600/20 !hover:bg-red-600/30 !border !border-red-500/30 !text-red-300 font-sans font-medium px-3 py-2 text-sm w-16 cursor-pointer"
            variant="outlined"
          >
            <antd.Tooltip title={`Short ${(longShortSettings.short2 / price).toFixed(4)} ${hyperliquidSymbol}`}>
              <span>${longShortSettings.short2.toLocaleString('en-US', { maximumFractionDigits: 0, notation: 'compact' })}</span>
            </antd.Tooltip>
          </antd.Button>
        </div>
      </div>

      {/* Spotlight Effect Overlay */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-violet-500/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
      </div>
    </antd.Card>
  )
}


const FILTERS_KEY = 'ts_alert_filters';
const availableMethodOptions = METHOD_OPTIONS.map((m: MethodOption) => ({ value: m, label: methodLabelFromRaw(m) }));

const availableSeverities = SEVERITY_OPTIONS;
const FEED_PREFERRED_QUOTES: string[] = ['USDT', 'USDC'];

function toFeedCandidates(sym: string): string[] {
  try {
    if (!sym) return []
    if (sym.includes('-')) {
      const [base, quoteRaw] = sym.split('-')
      const quote = (quoteRaw || '').toUpperCase()
      if (quote === 'USD') return FEED_PREFERRED_QUOTES.map(q => `${base}${q}`)
      if (quote === 'USDT' || quote === 'USDC') return [`${base}${quote}`]
      if (quote === 'PERP') return FEED_PREFERRED_QUOTES.map(q => `${base}${q}`)
      return [sym]
    } else {
      // Contiguous style, pass through
      return [sym]
    }
  } catch { return [sym] }
}

function expandSymbolsForFeed(symbols: string[]): string[] {
  const out = new Set<string>()
  for (const s of symbols || []) for (const f of toFeedCandidates(s)) if (f) out.add(f)
  return Array.from(out)
}

const renderers: Record<string, (a: any, markPrices: { [symbol: string]: number }, longShortSettings: { long1: number, long2: number, short1: number, short2: number }) => JSX.Element> = {
  Default: renderAlertItem,
  Compact: renderAlertItemCompact,
  Card: renderAlertItemCard,
  Minimal: renderAlertItemMinimal,
  Banner: renderAlertItemBanner,
  Glass: renderAlertItemGlass
};

const getTealstreetMarkets = () => {
  try {
    const mkts = api.exchange?.getMarkets?.();
    if (!mkts || mkts.length === 0) return [];
    return Array.from(new Set(mkts.map(x => x.symbol))) as string[]
  } catch {
    return [];
  }
}

const Component = () => {
  const [layout, setLayout] = React.useState<'Default' | 'Compact' | 'Card' | 'Minimal' | 'Banner' | 'Glass'>('Default');

  const [websocketUrl, setWebsocketUrl] = React.useState<string>('127.0.0.1:3001/alerts');
  const [wsFullUrl, setWsFullUrl] = React.useState<string>(`${scheme}://${websocketUrl}`);
  const [httpBaseUrl, setHttpBaseUrl] = React.useState<string>(window.location.protocol + '//127.0.0.1:3001');
  const [websocketConnected, setWebsocketConnected] = React.useState(false);
  const [websocket, setWebsocket] = React.useState<WebSocket | null>(null);
  const [alerts, setAlerts] = React.useState<NormalizedAlert[]>([]);


  // Periodic re-render to refresh relative "from now" timestamps
  const [, forceRerender] = React.useReducer((x: number) => x + 1, 0)
  React.useEffect(() => {
    const id = setInterval(() => forceRerender(), 3000) // update every 30s
    return () => clearInterval(id)
  }, [forceRerender])

  // Filters state
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [selectedMethods, setSelectedMethods] = React.useState<string[]>([]);
  const [selectedSeverities, setSelectedSeverities] = React.useState<string[]>([]);
  const [longShortSettings, setLongShortSettings] = React.useState<{ long1: number, long2: number, short1: number, short2: number }>({ long1: 1000, long2: 100000, short1: 1000, short2: 100000 });
  const [markPrices, setMarkPrices] = React.useState<{ [symbol: string]: number }>({})



  const saveLongShortSettings = React.useCallback(() => {
    try {
      localStorage.setItem('ts_long_short_settings', JSON.stringify(longShortSettings))
    } catch { }
  }, [longShortSettings])

  const loadLongShortSettings = React.useCallback(() => {
    try {
      const raw = localStorage.getItem('ts_long_short_settings')
      if (!raw) return
      const obj = JSON.parse(raw)
      if (obj.long1 && obj.long2 && obj.short1 && obj.short2) {
        setLongShortSettings(obj)
      }
    } catch { }
  }, [])

  // Load settings only once on mount
  React.useEffect(() => {
    loadLongShortSettings()
  }, []) // Remove loadLongShortSettings dependency to prevent infinite loop

  // Save settings when they change
  React.useEffect(() => {
    saveLongShortSettings()
  }, [longShortSettings]) // Use longShortSettings directly instead of callback

  const saveFiltersToStorage = React.useCallback(() => {
    try {
      const payload = { symbols: selectedSymbols, methods: selectedMethods, severities: selectedSeverities }
      localStorage.setItem(FILTERS_KEY, JSON.stringify(payload))
    } catch { }
  }, [selectedSymbols, selectedMethods, selectedSeverities])

  const loadFiltersFromStorage = React.useCallback(() => {
    try {
      const raw = localStorage.getItem(FILTERS_KEY)
      if (!raw) return
      const obj = JSON.parse(raw)
      if (Array.isArray(obj.symbols)) setSelectedSymbols(obj.symbols as string[])
      if (Array.isArray(obj.methods)) setSelectedMethods(obj.methods as string[])
      if (Array.isArray(obj.severities)) setSelectedSeverities(obj.severities as string[])
    } catch { }
  }, [])

  // Load filters only once on mount
  React.useEffect(() => {
    loadFiltersFromStorage()
  }, []) // Remove loadFiltersFromStorage dependency to prevent infinite loop

  // Save filters when they change
  React.useEffect(() => {
    saveFiltersToStorage()
  }, [selectedSymbols, selectedMethods, selectedSeverities]) // Use state directly instead of callback

  function applyFilters() {
    setFilterOpen(false)
    saveFiltersToStorage()
    sendWsFilters(websocket)
    const since = lastTsRef.current || 0
    loadHistoryPage(buildFilterParams({ limit: 200, since }))
  }

  function resetFilters() {
    setSelectedSymbols([])
    setSelectedMethods([])
    setSelectedSeverities([])
    setTimeout(() => applyFilters(), 0)
  }

  // Available filter values derived from current alerts - memoized for performance
  const availableSymbols = React.useMemo(() => {
    try {
      const mkts = api.exchange?.getMarkets?.()
      if (mkts && mkts.length > 0) {
        const mktSymbols = Array.from(new Set(mkts.map(x => x.symbol))) as string[]
        return mktSymbols
      }
    } catch {
      // Fallback to alerts if exchange API fails
    }
    return Array.from(new Set(alerts.map(a => a.symbol).filter(Boolean))) as string[]
  }, [alerts])

  // Symbol normalization: map market symbols to backend feed symbols (Binance-style)

  // Memoize expensive market operations
  const tealstreetMarkets = React.useMemo(() => getTealstreetMarkets(), [])
  const expandedTealstreetSymbols = React.useMemo(() => expandSymbolsForFeed(tealstreetMarkets), [tealstreetMarkets])
  const expandedSelectedSymbols = React.useMemo(() => expandSymbolsForFeed(selectedSymbols), [selectedSymbols])

  // Apply filters - optimized with memoized values
  const filteredAlerts = React.useMemo(() => {
    return alerts.filter(a => {
      // Symbol filter optimization
      const symOk = tealstreetMarkets.length === 0 ||
                   expandedTealstreetSymbols.includes(a.symbol) ||
                   selectedSymbols.length === 0 ||
                   expandedSelectedSymbols.includes(a.symbol)

      // Method filter
      const methodOk = selectedMethods.length === 0 || selectedMethods.includes(getTopMethodRaw(a))

      // Severity filter
      const sevOk = selectedSeverities.length === 0 || selectedSeverities.includes(a.severity)

      return symOk && methodOk && sevOk
    }).sort((a, b) => (b._timeMs ?? 0) - (a._timeMs ?? 0))
  }, [alerts, selectedSymbols, selectedMethods, selectedSeverities, tealstreetMarkets, expandedTealstreetSymbols, expandedSelectedSymbols])

  // Update mark prices periodically with proper cleanup
  React.useEffect(() => {
    const updateMarkPrices = () => {
      filteredAlerts.forEach(a => {
        const hyperliquidSymbol = api.utils.convertSymbol(a.symbol, 'binance', 'hyperliquid')
        const currentPrice = getMarketPrice(hyperliquidSymbol)
        if (currentPrice) {
          setMarkPrices(prev => ({ ...prev, [hyperliquidSymbol]: currentPrice }))
        }
      })
    }

    const intervalId = setInterval(updateMarkPrices, 5000)
    return () => clearInterval(intervalId)
  }, [filteredAlerts])

  // Track latest received time for backfill
  const lastTsRef = React.useRef<number>(0)

  // Build query params using normalized/expanded symbols for backend feed - memoized for performance
  const buildFilterParams = React.useCallback((base?: { limit?: number; since?: number; until?: number }) => {
    const qp = new URLSearchParams()
    if (base?.limit) qp.set('limit', String(base.limit))
    if (base?.since) qp.set('since', String(base.since))
    if (base?.until) qp.set('until', String(base.until))
    if (selectedSymbols.length) {
      if (expandedSelectedSymbols.length) qp.set('symbols', expandedSelectedSymbols.join(','))
    } else {
      if (expandedTealstreetSymbols.length) qp.set('symbols', expandedTealstreetSymbols.join(','))
    }
    if (selectedMethods.length) qp.set('methods', selectedMethods.join(','))
    if (selectedSeverities.length) qp.set('severities', selectedSeverities.join(','))
    return qp;
  }, [selectedSymbols, selectedMethods, selectedSeverities, expandedSelectedSymbols, expandedTealstreetSymbols])

  const sendWsFilters = React.useCallback((ws: WebSocket | null) => {
    if (!ws) return
    const msg = {
      type: websocket ? 'update_filters' : 'subscribe',
      filters: {
        symbols: selectedSymbols.length ? expandedSelectedSymbols : expandedTealstreetSymbols,
        methods: selectedMethods,
        severities: selectedSeverities,
      }
    }
    try { ws.send(JSON.stringify(msg)) } catch { }
  }, [websocket, selectedSymbols, selectedMethods, selectedSeverities, expandedSelectedSymbols, expandedTealstreetSymbols])

  const loadHistoryPage = React.useCallback(async (params: URLSearchParams) => {
    try {
      const res = await fetch(`${httpBaseUrl}/alerts?` + params.toString())
      const { data } = await res.json()
      const normalized = data.map(normalizeAlert)
      if (normalized.length) {
        const maxTs = Math.max(...normalized.map((x: any) => x._timeMs || 0))
        if (maxTs > (lastTsRef.current || 0)) lastTsRef.current = maxTs
      }
      setAlerts((prev: NormalizedAlert[]) => {
        const byId = new Map(prev.map(x => [x.id, x]))
        for (const it of normalized) if (!byId.has(it.id)) byId.set(it.id, it)
        return Array.from(byId.values())
          .sort((a, b) => (b._timeMs ?? 0) - (a._timeMs ?? 0))
          .slice(0, 1000)
      })
    } catch (error) {
      console.error('Failed to load history page:', error)
    }
  }, [httpBaseUrl])

  async function loadMore() {
    const until = oldestMs(alerts) ? oldestMs(alerts) - 1 : Date.now()
    const qp = buildFilterParams({ limit: 50, until })
    await loadHistoryPage(qp)
  }

  React.useEffect(() => {
    const full = `${scheme}://${websocketUrl}`
    setWsFullUrl(full)
    setHttpBaseUrl((new URL(full.replace(/^ws/, 'http'))).origin)
  }, [websocketUrl])


  const disconnectWebsocket = () => {
    if (websocket) {
      websocket.close()
      setWebsocketConnected(false)
      setWebsocket(null)
    }
  }

  const connectWebsocket = () => {
    if (wssRegex.test(wsFullUrl)) {
      if (websocket) {
        websocket.close()
      }
      const newWebsocket = new WebSocket(wsFullUrl)
      newWebsocket.onopen = () => {
        setWebsocketConnected(true)
        setWebsocket(newWebsocket)
        setAlerts([])
        try { sendWsFilters(newWebsocket) } catch { }
        // initial backfill with applied filters
        loadHistoryPage(buildFilterParams({ limit: 50 }))
      }
      newWebsocket.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data)
          if (msg?.type === 'welcome' || msg?.type === 'subscribed') return
          const item = normalizeAlert(msg)
          if (item?._timeMs && item._timeMs > lastTsRef.current) lastTsRef.current = item._timeMs
          setAlerts((prev: NormalizedAlert[]) => {
            const seen = new Set(prev.map(x => x.id))
            if (seen.has(item.id)) return prev
            const next = [item, ...prev]
            return next.sort((a, b) => (b._timeMs ?? 0) - (a._timeMs ?? 0)).slice(0, 500)
          })
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error)
        }
      }
      newWebsocket.onclose = () => {
        setWebsocketConnected(false)
        setWebsocket(null)
        toast.error('WebSocket connection closed')
      }
      newWebsocket.onerror = () => {
        setWebsocketConnected(false)
        setWebsocket(null)
        if (!websocketConnected) {
          toast.error(`[WebSocket] Failed to Connect to ${scheme}` + websocketUrl)
        } else {
          toast.error('[WebSocket] Unknown Error')
        }
      }
      setWebsocket(newWebsocket)
    } else {
      toast.error('Invalid WebSocket URL')
    }
  }


  return (
    <antd.Flex className="min-h-screen grainy-dark-texture p-6" gap="middle" style={{ minHeight: '100vh', width: '100%', padding: '1em', backgroundColor: "#000000" }}>

      {/* Filters Modal */}
      <antd.Modal
        title="Filter Alerts"
        open={filterOpen}
        onCancel={() => setFilterOpen(false)}
        footer={(
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <antd.Button onClick={() => setFilterOpen(false)}>Cancel</antd.Button>
            <antd.Button onClick={resetFilters}>Reset</antd.Button>
            <antd.Button type="primary" onClick={() => {
              setFilterOpen(false)
              sendWsFilters(websocket)
              const since = lastTsRef.current || 0
              loadHistoryPage(buildFilterParams({ limit: 200, since }))
            }}>Apply</antd.Button>
          </div>
        )}
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <div style={{ marginBottom: 6 }}>Symbols</div>
            <antd.Select
              mode="multiple"
              allowClear
              style={{ width: '100%' }}
              placeholder="Select symbols"
              options={availableSymbols.map(s => ({ value: s, label: s }))}
              value={selectedSymbols}
              onChange={(vals: string[]) => setSelectedSymbols(vals)}
            />
          </div>
          <div>
            <div style={{ marginBottom: 6 }}>Methods</div>
            <antd.Select
              mode="multiple"
              allowClear
              style={{ width: '100%' }}
              placeholder="Select methods"
              options={availableMethodOptions}
              value={selectedMethods}
              onChange={(vals: string[]) => setSelectedMethods(vals)}
            />
          </div>
          <div>
            <div style={{ marginBottom: 6 }}>Severity</div>
            <antd.Select
              mode="multiple"
              allowClear
              style={{ width: '100%' }}
              placeholder="Select severities"
              options={availableSeverities.map(s => ({ value: s, label: s }))}
              value={selectedSeverities}
              onChange={(vals: string[]) => setSelectedSeverities(vals)}
            />
          </div>
        </div>
      </antd.Modal>

      <antd.Layout style={layoutStyle}>
        <antd.Layout.Header style={headerStyle}>
          <antd.Space style={{ margin: '0 auto' }}>
            <antd.Input
              addonBefore={(<span style={{ color: '#fff' }}>{scheme + '://'}</span>)}
              addonAfter={(<div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: websocketConnected ? 'rgba(195, 255, 122, 1)' : 'red' }}></div>)}
              width="96px"
              type="url"
              value={websocketUrl}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWebsocketUrl(e.target.value)}
            />
            {
              websocketConnected ? (
                <antd.Tooltip title="Disconnect from WebSocket">
                  <antd.Button danger onClick={disconnectWebsocket}>
                    <icons.DisconnectOutlined />
                  </antd.Button>
                </antd.Tooltip>
              ) : (
                <antd.Tooltip title="Connect to WebSocket">
                  <antd.Button onClick={connectWebsocket}>
                    <icons.LinkOutlined />
                  </antd.Button>
                </antd.Tooltip>
              )
            }
            <antd.Select size="small" value={layout} style={{ width: 140 }} onChange={(val) => setLayout(val as any)} options={[
              { value: 'Default', label: 'Default' },
              { value: 'Compact', label: 'Compact' },
              { value: 'Card', label: 'Card' },
              { value: 'Minimal', label: 'Minimal' },
              { value: 'Banner', label: 'Banner' },
              { value: 'Glass', label: 'Glass' }
            ]} />
            <antd.Button onClick={() => setFilterOpen(true)} icon={<icons.FilterOutlined />}>Filter</antd.Button>
            <antd.Button onClick={loadMore}>Load older</antd.Button>
          </antd.Space>
        </antd.Layout.Header>
        <antd.Layout.Content style={contentStyle}>
          <antd.Row style={{ height: 'calc(100% - 30px)' }}>
            <antd.Col style={{ overflow: 'auto', padding: '0 5em' }}>
              <antd.List className="alert-list">
                {filteredAlerts.map(a => (renderers[layout] || renderAlertItem)(a, markPrices, longShortSettings))}
              </antd.List>
            </antd.Col>
          </antd.Row>
        </antd.Layout.Content>
      </antd.Layout>
    </antd.Flex>
  );
}

// For development, will be removed in build
export default Component
