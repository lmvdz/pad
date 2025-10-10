import * as React from 'react';

const { antd, icons } = api;

interface VisualizationRowConfig {
  id: string;
  name: string;
  enabled: boolean;
}

interface TradeMonitorControlsProps {
  selectedSymbol: string;
  onSymbolChange: (symbol: string) => void;
  showTradeMonitor: boolean;
  onToggleTradeMonitor: (show: boolean) => void;
  websocketConnected: boolean;
  visualizationRows?: VisualizationRowConfig[];
  onRowToggle?: (rowId: string, enabled: boolean) => void;
  performanceStats?: {
    frameTime: number;
    activeTicks: number;
    poolSize: number;
    tickRate: number;
  };
  debugMode?: boolean;
  onToggleDebug?: (debug: boolean) => void;
  aggregationInterval?: string;
  onAggregationIntervalChange?: (value: string) => void;
  timeWindowMs?: number;
  onTimeWindowChange?: (value: number) => void;
}

export const TradeMonitorControls: React.FC<TradeMonitorControlsProps> = ({
  selectedSymbol,
  onSymbolChange,
  showTradeMonitor,
  onToggleTradeMonitor,
  websocketConnected,
  visualizationRows,
  onRowToggle,
  performanceStats,
  debugMode,
  onToggleDebug,
  aggregationInterval = '1s',
  onAggregationIntervalChange,
  timeWindowMs = 60000,
  onTimeWindowChange
}) => {
  const [showStats, setShowStats] = React.useState(false);
  const [showRowControls, setShowRowControls] = React.useState(false);

  const symbolOptions = [
    { value: 'BTCUSDT', label: 'BTC/USDT' },
    { value: 'ETHUSDT', label: 'ETH/USDT' },
    { value: 'BNBUSDT', label: 'BNB/USDT' },
    { value: 'ADAUSDT', label: 'ADA/USDT' },
    { value: 'SOLUSDT', label: 'SOL/USDT' },
    { value: 'ALL', label: 'All Symbols' }
  ];

  return (
    <div>
      {/* Main Controls */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '8px 16px',
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        borderRadius: '8px',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        marginBottom: showRowControls ? '8px' : '16px'
      }}>
      {/* Toggle Button */}
      <antd.Button
        onClick={() => onToggleTradeMonitor(!showTradeMonitor)}
        icon={<icons.LineChartOutlined />}
        type={showTradeMonitor ? 'primary' : 'default'}
        size="small"
      >
        Live Ticks
      </antd.Button>

      {/* Symbol Selector */}
      <antd.Select
        value={selectedSymbol}
        onChange={onSymbolChange}
        style={{ width: 140 }}
        size="small"
        disabled={!showTradeMonitor || !websocketConnected}
        placeholder="Select Symbol"
      >
        {symbolOptions.map(option => (
          <antd.Select.Option key={option.value} value={option.value}>
            {option.label}
          </antd.Select.Option>
        ))}
      </antd.Select>

      {/* Connection Status */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '12px',
        color: websocketConnected ? '#52c41a' : '#ff4d4f'
      }}>
        <div style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: websocketConnected ? '#52c41a' : '#ff4d4f'
        }} />
        {websocketConnected ? 'Connected' : 'Disconnected'}
      </div>

      {/* Row Controls Toggle */}
      {showTradeMonitor && visualizationRows && (
        <antd.Button
          onClick={() => setShowRowControls(!showRowControls)}
          icon={<icons.SettingOutlined />}
          size="small"
          type={showRowControls ? 'primary' : 'default'}
        >
          Rows
        </antd.Button>
      )}

      {/* Performance Stats Toggle */}
      {showTradeMonitor && (
        <antd.Button
          onClick={() => setShowStats(!showStats)}
          icon={<icons.DashboardOutlined />}
          size="small"
          type={showStats ? 'primary' : 'default'}
        >
          Stats
        </antd.Button>
      )}

      {/* Aggregation Interval */}
      {showTradeMonitor && (
        <antd.Select
          value={aggregationInterval}
          onChange={(val) => onAggregationIntervalChange?.(val)}
          style={{ width: 90 }}
          size="small"
          disabled={!websocketConnected}
        >
          {['100ms','250ms','500ms','1s','2s','5s'].map(opt => (
            <antd.Select.Option key={opt} value={opt}>{opt}</antd.Select.Option>
          ))}
        </antd.Select>
      )}

      {/* Time Window (History Length) */}
      {showTradeMonitor && (
        <antd.Select
          value={timeWindowMs}
          onChange={(val) => onTimeWindowChange?.(Number(val))}
          style={{ width: 120 }}
          size="small"
          disabled={!websocketConnected}
        >
          {[
            { label: '5s', value: 5000 },
            { label: '10s', value: 10000 },
            { label: '15s', value: 15000 },
            { label: '30s', value: 30000 },
            { label: '45s', value: 45000 },
            { label: '60s', value: 60000 },
          ].map(opt => (
            <antd.Select.Option key={opt.value} value={opt.value}>{opt.label}</antd.Select.Option>
          ))}
        </antd.Select>
      )}

      {/* Debug Mode Toggle */}
      {showTradeMonitor && typeof onToggleDebug === 'function' && (
        <antd.Checkbox
          checked={!!debugMode}
          onChange={(e) => onToggleDebug?.(e.target.checked)}
          style={{ color: 'rgba(255, 255, 255, 0.8)', fontSize: '11px' }}
        >
          Debug
        </antd.Checkbox>
      )}

      {/* Performance Stats Display */}
      {showStats && performanceStats && (
        <div style={{
          display: 'flex',
          gap: '16px',
          fontSize: '11px',
          color: 'rgba(255, 255, 255, 0.7)',
          marginLeft: '16px',
          padding: '4px 8px',
          backgroundColor: 'rgba(255, 255, 255, 0.05)',
          borderRadius: '4px'
        }}>
          <span>Frame: {performanceStats.frameTime.toFixed(1)}ms</span>
          <span>Ticks: {performanceStats.activeTicks}</span>
          <span>Pool: {performanceStats.poolSize}</span>
          <span>Rate: {performanceStats.tickRate.toFixed(1)}/s</span>
        </div>
      )}

      {/* Help Icon */}
      <antd.Tooltip
        title={
          <div>
            <div><strong>TealStreet Real-Time Trade Monitor</strong></div>
            <div style={{ marginTop: '8px' }}>
              <div>• <span style={{ color: '#52c41a' }}>Green</span>: Buy ticks (price increase)</div>
              <div>• <span style={{ color: '#ff4d4f' }}>Red</span>: Sell ticks (price decrease)</div>
              <div>• <span style={{ color: '#888' }}>Gray</span>: Neutral ticks</div>
              <div>• Thick lines: Aggressive trades</div>
              <div>• Line height: Volume indicator</div>
            </div>
            <div style={{ marginTop: '8px', fontSize: '11px', opacity: 0.8 }}>
              Data scrolls right-to-left over 5-second window
            </div>
          </div>
        }
        placement="bottomRight"
      >
        <antd.Button
          icon={<icons.QuestionCircleOutlined />}
          size="small"
          type="text"
          style={{ color: 'rgba(255, 255, 255, 0.5)' }}
        />
      </antd.Tooltip>
      </div>

      {/* Row Controls Panel */}
      {showRowControls && visualizationRows && onRowToggle && (
        <div style={{
          padding: '12px 16px',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          borderRadius: '8px',
          border: '1px solid rgba(255, 255, 255, 0.05)',
          marginBottom: '16px'
        }}>
          <div style={{
            fontSize: '12px',
            color: 'rgba(255, 255, 255, 0.7)',
            marginBottom: '8px',
            fontWeight: '600'
          }}>
            Visualization Rows
          </div>
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px'
          }}>
            {visualizationRows.map(row => (
              <antd.Checkbox
                key={row.id}
                checked={row.enabled}
                onChange={(e) => onRowToggle(row.id, e.target.checked)}
                style={{
                  color: 'rgba(255, 255, 255, 0.8)',
                  fontSize: '11px'
                }}
              >
                {row.name}
              </antd.Checkbox>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default TradeMonitorControls;
