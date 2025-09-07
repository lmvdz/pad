import * as React from 'react';
import * as global from './global-module'

const { antd, icons, toast, utils, orders } = api;
const { dayjs } = utils;

const { PAD_WebSocket: PADWebSocket } = global;

const padWebsocket = PADWebSocket.getInstance();

// Market-wide anomaly types for frontend

type MarketAnomalySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

type SynchronizedMovement = {
  type: 'SYNCHRONIZED_MOVEMENT';
  direction: 'UP' | 'DOWN';
  affectedSymbols: number;
  synchronizationRatio: number;
  severity: MarketAnomalySeverity;
};

type MarketStress = {
  type: 'MARKET_STRESS';
  metric: 'VOLATILITY' | 'BREADTH';
  value: number;
  severity: MarketAnomalySeverity;
};

type SectorAnomaly = {
  type: 'SECTOR_ANOMALY';
  sector: string;
  performance: number;
  deviation: number;
  affectedSymbols: string[];
  severity: MarketAnomalySeverity;
};

type MarketAnomaly = (SynchronizedMovement | MarketStress | SectorAnomaly) & {
  id?: string;
  timestamp: number;
  _timeMs: number;
};

type NormalizedMarketAnomaly = MarketAnomaly & {
  _timeMs: number;
};

function normalizeMarketAnomaly(anomaly: any): NormalizedMarketAnomaly {
  const timeMs = anomaly.timestamp ? Number(anomaly.timestamp) : Date.now();
  const type = anomaly?.type;
  const metrics = anomaly?.metrics || {};

  // Start with base fields
  const base: any = {
    ...anomaly,
    id: anomaly?.id || `${type}-${timeMs}`,
    timestamp: timeMs,
    _timeMs: timeMs,
  };

  try {
    if (type === 'SYNCHRONIZED_MOVEMENT') {
      // Direction may be on anomaly or inside metrics
      const dirRaw = anomaly?.direction ?? metrics?.direction;
      const dir = String(dirRaw || '').toUpperCase() === 'DOWN' ? 'DOWN' : 'UP';

      // affectedSymbols is expected to be a number for this card
      let affectedCount = 0;
      const as = anomaly?.affectedSymbols;
      if (typeof as === 'number') affectedCount = as;
      else if (Array.isArray(as)) affectedCount = as.length;
      else if (Array.isArray(anomaly?.symbols)) affectedCount = anomaly.symbols.length;

      // synchronization ratio in [0,1]
      let ratio: number | undefined = anomaly?.synchronizationRatio;
      if (typeof ratio !== 'number') {
        if (typeof metrics?.correlation === 'number') ratio = metrics.correlation;
        else if (typeof metrics?.percentage === 'number') ratio = metrics.percentage / 100;
      }

      base.direction = dir;
      base.affectedSymbols = affectedCount;
      base.synchronizationRatio = typeof ratio === 'number' ? ratio : 0;
    }

    if (type === 'MARKET_STRESS') {
      const metric: any = anomaly?.metric ?? (typeof metrics?.volatility === 'number' ? 'VOLATILITY' : 'BREADTH');
      let value: number = typeof anomaly?.value === 'number' ? anomaly.value : 0;
      if (!value) {
        if (typeof metrics?.volatility === 'number') value = metrics.volatility / 100;
        else if (typeof metrics?.volume === 'number') value = metrics.volume / 100;
      }
      base.metric = metric;
      base.value = value;
    }

    if (type === 'SECTOR_ANOMALY') {
      const sector = anomaly?.sector ?? metrics?.sector ?? 'Sector';
      let performance = typeof anomaly?.performance === 'number' ? anomaly.performance : 0;
      if (!performance && typeof metrics?.percentage === 'number') performance = metrics.percentage / 100;
      let deviation = typeof anomaly?.deviation === 'number' ? anomaly.deviation : 0;
      if (!deviation && typeof metrics?.deviation === 'number') deviation = metrics.deviation / 100;

      // Ensure affectedSymbols is an array for sector card
      let affected: any = anomaly?.affectedSymbols;
      if (!Array.isArray(affected)) affected = Array.isArray(metrics?.symbols) ? metrics.symbols : (Array.isArray(anomaly?.symbols) ? anomaly.symbols : []);

      base.sector = sector;
      base.performance = performance;
      base.deviation = deviation;
      base.affectedSymbols = affected;
    }
  } catch {}

  return base as NormalizedMarketAnomaly;
}

// MarketState type removed - using shared state instead

// Utility functions for market anomalies
function getAnomalyColor(severity: MarketAnomalySeverity): string {
  switch (severity) {
    case 'LOW': return '#52c41a';      // Green
    case 'MEDIUM': return '#faad14';   // Orange  
    case 'HIGH': return '#fa8c16';     // Dark Orange
    case 'CRITICAL': return '#f5222d'; // Red
    default: return '#d9d9d9';         // Gray
  }
}

function getAnomalyIcon(type: MarketAnomaly['type']): string {
  switch (type) {
    case 'SYNCHRONIZED_MOVEMENT': return '🔄';
    case 'MARKET_STRESS': return '⚠️';
    case 'SECTOR_ANOMALY': return '🏢';
    default: return '📊';
  }
}

function formatAnomalyTitle(anomaly: MarketAnomaly): string {
  switch (anomaly.type) {
    case 'SYNCHRONIZED_MOVEMENT': {
      const count = typeof (anomaly as any).affectedSymbols === 'number'
        ? (anomaly as any).affectedSymbols
        : Array.isArray((anomaly as any).affectedSymbols)
          ? ((anomaly as any).affectedSymbols as any[]).length
          : 0;
      const dir = String((anomaly as any).direction || '').toLowerCase() || '?';
      return `${count} symbols moving ${dir}`;
    }
    case 'MARKET_STRESS': {
      const metric = String((anomaly as any).metric || 'market').toLowerCase();
      return `Market ${metric} stress`;
    }
    case 'SECTOR_ANOMALY': {
      const sector = (anomaly as any).sector || 'Sector';
      return `${sector} sector anomaly`;
    }
    default:
      return 'Market anomaly';
  }
}

function formatAnomalyDescription(anomaly: MarketAnomaly): string {
  switch (anomaly.type) {
    case 'SYNCHRONIZED_MOVEMENT':
      return `${(anomaly.synchronizationRatio * 100).toFixed(1)}% synchronization ratio`;
    case 'MARKET_STRESS':
      return `${anomaly.metric} level: ${(anomaly.value * 100).toFixed(2)}%`;
    case 'SECTOR_ANOMALY':
      return `Performance: ${(anomaly.performance * 100).toFixed(2)}%, Deviation: ${(anomaly.deviation * 100).toFixed(2)}%`;
    default:
      return '';
  }
}


interface MarketAnomalyCardProps {
  anomaly: NormalizedMarketAnomaly;
  compact?: boolean;
}

function MarketAnomalyCard({ anomaly, compact = false }: MarketAnomalyCardProps) {
  const severityColor = getAnomalyColor(anomaly.severity);
  const icon = getAnomalyIcon(anomaly.type);
  const title = formatAnomalyTitle(anomaly);
  const description = formatAnomalyDescription(anomaly);
  const timeAgo = dayjs(anomaly._timeMs).fromNow();

  const cardStyle: React.CSSProperties = {
    marginBottom: compact ? 8 : 12,
    borderLeft: `4px solid ${severityColor}`,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: 8,
    transition: 'all 0.3s ease'
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginBottom: compact ? 4 : 8
  };

  const iconStyle: React.CSSProperties = {
    fontSize: compact ? 16 : 20,
    minWidth: compact ? 16 : 20
  };

  const titleStyle: React.CSSProperties = {
    color: '#fff',
    fontSize: compact ? 14 : 16,
    fontWeight: 600,
    margin: 0,
    flex: 1
  };

  const severityStyle: React.CSSProperties = {
    color: severityColor,
    fontSize: compact ? 11 : 12,
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px'
  };

  const descriptionStyle: React.CSSProperties = {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: compact ? 12 : 14,
    margin: 0,
    marginBottom: compact ? 4 : 8
  };

  const footerStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: compact ? 11 : 12,
    color: 'rgba(255, 255, 255, 0.6)'
  };

  const renderTypeSpecificInfo = () => {
    switch (anomaly.type) {
      case 'SYNCHRONIZED_MOVEMENT':
        return (
          <div style={{ display: 'flex', gap: 16, fontSize: compact ? 11 : 12 }}>
            <span style={{ color: 'rgba(255, 255, 255, 0.7)' }}>
              Direction: <strong style={{ color: anomaly.direction === 'UP' ? '#52c41a' : '#f5222d' }}>
                {anomaly.direction}
              </strong>
            </span>
            <span style={{ color: 'rgba(255, 255, 255, 0.7)' }}>
              Symbols: <strong>{anomaly.affectedSymbols}</strong>
            </span>
          </div>
        );
      
      case 'MARKET_STRESS':
        return (
          <div style={{ fontSize: compact ? 11 : 12, color: 'rgba(255, 255, 255, 0.7)' }}>
            <span>
              {anomaly.metric}: <strong style={{ color: severityColor }}>
                {(anomaly.value * 100).toFixed(2)}%
              </strong>
            </span>
          </div>
        );
      
      case 'SECTOR_ANOMALY':
        return (
          <div style={{ fontSize: compact ? 11 : 12 }}>
            <div style={{ color: 'rgba(255, 255, 255, 0.7)', marginBottom: 4 }}>
              <strong style={{ color: '#fff' }}>{anomaly.sector}</strong> sector
            </div>
            <div style={{ display: 'flex', gap: 16, fontSize: compact ? 10 : 11 }}>
              <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>
                Performance: <strong>{(anomaly.performance * 100).toFixed(2)}%</strong>
              </span>
              <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>
                Symbols: <strong>{anomaly.affectedSymbols.length}</strong>
              </span>
            </div>
          </div>
        );
      
      default:
        return null;
    }
  };

  return (
    <antd.Card 
      size={compact ? 'small' : 'default'}
      style={cardStyle}
      styles={{ body: { padding: compact ? 12 : 16 } }}
    >
      <div style={headerStyle}>
        <span style={iconStyle}>{icon}</span>
        <h4 style={titleStyle}>{title}</h4>
        <span style={severityStyle}>{anomaly.severity}</span>
      </div>
      
      {description && (
        <p style={descriptionStyle}>{description}</p>
      )}
      
      {renderTypeSpecificInfo()}
      
      <div style={footerStyle}>
        <span>{timeAgo}</span>
        <span>{anomaly.type.replace('_', ' ')}</span>
      </div>
    </antd.Card>
  );
}

// Compact version for sidebar/header display
function MarketAnomalyBadge({ anomaly }: { anomaly: NormalizedMarketAnomaly }) {
  const severityColor = getAnomalyColor(anomaly.severity);
  const icon = getAnomalyIcon(anomaly.type);

  const badgeStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: '4px 8px',
    backgroundColor: `${severityColor}20`,
    border: `1px solid ${severityColor}40`,
    borderRadius: 12,
    fontSize: 11,
    color: severityColor,
    fontWeight: 600
  };

  return (
    <span style={badgeStyle}>
      <span>{icon}</span>
      <span>{anomaly.severity}</span>
    </span>
  );
}

// Removed useMarketWebSocket hook - now using channel-based approach with shared WebSocket

// Hook removed - using channel-based approach instead


interface MarketDashboardProps {
  compact?: boolean;
  maxAnomalies?: number;
  websocketConnected: boolean;
  marketAnomalies: NormalizedMarketAnomaly[];
  setMarketAnomalies: React.Dispatch<React.SetStateAction<NormalizedMarketAnomaly[]>>;
}

function MarketDashboard({ compact = false, maxAnomalies = 50, websocketConnected, marketAnomalies, setMarketAnomalies }: MarketDashboardProps) {
  const [filterSeverity, setFilterSeverity] = React.useState<MarketAnomalySeverity | 'ALL'>('ALL');
  const [filterType, setFilterType] = React.useState<string>('ALL');

  // Subscribe to market channel using the shared WebSocket connection
  React.useEffect(() => {
    const ws = padWebsocket.getWebSocket();
    if (!ws || !websocketConnected) return;

    // Subscribe to market channel
    try {
      ws.send(JSON.stringify({
        type: 'subscribe',
        filters: { channels: ['alerts', 'market'] }
      }));
    } catch (e) {
      console.error('Failed to subscribe to market channel:', e);
    }

    const handleMarketMessage = (event: MessageEvent) => {
      try {
        const message = JSON.parse(event.data);

        // Skip control messages
        if (message?.type === 'welcome' || message?.type === 'subscribed') return;

        // Check if it's a market anomaly
        if (message.type && ['SYNCHRONIZED_MOVEMENT', 'MARKET_STRESS', 'SECTOR_ANOMALY'].includes(message.type)) {
          const anomaly = normalizeMarketAnomaly(message);
          setMarketAnomalies(prev => {
            const existingIds = new Set(prev.map(a => a.id));
            if (existingIds.has(anomaly.id)) return prev;

            const newAnomalies = [anomaly, ...prev]
              .sort((a, b) => b._timeMs - a._timeMs)
              .slice(0, maxAnomalies);

            return newAnomalies;
          });
        }
      } catch (error) {
        console.error('Failed to parse market message:', error);
      }
    };

    ws.addEventListener('message', handleMarketMessage);
    return () => ws.removeEventListener('message', handleMarketMessage);
  }, [websocketConnected, maxAnomalies]);

  // Filter anomalies based on selected filters
  const filteredAnomalies = React.useMemo(() => {
    let filtered = marketAnomalies;

    if (filterSeverity !== 'ALL') {
      filtered = filtered.filter((a: NormalizedMarketAnomaly) => a.severity === filterSeverity);
    }

    if (filterType !== 'ALL') {
      filtered = filtered.filter((a: NormalizedMarketAnomaly) => a.type === filterType);
    }

    return filtered;
  }, [marketAnomalies, filterSeverity, filterType]);

  // Get current market status
  const marketStatus = React.useMemo(() => {
    const recentAnomalies = marketAnomalies.filter(
      (a: NormalizedMarketAnomaly) => Date.now() - a._timeMs < 5 * 60 * 1000 // Last 5 minutes
    );

    const criticalCount = recentAnomalies.filter((a: NormalizedMarketAnomaly) => a.severity === 'CRITICAL').length;
    const highCount = recentAnomalies.filter((a: NormalizedMarketAnomaly) => a.severity === 'HIGH').length;

    if (criticalCount > 0) return { level: 'CRITICAL', color: '#f5222d', text: 'Critical Market Stress' };
    if (highCount > 1) return { level: 'HIGH', color: '#fa8c16', text: 'High Market Activity' };
    if (recentAnomalies.length > 0) return { level: 'MEDIUM', color: '#faad14', text: 'Market Activity Detected' };
    return { level: 'NORMAL', color: '#52c41a', text: 'Normal Market Conditions' };
  }, [marketAnomalies]);

  const connectionStatusIcon = () => {
    if (websocketConnected) {
      return <icons.CheckCircleOutlined style={{ color: '#52c41a' }} />;
    } else {
      return <icons.DisconnectOutlined style={{ color: '#d9d9d9' }} />;
    }
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: compact ? 12 : 16,
    padding: compact ? '8px 12px' : '12px 16px',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 8,
    border: '1px solid rgba(255, 255, 255, 0.1)'
  };

  const statusStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    color: marketStatus.color,
    fontWeight: 600,
    fontSize: compact ? 14 : 16
  };

  const filtersStyle: React.CSSProperties = {
    display: 'flex',
    gap: 8,
    marginBottom: compact ? 8 : 12
  };

  if (compact) {
    // Compact view for sidebar
    return (
      <div style={{ padding: '8px 12px' }}>
        <div style={headerStyle}>
          <div style={statusStyle}>
            <span>📊</span>
            <span>Market</span>
            {connectionStatusIcon()}
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {marketAnomalies.slice(0, 3).map((anomaly: NormalizedMarketAnomaly) => (
              <MarketAnomalyBadge key={anomaly.id} anomaly={anomaly} />
            ))}
          </div>
        </div>

        {marketAnomalies.length > 0 && (
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            {marketAnomalies.slice(0, 5).map((anomaly: NormalizedMarketAnomaly) => (
              <MarketAnomalyCard key={anomaly.id} anomaly={anomaly} compact={true} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Full dashboard view
  return (
    <div style={{ padding: '16px 20px' }}>
      {/* Header with status */}
      <div style={headerStyle}>
        <div style={statusStyle}>
          <span>📊</span>
          <span>{marketStatus.text}</span>
          {connectionStatusIcon()}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: 12 }}>
            {marketAnomalies.length} anomalies
          </span>
          <antd.Button
            size="small"
            icon={<icons.ClearOutlined />}
            onClick={() => setMarketAnomalies([])}
            disabled={marketAnomalies.length === 0}
          >
            Clear
          </antd.Button>
        </div>
      </div>

      {/* Filters */}
      <div style={filtersStyle}>
        <antd.Select
          size="small"
          value={filterSeverity}
          onChange={setFilterSeverity}
          style={{ width: 120 }}
          options={[
            { value: 'ALL', label: 'All Severity' },
            { value: 'CRITICAL', label: 'Critical' },
            { value: 'HIGH', label: 'High' },
            { value: 'MEDIUM', label: 'Medium' },
            { value: 'LOW', label: 'Low' }
          ]}
        />
        <antd.Select
          size="small"
          value={filterType}
          onChange={setFilterType}
          style={{ width: 160 }}
          options={[
            { value: 'ALL', label: 'All Types' },
            { value: 'SYNCHRONIZED_MOVEMENT', label: 'Sync Movement' },
            { value: 'MARKET_STRESS', label: 'Market Stress' },
            { value: 'SECTOR_ANOMALY', label: 'Sector Anomaly' }
          ]}
        />
      </div>

      {/* Connection status */}
      {!websocketConnected && (
        <antd.Alert
          message="Market WebSocket disconnected"
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
        />
      )}

      {/* Anomalies list */}
      <div style={{ maxHeight: 600, overflowY: 'auto' }}>
        {filteredAnomalies.length === 0 ? (
          <antd.Empty
            description={
              <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>
                {websocketConnected ? 'No market anomalies detected' : 'Waiting for connection...'}
              </span>
            }
            style={{ padding: '40px 20px' }}
          />
        ) : (
          filteredAnomalies.map((anomaly: NormalizedMarketAnomaly) => (
            <MarketAnomalyCard key={anomaly.id} anomaly={anomaly} />
          ))
        )}
      </div>
    </div>
  );
}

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
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
      </div>);
    case "HIGH":
      return (<div className="w-6 h-6" style={{ color: 'oklch(82.8% 0.189 84.429)' }}>
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" /></svg>
      </div>);
    case "MEDIUM":
      return (<div className="w-6 h-6 text-yellow-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>
      </div>);
    case "LOW":
      return (<div className="w-6 h-6 text-blue-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>
      </div>);
  }
}

const trendingUp = () => {
  return (<div className="w-6 h-6 text-green-400">
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="M16 7h6v6" /><path d="m22 7-8.5 8.5-5-5L2 17" /></svg>
  </div>);
}

const trendingDown = () => {
  return (<div className="w-6 h-6 text-red-400">
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" ><path d="M16 17h6v-6" /><path d="m22 17-8.5-8.5-5 5L2 7" /></svg>
  </div>);
}



function oldestMs(list: any[]) { return list.length ? (list[list.length - 1]?._timeMs ?? 0) : 0 };

const METHOD_OPTIONS = ['PERCENTAGE_CHANGE', 'Z_SCORE', 'MOVING_AVERAGE_DEVIATION', 'SHORT_HORIZON_SPIKE'] as const satisfies ReadonlyArray<string>;
type MethodOption = (typeof METHOD_OPTIONS)[number];

const SEVERITY_OPTIONS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const satisfies ReadonlyArray<string>;
type SeverityOption = (typeof SEVERITY_OPTIONS)[number];


function getTopMethodRaw(a: NormalizedAlert) {
  return a.top_method || '';
};

function methodLabelFromRaw(raw: string) {
  if (!raw) return '';
  return raw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (l: string) => l.toUpperCase());
};


function getPrice(a: NormalizedAlert): number { return a.current_price };

function getBaseline(a: NormalizedAlert): number { return a.baseline_value };

function getDeltaPct(price: number, baseline: number) {
  return (typeof price === 'number' && typeof baseline === 'number' && isFinite(baseline) && baseline !== 0) ? ((price - baseline) / baseline) * 100 : 0;
};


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
              className={`text-xs font-medium p-1 rounded-sm`}
              style={a.severity === 'CRITICAL' ? {
                color: 'oklch(80.8% 0.114 19.571)',
                backgroundColor: 'oklch(63.7% 0.237 25.331 / 0.20)'
              } : a.severity === 'HIGH' ? {
                color: 'oklch(82.8% 0.189 84.429)',
                backgroundColor: 'oklch(76.9% 0.188 70.08 / 0.20)'
              } : a.severity === 'MEDIUM' ? {
                color: 'oklch(90.5% 0.182 98.111)',
                backgroundColor: 'oklch(79.5% 0.184 86.047 / 0.20)'
              } : a.severity === 'LOW' ? {
                color: 'oklch(80.9% 0.105 251.813)',
                backgroundColor: 'oklch(62.3% 0.214 259.815 / 0.20)'
              } : {}}
            >
              {a.severity.toUpperCase()}
            </div>
          </div>
          <h3 className="font-serif text-lg font-bold text-white">
            <a style={{ cursor: 'pointer' }} onClick={() => api.utils.setActiveSymbol(hyperliquidSymbol)}>{hyperliquidSymbol}</a>
          </h3>
        </div>

        {/* Center Section - Price Information */}
        <div className="flex items-center gap-2">
          <div className="w-32 text-left">
            <div className="text-xl font-bold text-white font-sans">{price}</div>
            <div className="flex items-center gap-2">
              {pct >= 0 ? (
                trendingUp()
              ) : (
                trendingDown()
              )}
              <span
                className={`font-sans font-semibold ${pct >= 0 ? "price-positive" : "price-negative"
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
        </div>

        <div className="flex items-center gap-2">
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
  const [layout, _setLayout] = React.useState<'Glass'>('Glass');
  const [showMarketDashboard, setShowMarketDashboard] = React.useState<boolean>(true);

  const [websocketUrl, setWebsocketUrl] = React.useState<string>('127.0.0.1:3001/ws');
  const [wsFullUrl, setWsFullUrl] = React.useState<string>(`${scheme}://${websocketUrl}`);
  const [httpBaseUrl, setHttpBaseUrl] = React.useState<string>(window.location.protocol + '//127.0.0.1:3001');
  const [websocketConnected, setWebsocketConnected] = React.useState(false);
  const [websocket, setWebsocket] = React.useState<WebSocket | null>(null);
  const [alerts, setAlerts] = React.useState<NormalizedAlert[]>([]);
  const [marketAnomalies, setMarketAnomalies] = React.useState<NormalizedMarketAnomaly[]>([]);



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
        channels: ['alerts','market']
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


  function messageEventListener(this: WebSocket, e: MessageEvent)
    {
      try {
        const msg = JSON.parse(e.data)
        // Ignore control messages
        if (msg?.type === 'welcome' || msg?.type === 'subscribed') return
        // Ignore market-wide anomaly messages (handled by MarketDashboard)
        if (msg?.type && ['SYNCHRONIZED_MOVEMENT','MARKET_STRESS','SECTOR_ANOMALY'].includes(msg.type)) return
        // Only process alert messages that have a symbol
        if (!msg?.symbol || typeof msg.symbol !== 'string') return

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

  function closeEventListener(this: WebSocket, _ev: Event) {
    setWebsocketConnected(false)
    setWebsocket(null)
    toast.error('WebSocket connection closed')
  }

  function errorEventListener(this: WebSocket, _ev: Event) {
    setWebsocketConnected(false)
    setWebsocket(null)
    if (!websocketConnected) {
      toast.error(`[WebSocket] Failed to Connect to ${scheme}` + websocketUrl)
    } else {
      toast.error('[WebSocket] Unknown Error')
    }
  }

  function openEventListener (this: WebSocket) {
    setWebsocketConnected(true)
    setWebsocket(this)
    setAlerts([])
    try { sendWsFilters(this) } catch { }
    // initial backfill with applied filters
    loadHistoryPage(buildFilterParams({ limit: 50 }))
  }

  const addHooks = (ws: WebSocket) => {
    ws.addEventListener('open', openEventListener);
    ws.addEventListener('message', messageEventListener);
    ws.addEventListener('close', closeEventListener);
    ws.addEventListener('error', errorEventListener);
  }

  const disconnectWebsocket = () => {
    if (websocket) {
      websocket.removeEventListener('open', openEventListener);
      websocket.removeEventListener('message', messageEventListener);
      websocket.removeEventListener('close', closeEventListener);
      websocket.removeEventListener('error', errorEventListener);
      setWebsocketConnected(false)
      setWebsocket(null)
    }
  }

  const connectWebsocket = () => {
    if (wssRegex.test(wsFullUrl)) {
      if (websocket) {
        disconnectWebsocket()
      }
      padWebsocket.connect(wsFullUrl, (ws: WebSocket, alreadyConnected: boolean) => {
        addHooks(ws);
        setWebsocket(ws);
        if (alreadyConnected) {
          openEventListener.call(ws)
        }
      })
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
            <antd.Button
              onClick={() => setShowMarketDashboard(!showMarketDashboard)}
              icon={<icons.DashboardOutlined />}
              type={showMarketDashboard ? 'primary' : 'default'}
            >
              Market
            </antd.Button>
            <antd.Button onClick={() => setFilterOpen(true)} icon={<icons.FilterOutlined />}>Filter</antd.Button>
            <antd.Button onClick={loadMore}>Load older</antd.Button>
          </antd.Space>
        </antd.Layout.Header>
        <antd.Layout.Content style={contentStyle}>
          <antd.Row style={{ height: 'calc(100% - 30px)' }}>
            {showMarketDashboard && (
              <antd.Col
                span={8}
                style={{
                  overflow: 'auto',
                  padding: '0 1em',
                  borderRight: '1px solid rgba(255, 255, 255, 0.1)',
                  backgroundColor: 'rgba(0, 0, 0, 0.2)'
                }}
              >
                <MarketDashboard
                  websocketConnected={websocketConnected}
                  marketAnomalies={marketAnomalies}
                  setMarketAnomalies={setMarketAnomalies}
                  maxAnomalies={50}
                />
              </antd.Col>
            )}
            <antd.Col
              span={showMarketDashboard ? 16 : 24}
              style={{ overflow: 'auto', padding: '0 5em', width: '100%' }}
            >
              <antd.List className="alert-list">
                {filteredAlerts.map(a => renderers[layout](a, markPrices, longShortSettings))}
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
