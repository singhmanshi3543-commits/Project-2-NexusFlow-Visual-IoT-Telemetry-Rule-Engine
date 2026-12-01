import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TelemetryDataPoint,
  MetricSeriesConfig,
  DEFAULT_TELEMETRY_SERIES,
} from '../types/telemetry';
import '../styles/TelemetryChart.css';

export interface TelemetryChartProps {
  data: TelemetryDataPoint[];
  metrics?: MetricSeriesConfig[];
  chartType?: 'area' | 'line';
  height?: number;
  title?: string;
  isLive?: boolean;
  maxPoints?: number;
  showLegend?: boolean;
}

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  data,
  metrics = DEFAULT_TELEMETRY_SERIES,
  chartType = 'area',
  height = 320,
  title = 'Real-Time IoT Telemetry Stream',
  isLive = true,
  maxPoints = 60,
  showLegend = true,
}) => {
  // Normalize and slide window over incoming telemetry updates
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return [];
    const normalized = data.map((point) => ({
      ...point,
      energy: point.energy ?? point.energy_consumption,
    }));
    return normalized.length > maxPoints ? normalized.slice(-maxPoints) : normalized;
  }, [data, maxPoints]);

  const latestTimestamp = chartData.length > 0 ? chartData[chartData.length - 1].timestamp : null;

  const formatXAxisTime = (value: string | number) => {
    try {
      const date = new Date(value);
      if (isNaN(date.getTime())) return String(value);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return String(value);
    }
  };

  const renderTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;

    return (
      <div className="telemetry-chart-tooltip">
        <div className="telemetry-chart-tooltip-header">
          {formatXAxisTime(label)}
        </div>
        {payload.map((entry: any, index: number) => {
          const metricConfig = metrics.find((m) => m.key === entry.dataKey);
          const rawValue = typeof entry.value === 'number' ? entry.value : Number(entry.value);
          const formattedVal =
            !isNaN(rawValue) && metricConfig?.formatter
              ? metricConfig.formatter(rawValue)
              : !isNaN(rawValue)
              ? `${rawValue.toFixed(2)} ${metricConfig?.unit || ''}`
              : String(entry.value);

          return (
            <div key={`tooltip-${index}`} className="telemetry-chart-tooltip-row">
              <span className="flex items-center gap-1.5" style={{ color: entry.color }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                <span>{metricConfig?.label || entry.name}</span>
              </span>
              <span className="font-mono font-semibold text-white">
                {formattedVal}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-xl telemetry-chart-container">
      <div className="flex items-center justify-between mb-3 border-b border-slate-800/80 pb-2">
        <div className="flex items-center gap-2">
          {isLive && (
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
            </span>
          )}
          <h4 className="text-sm font-bold text-slate-100">{title}</h4>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
          {latestTimestamp && (
            <span className="text-cyan-400/90">
              Last packet: {formatXAxisTime(latestTimestamp)}
            </span>
          )}
          <span>{chartData.length} readings</span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div
          style={{ height }}
          className="flex flex-col items-center justify-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-lg"
        >
          <span className="w-2 h-2 rounded-full bg-slate-600 animate-pulse mb-2" />
          <span>Waiting for incoming telemetry updates...</span>
        </div>
      ) : (
        <div style={{ width: '100%', height }}>
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'area' ? (
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  {metrics.map((metric) => (
                    <linearGradient
                      key={`gradient-${metric.key}`}
                      id={`grad-${metric.key}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor={metric.color} stopOpacity={0.4} />
                      <stop offset="95%" stopColor={metric.color} stopOpacity={0.0} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="timestamp"
                  tickFormatter={formatXAxisTime}
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip content={renderTooltip} />
                {showLegend && (
                  <Legend
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                    iconType="circle"
                  />
                )}
                {metrics.map((metric) => (
                  <Area
                    key={metric.key}
                    type="monotone"
                    dataKey={metric.key}
                    name={metric.label}
                    stroke={metric.color}
                    strokeWidth={2}
                    fillOpacity={1}
                    fill={`url(#grad-${metric.key})`}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            ) : (
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="timestamp"
                  tickFormatter={formatXAxisTime}
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip content={renderTooltip} />
                {showLegend && (
                  <Legend
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                    iconType="circle"
                  />
                )}
                {metrics.map((metric) => (
                  <Line
                    key={metric.key}
                    type="monotone"
                    dataKey={metric.key}
                    name={metric.label}
                    stroke={metric.color}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

export { DEFAULT_TELEMETRY_SERIES };
