import React from 'react';
import { DeviceStatus } from '../types';

export type ExtendedSensorStatus =
  | DeviceStatus
  | 'normal'
  | 'warning'
  | 'abnormal'
  | 'critical'
  | 'stale'
  | 'unknown';

export interface SensorStatusProps {
  status?: ExtendedSensorStatus | string | null;
  label?: string;
  size?: 'sm' | 'md';
  showDot?: boolean;
  lastUpdated?: string | null;
  className?: string;
}

interface StatusStyle {
  text: string;
  badgeClass: string;
  dotClass: string;
  pulse: boolean;
}

const STATUS_MAP: Record<string, StatusStyle> = {
  online: {
    text: 'Online',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dotClass: 'bg-emerald-400',
    pulse: true,
  },
  normal: {
    text: 'Normal',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dotClass: 'bg-emerald-400',
    pulse: true,
  },
  offline: {
    text: 'Offline',
    badgeClass: 'bg-slate-800/80 text-slate-400 border-slate-700',
    dotClass: 'bg-slate-500',
    pulse: false,
  },
  degraded: {
    text: 'Degraded',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    dotClass: 'bg-amber-400',
    pulse: true,
  },
  warning: {
    text: 'Warning',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    dotClass: 'bg-amber-400',
    pulse: true,
  },
  abnormal: {
    text: 'Abnormal',
    badgeClass: 'bg-red-500/20 text-red-400 border-red-500/40',
    dotClass: 'bg-red-400',
    pulse: true,
  },
  critical: {
    text: 'Critical',
    badgeClass: 'bg-red-500/20 text-red-400 border-red-500/40',
    dotClass: 'bg-red-400',
    pulse: true,
  },
  stale: {
    text: 'Stale',
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    dotClass: 'bg-amber-400',
    pulse: false,
  },
  unknown: {
    text: 'Unknown',
    badgeClass: 'bg-slate-800/70 text-slate-400 border-slate-700/80',
    dotClass: 'bg-slate-500',
    pulse: false,
  },
};

export const SensorStatus: React.FC<SensorStatusProps> = ({
  status,
  label,
  size = 'sm',
  showDot = true,
  lastUpdated,
  className = '',
}) => {
  const normalized = (status || 'unknown').toString().toLowerCase();
  const style = STATUS_MAP[normalized] || {
    text: status ? String(status) : 'Unknown',
    badgeClass: STATUS_MAP.unknown.badgeClass,
    dotClass: STATUS_MAP.unknown.dotClass,
    pulse: false,
  };

  const sizeClass =
    size === 'md'
      ? 'px-2.5 py-1 text-xs gap-1.5'
      : 'px-2 py-0.5 text-[10px] gap-1.5';

  const titleText = lastUpdated
    ? `${label || style.text} • Last update: ${new Date(lastUpdated).toLocaleTimeString()}`
    : label || style.text;

  return (
    <span
      role="status"
      title={titleText}
      className={`inline-flex items-center rounded-full border font-semibold uppercase tracking-wider whitespace-nowrap ${sizeClass} ${style.badgeClass} ${className}`.trim()}
    >
      {showDot && (
        <span
          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${style.dotClass} ${
            style.pulse ? 'animate-pulse' : ''
          }`}
          aria-hidden="true"
        />
      )}
      <span>{label || style.text}</span>
    </span>
  );
};

export default SensorStatus;
