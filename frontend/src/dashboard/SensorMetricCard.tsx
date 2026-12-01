import React, { useEffect, useRef, useState } from 'react';
import { TrendingUp, TrendingDown, Minus, Activity, AlertTriangle } from 'lucide-react';
import { TelemetryAggregatedStats } from '../types/telemetry';

export interface SensorMetricCardProps {
  title: string;
  metricKey: string;
  value: number | null | undefined;
  unit: string;
  color?: string;
  stats?: TelemetryAggregatedStats;
  thresholdMax?: number;
  thresholdMin?: number;
  icon?: React.ReactNode;
  lastUpdated?: string | number;
  isLive?: boolean;
}

export const SensorMetricCard: React.FC<SensorMetricCardProps> = ({
  title,
  value,
  unit,
  color = '#06B6D4',
  stats,
  thresholdMax,
  thresholdMin,
  icon,
  lastUpdated,
  isLive = true,
}) => {
  const prevValueRef = useRef<number | null>(null);
  const [delta, setDelta] = useState<number>(0);
  const [pulseUpdate, setPulseUpdate] = useState(false);

  useEffect(() => {
    if (typeof value === 'number' && !isNaN(value)) {
      if (prevValueRef.current !== null) {
        setDelta(value - prevValueRef.current);
      }
      prevValueRef.current = value;
      setPulseUpdate(true);
      const timer = setTimeout(() => setPulseUpdate(false), 600);
      return () => clearTimeout(timer);
    }
  }, [value, lastUpdated]);

  const isAlert =
    typeof value === 'number' &&
    ((thresholdMax !== undefined && value > thresholdMax) ||
      (thresholdMin !== undefined && value < thresholdMin));

  const formattedValue =
    typeof value === 'number' && !isNaN(value) ? value.toFixed(1) : '--';

  const renderTrendBadge = () => {
    if (Math.abs(delta) < 0.05) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-slate-400 font-mono">
          <Minus className="w-3 h-3" />
          0.0
        </span>
      );
    }

    const isPositive = delta > 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-mono font-medium ${
          isPositive ? 'text-amber-400' : 'text-emerald-400'
        }`}
      >
        {isPositive ? (
          <TrendingUp className="w-3 h-3" />
        ) : (
          <TrendingDown className="w-3 h-3" />
        )}
        {isPositive ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
      </span>
    );
  };

  return (
    <div
      className={`rounded-xl border p-4 transition-all duration-300 bg-slate-900/90 shadow-lg ${
        isAlert
          ? 'border-rose-500/70 shadow-rose-500/10'
          : pulseUpdate
          ? 'border-cyan-400/60 shadow-cyan-500/10'
          : 'border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-800/80 border border-slate-700/60"
            style={{ color }}
          >
            {icon || <Activity className="w-4 h-4" />}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {title}
            </p>
            {lastUpdated && (
              <p className="text-[10px] text-slate-500 font-mono">
                {new Date(lastUpdated).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isAlert && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <AlertTriangle className="w-3 h-3" />
              THRESHOLD
            </span>
          )}
          {isLive && (
            <span
              className={`w-2 h-2 rounded-full transition-transform duration-300 ${
                pulseUpdate ? 'scale-150 bg-cyan-300' : 'bg-cyan-500/70'
              }`}
              title="Live streaming metric"
            />
          )}
        </div>
      </div>

      <div className="flex items-baseline justify-between mt-3">
        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-bold font-mono text-white tracking-tight">
            {formattedValue}
          </span>
          <span className="text-xs font-medium text-slate-400">{unit}</span>
        </div>
        {renderTrendBadge()}
      </div>

      {stats && stats.sampleCount > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-slate-800/80 text-[11px]">
          <div>
            <span className="text-slate-500 block">MIN</span>
            <span className="font-mono text-slate-300 font-medium">
              {stats.min.toFixed(1)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">AVG</span>
            <span className="font-mono text-slate-300 font-medium">
              {stats.avg.toFixed(1)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">MAX</span>
            <span className="font-mono text-slate-300 font-medium">
              {stats.max.toFixed(1)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
