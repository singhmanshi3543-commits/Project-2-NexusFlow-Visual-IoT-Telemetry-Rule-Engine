import React from 'react';
import {
  Thermometer,
  Droplets,
  Zap,
  Wind,
  Activity,
  Cpu,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { SensorStatus, ExtendedSensorStatus } from './SensorStatus';

export type SensorMetricType =
  | 'temperature'
  | 'humidity'
  | 'energy'
  | 'energy_consumption'
  | 'aqi'
  | 'air_quality'
  | 'generic'
  | string;

export interface SensorMetricCardProps {
  sensorName: string;
  sensorType?: SensorMetricType;
  value?: number | string | null;
  unit?: string;
  status?: ExtendedSensorStatus | string | null;
  deviceId?: string;
  location?: string;
  timestamp?: string | null;
  precision?: number;
  isAbnormal?: boolean;
  subtitle?: string;
  minLabel?: string;
  maxLabel?: string;
  onClick?: () => void;
  isSelected?: boolean;
  className?: string;
}

interface MetricVisualConfig {
  defaultUnit: string;
  accentText: string;
  iconBg: string;
  borderAccent: string;
  renderIcon: () => React.ReactNode;
}

function getMetricVisualConfig(type?: SensorMetricType): MetricVisualConfig {
  switch ((type || '').toLowerCase()) {
    case 'temperature':
      return {
        defaultUnit: '°C',
        accentText: 'text-red-400',
        iconBg: 'bg-red-500/15 border-red-500/30 text-red-400',
        borderAccent: 'hover:border-red-500/40',
        renderIcon: () => <Thermometer className="w-4 h-4" aria-hidden="true" />,
      };
    case 'humidity':
      return {
        defaultUnit: '%',
        accentText: 'text-blue-400',
        iconBg: 'bg-blue-500/15 border-blue-500/30 text-blue-400',
        borderAccent: 'hover:border-blue-500/40',
        renderIcon: () => <Droplets className="w-4 h-4" aria-hidden="true" />,
      };
    case 'energy':
    case 'energy_consumption':
      return {
        defaultUnit: 'kWh',
        accentText: 'text-amber-400',
        iconBg: 'bg-amber-500/15 border-amber-500/30 text-amber-400',
        borderAccent: 'hover:border-amber-500/40',
        renderIcon: () => <Zap className="w-4 h-4" aria-hidden="true" />,
      };
    case 'aqi':
    case 'air_quality':
      return {
        defaultUnit: 'AQI',
        accentText: 'text-cyan-400',
        iconBg: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400',
        borderAccent: 'hover:border-cyan-500/40',
        renderIcon: () => <Wind className="w-4 h-4" aria-hidden="true" />,
      };
    case 'industrial':
    case 'multisensor':
      return {
        defaultUnit: '',
        accentText: 'text-purple-400',
        iconBg: 'bg-purple-500/15 border-purple-500/30 text-purple-400',
        borderAccent: 'hover:border-purple-500/40',
        renderIcon: () => <Cpu className="w-4 h-4" aria-hidden="true" />,
      };
    default:
      return {
        defaultUnit: '',
        accentText: 'text-cyan-400',
        iconBg: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400',
        borderAccent: 'hover:border-cyan-500/40',
        renderIcon: () => <Activity className="w-4 h-4" aria-hidden="true" />,
      };
  }
}

function formatReadingValue(
  value: number | string | null | undefined,
  precision: number
): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return value.toFixed(precision);
  }
  const parsed = Number(value);
  if (!Number.isNaN(parsed) && Number.isFinite(parsed) && String(value).trim() !== '') {
    return parsed.toFixed(precision);
  }
  return String(value);
}

function formatTimestamp(ts?: string | null): string {
  if (!ts) return 'Awaiting data';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return 'Awaiting data';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const SensorMetricCard: React.FC<SensorMetricCardProps> = ({
  sensorName,
  sensorType = 'generic',
  value,
  unit,
  status,
  deviceId,
  location,
  timestamp,
  precision = 1,
  isAbnormal = false,
  subtitle,
  minLabel,
  maxLabel,
  onClick,
  isSelected = false,
  className = '',
}) => {
  const visual = getMetricVisualConfig(sensorType);
  const formattedValue = formatReadingValue(value, precision);
  const hasReading = formattedValue !== null;
  const resolvedUnit = unit !== undefined ? unit : visual.defaultUnit;
  const resolvedStatus: ExtendedSensorStatus | string =
    status ?? (isAbnormal ? 'abnormal' : hasReading ? 'online' : 'unknown');

  const cardInteractiveClass = onClick ? 'cursor-pointer' : '';
  const borderClass = isAbnormal
    ? 'border-red-500/50 bg-red-950/15'
    : isSelected
    ? 'border-cyan-500/60 ring-1 ring-cyan-500/30'
    : `border-nexus-border ${visual.borderAccent}`;

  return (
    <article
      onClick={onClick}
      className={`nf-metric-card bg-nexus-card border rounded-2xl p-4 sm:p-5 transition-all duration-200 flex flex-col justify-between gap-3 ${borderClass} ${cardInteractiveClass} ${className}`.trim()}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 ${visual.iconBg}`}
          >
            {visual.renderIcon()}
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 truncate">
              {sensorName}
            </h3>
            {(deviceId || location || subtitle) && (
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {subtitle || [deviceId, location].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>
        </div>

        <SensorStatus status={resolvedStatus} lastUpdated={timestamp} />
      </div>

      {/* Main Value Display */}
      <div className="flex items-baseline justify-between gap-2 pt-1">
        {hasReading ? (
          <div className="flex items-baseline gap-1.5">
            <span
              className={`text-2xl sm:text-3xl font-extrabold font-mono tracking-tight ${
                isAbnormal ? 'text-red-400' : visual.accentText
              }`}
            >
              {formattedValue}
            </span>
            {resolvedUnit && (
              <span className="text-xs font-semibold text-slate-400">
                {resolvedUnit}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-slate-500">--</span>
            <span className="text-xs text-slate-500">Reading unavailable</span>
          </div>
        )}

        {isAbnormal && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-400">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            Threshold
          </span>
        )}
      </div>

      {/* Footer Metadata */}
      <div className="pt-2.5 border-t border-nexus-border/70 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1 truncate">
          <Clock className="w-3 h-3 text-slate-500 flex-shrink-0" aria-hidden="true" />
          <span className="font-mono">{formatTimestamp(timestamp)}</span>
        </span>
        {(minLabel || maxLabel) && (
          <span className="font-mono text-[10px] text-slate-400 truncate">
            {[minLabel, maxLabel].filter(Boolean).join(' / ')}
          </span>
        )}
      </div>
    </article>
  );
};

export default SensorMetricCard;
