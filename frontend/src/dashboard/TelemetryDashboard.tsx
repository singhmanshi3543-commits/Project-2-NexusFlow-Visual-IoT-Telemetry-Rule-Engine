import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  RefreshCw,
  Radio,
  AlertTriangle,
  WifiOff,
  Clock,
  MapPin,
  GitBranch,
} from 'lucide-react';
import { Device, TelemetryReading } from '../types';
import { useTelemetry } from '../hooks/useTelemetry';
import { useWebSocket } from '../contexts/WebSocketContext';
import { ConnectionStatus } from '../components/common/ConnectionStatus';
import { ErrorMessage } from '../components/common/ErrorMessage';
import { SensorMetricCard } from './SensorMetricCard';
import { SensorStatus } from './SensorStatus';
import '../styles/TelemetryDashboard.css';

export interface TelemetryDashboardProps {
  initialDeviceId?: string;
  onDeviceFilterChange?: (deviceId: string) => void;
  onNavigateToRules?: () => void;
}

export type TelemetryStatusFilter = 'all' | 'online' | 'abnormal' | 'stale';

interface CombinedDeviceView {
  deviceId: string;
  name: string;
  type: string;
  location: string;
  status: string;
  isStale: boolean;
  lastSeen: string | null;
  reading: TelemetryReading | null;
}

function formatShortTime(ts?: string | null): string {
  if (!ts) return 'No data';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return 'No data';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatMetricCell(val: number | undefined | null, unit: string): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '--';
  return `${val.toFixed(1)} ${unit}`.trim();
}

function computeRange(
  stream: TelemetryReading[],
  extractor: (r: TelemetryReading) => number | undefined
): { minLabel?: string; maxLabel?: string } {
  const vals = stream
    .map(extractor)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (vals.length === 0) return {};
  return {
    minLabel: `Min ${Math.min(...vals).toFixed(1)}`,
    maxLabel: `Max ${Math.max(...vals).toFixed(1)}`,
  };
}

interface DeviceMatrixCardProps {
  device: CombinedDeviceView;
  isSelected: boolean;
  onSelect: (deviceId: string) => void;
}

const DeviceMatrixCard: React.FC<DeviceMatrixCardProps> = React.memo(
  ({ device: dev, isSelected, onSelect }) => {
    const r = dev.reading;
    const isAbn = Boolean(r?.is_abnormal);

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(dev.deviceId)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(dev.deviceId);
          }
        }}
        className={`nf-device-card ${
          isSelected ? 'nf-device-card--selected' : ''
        } ${isAbn ? 'nf-device-card--abnormal' : ''}`.trim()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="font-mono text-xs font-bold text-cyan-400 block">
              {dev.deviceId}
            </span>
            <h3 className="text-sm font-bold text-white truncate">{dev.name}</h3>
            <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 truncate">
              <MapPin className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
              <span>
                {dev.location} &bull; {dev.type}
              </span>
            </p>
          </div>

          <SensorStatus status={dev.status} lastUpdated={dev.lastSeen} />
        </div>

        <div className="nf-device-readings">
          <div className="nf-device-reading-cell">
            <span className="text-[10px] uppercase text-slate-400 block">Temp</span>
            <span className="text-xs font-bold font-mono text-red-400">
              {formatMetricCell(r?.temperature, '°C')}
            </span>
          </div>
          <div className="nf-device-reading-cell">
            <span className="text-[10px] uppercase text-slate-400 block">Humidity</span>
            <span className="text-xs font-bold font-mono text-blue-400">
              {formatMetricCell(r?.humidity, '%')}
            </span>
          </div>
          <div className="nf-device-reading-cell">
            <span className="text-[10px] uppercase text-slate-400 block">Energy</span>
            <span className="text-xs font-bold font-mono text-amber-400">
              {formatMetricCell(r ? r.energy_consumption ?? r.energy : null, 'kWh')}
            </span>
          </div>
          <div className="nf-device-reading-cell">
            <span className="text-[10px] uppercase text-slate-400 block">AQI</span>
            <span className="text-xs font-bold font-mono text-cyan-400">
              {formatMetricCell(r ? r.air_quality ?? r.aqi : null, '')}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-nexus-border/60">
          <span>{dev.isStale ? 'Stale update' : 'Updated'}</span>
          <span className="font-mono">{formatShortTime(dev.lastSeen)}</span>
        </div>
      </div>
    );
  }
);

DeviceMatrixCard.displayName = 'DeviceMatrixCard';

interface StreamPacketRowProps {
  packet: TelemetryReading;
}

const StreamPacketRow: React.FC<StreamPacketRowProps> = React.memo(({ packet }) => {
  const devId = packet.deviceId || packet.device_id;
  return (
    <tr className={packet.is_abnormal ? 'bg-red-950/20' : ''}>
      <td className="font-mono text-slate-300">{formatShortTime(packet.timestamp)}</td>
      <td className="font-semibold text-white">{packet.device_name || devId}</td>
      <td className="font-mono text-red-400">{formatMetricCell(packet.temperature, '°C')}</td>
      <td className="font-mono text-blue-400">{formatMetricCell(packet.humidity, '%')}</td>
      <td className="font-mono text-amber-400">
        {formatMetricCell(packet.energy_consumption ?? packet.energy, 'kWh')}
      </td>
      <td className="font-mono text-cyan-400">
        {formatMetricCell(packet.air_quality ?? packet.aqi, 'AQI')}
      </td>
      <td className="text-right">
        <SensorStatus status={packet.is_abnormal ? 'abnormal' : 'normal'} />
      </td>
    </tr>
  );
});

StreamPacketRow.displayName = 'StreamPacketRow';

export const TelemetryDashboard: React.FC<TelemetryDashboardProps> = ({
  initialDeviceId = 'all',
  onDeviceFilterChange,
  onNavigateToRules,
}) => {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(initialDeviceId);
  const [statusFilter, setStatusFilter] = useState<TelemetryStatusFilter>('all');
  const [dismissedError, setDismissedError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDeviceId(initialDeviceId);
  }, [initialDeviceId]);

  const updateSelectedDevice = React.useCallback(
    (nextId: string) => {
      setSelectedDeviceId(nextId);
      onDeviceFilterChange?.(nextId);
    },
    [onDeviceFilterChange]
  );

  const { graphStatuses, nodeExecutions } = useWebSocket();
  const activePipelinesCount = useMemo(
    () =>
      Object.values(graphStatuses).filter((g) => g.status === 'active').length,
    [graphStatuses]
  );
  const liveExecutedNodesCount = useMemo(
    () => Object.keys(nodeExecutions).length,
    [nodeExecutions]
  );

  const {
    readingsByDevice,
    readingsList,
    stream,
    devices,
    staleByDevice,
    isDataStale,
    summary,
    isLoading,
    isRefreshing,
    hasData,
    error,
    isConnected,
    connectionStatus,
    lastError,
    lastUpdated,
    reconnect,
    refresh,
  } = useTelemetry();

  const activeErrorMessage =
    !isConnected && lastError
      ? lastError
      : error && error !== dismissedError
      ? error
      : null;

  // Merge API device inventory with any devices discovered from live WebSocket packets
  const deviceEntries: CombinedDeviceView[] = useMemo(() => {
    const map = new Map<string, CombinedDeviceView>();

    for (const dev of devices) {
      const id = dev.deviceId || dev.id;
      if (!id) continue;
      const reading = readingsByDevice[id] || null;
      const isStale = Boolean(reading && staleByDevice[id]);
      const resolvedStatus = reading
        ? reading.is_abnormal
          ? 'abnormal'
          : isStale
          ? 'stale'
          : 'online'
        : dev.status || 'unknown';
      map.set(id, {
        deviceId: id,
        name: dev.name || id,
        type: dev.type || 'industrial',
        location: dev.location || 'Facility Floor',
        status: resolvedStatus,
        isStale,
        lastSeen: reading?.timestamp || dev.last_seen || null,
        reading,
      });
    }

    for (const [id, reading] of Object.entries(readingsByDevice)) {
      if (!map.has(id)) {
        const isStale = Boolean(staleByDevice[id]);
        map.set(id, {
          deviceId: id,
          name: reading.device_name || id,
          type: 'multisensor',
          location: 'Live Telemetry Stream',
          status: reading.is_abnormal ? 'abnormal' : isStale ? 'stale' : 'online',
          isStale,
          lastSeen: reading.timestamp || null,
          reading,
        });
      }
    }

    return Array.from(map.values());
  }, [devices, readingsByDevice, staleByDevice]);

  const filteredDeviceEntries = useMemo(() => {
    if (statusFilter === 'all') return deviceEntries;
    return deviceEntries.filter((d) => d.status === statusFilter);
  }, [deviceEntries, statusFilter]);

  const handleToggleDeviceSelection = React.useCallback(
    (devId: string) => {
      const next = selectedDeviceId === devId ? 'all' : devId;
      updateSelectedDevice(next);
    },
    [selectedDeviceId, updateSelectedDevice]
  );

  // Resolve the reading currently highlighted in the top SensorMetricCard grid
  const activeReading: TelemetryReading | null = useMemo(() => {
    if (selectedDeviceId !== 'all') {
      return readingsByDevice[selectedDeviceId] ?? null;
    }
    if (stream.length > 0) {
      return stream[stream.length - 1];
    }
    return readingsList[0] ?? null;
  }, [selectedDeviceId, readingsByDevice, stream, readingsList]);

  const activeDeviceInfo: Device | undefined = useMemo(() => {
    const targetId =
      selectedDeviceId !== 'all'
        ? selectedDeviceId
        : activeReading?.deviceId || activeReading?.device_id;
    if (!targetId) return undefined;
    return devices.find((d) => (d.deviceId || d.id) === targetId);
  }, [selectedDeviceId, activeReading, devices]);

  const filteredStream = useMemo(() => {
    if (selectedDeviceId === 'all') return stream;
    return stream.filter(
      (r) => (r.deviceId || r.device_id) === selectedDeviceId
    );
  }, [stream, selectedDeviceId]);

  const tempRange = useMemo(
    () => computeRange(filteredStream, (r) => r.temperature),
    [filteredStream]
  );
  const humRange = useMemo(
    () => computeRange(filteredStream, (r) => r.humidity),
    [filteredStream]
  );
  const energyRange = useMemo(
    () =>
      computeRange(
        filteredStream,
        (r) => r.energy_consumption ?? r.energy
      ),
    [filteredStream]
  );
  const aqiRange = useMemo(
    () => computeRange(filteredStream, (r) => r.air_quality ?? r.aqi),
    [filteredStream]
  );

  const onlineDevicesCount = deviceEntries.filter(
    (d) => d.status === 'online' || d.status === 'abnormal'
  ).length;
  const abnormalCount = readingsList.filter((r) => r.is_abnormal).length;

  const activeDeviceLabel =
    selectedDeviceId !== 'all'
      ? activeDeviceInfo?.name || selectedDeviceId
      : activeReading
      ? `Latest: ${activeDeviceInfo?.name || activeReading.device_name || activeReading.device_id}`
      : 'No active source';

  const activeReadingId = activeReading?.deviceId || activeReading?.device_id;
  const isActiveReadingStale = Boolean(activeReadingId && staleByDevice[activeReadingId]);

  const cardBaseStatus = activeReading
    ? activeReading.is_abnormal
      ? 'abnormal'
      : isConnected && !isActiveReadingStale
      ? 'online'
      : 'stale'
    : activeDeviceInfo?.status || (isConnected ? 'unknown' : 'offline');

  return (
    <section className="nf-dashboard" aria-label="Telemetry Dashboard">
      {/* Header */}
      <header className="nf-dashboard-header">
        <div className="nf-dashboard-title-group">
          <span className="nf-dashboard-eyebrow">
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            NexusFlow Real-Time Telemetry
          </span>
          <h1 className="nf-dashboard-title">IoT Sensor Telemetry Dashboard</h1>
          <p className="nf-dashboard-subtitle">
            Live multi-sensor device readings, health status, and WebSocket stream telemetry
          </p>
        </div>

        <div className="nf-dashboard-controls">
          <ConnectionStatus />

          <select
            aria-label="Filter by sensor device"
            value={selectedDeviceId}
            onChange={(e) => updateSelectedDevice(e.target.value)}
            className="nf-dashboard-select"
          >
            <option value="all">All Devices ({deviceEntries.length})</option>
            {deviceEntries.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.deviceId} — {dev.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void refresh()}
            disabled={isRefreshing}
            className="nf-dashboard-btn"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          {onNavigateToRules && (
            <button
              type="button"
              onClick={onNavigateToRules}
              className="nf-dashboard-btn nf-dashboard-btn--primary"
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Flow Studio
                {activePipelinesCount > 0 ? ` (${activePipelinesCount} Live)` : ''}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Fleet Summary Strip */}
      <div className="nf-summary-grid">
        <div className="nf-summary-tile">
          <div>
            <span className="nf-summary-label">Reporting Devices</span>
            <span className="nf-summary-value">{deviceEntries.length}</span>
          </div>
          <Cpu className="w-5 h-5 text-cyan-400" aria-hidden="true" />
        </div>

        <div className="nf-summary-tile">
          <div>
            <span className="nf-summary-label">Online Sensors</span>
            <span className="nf-summary-value text-emerald-400">
              {onlineDevicesCount}
            </span>
          </div>
          <Activity className="w-5 h-5 text-emerald-400" aria-hidden="true" />
        </div>

        <div className="nf-summary-tile">
          <div>
            <span className="nf-summary-label">Abnormal Alerts</span>
            <span
              className={`nf-summary-value ${
                abnormalCount > 0 ? 'text-red-400' : 'text-slate-200'
              }`}
            >
              {abnormalCount}
            </span>
          </div>
          <AlertTriangle
            className={`w-5 h-5 ${
              abnormalCount > 0 ? 'text-red-400' : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
        </div>

        <div className="nf-summary-tile">
          <div>
            <span className="nf-summary-label">Last Packet</span>
            <span className="text-sm font-bold font-mono text-slate-200">
              {formatShortTime(lastUpdated)}
              {isDataStale && hasData ? ' (Stale)' : ''}
            </span>
          </div>
          <Clock
            className={`w-5 h-5 ${isDataStale ? 'text-amber-400' : 'text-blue-400'}`}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Fleet Averages & Rule Engine Execution Summary Bar */}
      {(summary.reportingCount > 0 || activePipelinesCount > 0 || liveExecutedNodesCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-nexus-card/70 border border-nexus-border text-xs text-slate-300">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[11px]">
              Fleet Averages ({summary.reportingCount} reporting):
            </span>
            {(activePipelinesCount > 0 || liveExecutedNodesCount > 0) && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono">
                {activePipelinesCount} pipeline{activePipelinesCount === 1 ? '' : 's'} active
                {liveExecutedNodesCount > 0 ? ` • ${liveExecutedNodesCount} nodes evaluated` : ''}
              </span>
            )}
          </div>
          {summary.reportingCount > 0 && (
            <div className="flex flex-wrap items-center gap-4 font-mono">
              <span>
                Temp:{' '}
                <strong className="text-red-400">
                  {summary.avgTemperature !== null ? `${summary.avgTemperature}°C` : '--'}
                </strong>
              </span>
              <span>
                Hum:{' '}
                <strong className="text-blue-400">
                  {summary.avgHumidity !== null ? `${summary.avgHumidity}%` : '--'}
                </strong>
              </span>
              <span>
                Total Energy:{' '}
                <strong className="text-amber-400">
                  {summary.totalEnergy !== null ? `${summary.totalEnergy} kWh` : '--'}
                </strong>
              </span>
              <span>
                Peak AQI:{' '}
                <strong className="text-cyan-400">
                  {summary.maxAqi !== null ? `${summary.maxAqi}` : '--'}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Non-blocking Error Feedback */}
      {activeErrorMessage && (hasData || deviceEntries.length > 0) && (
        <ErrorMessage
          compact
          severity={isConnected ? 'warning' : 'error'}
          title={isConnected ? 'Telemetry Snapshot Warning' : 'Telemetry Stream Disconnected'}
          message={activeErrorMessage}
          timestamp={lastUpdated ?? undefined}
          onRetry={() => {
            if (!isConnected) {
              reconnect();
            } else {
              void refresh();
            }
          }}
          retryLabel={isConnected ? 'Retry Fetch' : 'Reconnect'}
          onDismiss={
            isConnected && error
              ? () => setDismissedError(error)
              : undefined
          }
        />
      )}

      {/* Loading / Empty / Live Content */}
      {isLoading ? (
        <div className="space-y-4" role="status" aria-live="polite" aria-label="Loading live telemetry">
          <div className="nf-metrics-grid">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-36 rounded-2xl bg-nexus-card/70 border border-nexus-border animate-pulse p-5 flex flex-col justify-between"
              >
                <div className="h-3 w-28 rounded bg-slate-700/70" />
                <div className="h-7 w-24 rounded bg-slate-700/80" />
                <div className="h-2.5 w-36 rounded bg-slate-800" />
              </div>
            ))}
          </div>
          <div className="nf-empty-state">
            <div className="nf-empty-icon">
              <RefreshCw className="w-6 h-6 animate-spin" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-white">
              Connecting to Telemetry Stream...
            </h2>
            <p className="text-xs text-slate-400 max-w-md">
              Waiting for initial sensor inventory and live WebSocket telemetry packets.
            </p>
          </div>
        </div>
      ) : !hasData && deviceEntries.length === 0 ? (
        <div className="nf-empty-state">
          <div className="nf-empty-icon">
            {isConnected ? (
              <Radio className="w-6 h-6" aria-hidden="true" />
            ) : (
              <WifiOff className="w-6 h-6 text-amber-400" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-base font-bold text-white">
            {isConnected
              ? 'No Telemetry Readings Available Yet'
              : 'Telemetry Stream Unavailable'}
          </h2>
          <p className="text-xs text-slate-400 max-w-md">
            {isConnected
              ? 'WebSocket connected to NexusFlow Hub. Waiting for devices or the IoT simulator to emit telemetry.'
              : 'Unable to reach live telemetry stream. Ensure the NexusFlow backend server is running and reconnect.'}
          </p>
          {(error || (!isConnected && lastError)) && (
            <div className="w-full max-w-lg text-left">
              <ErrorMessage
                compact
                severity={isConnected ? 'warning' : 'error'}
                title={isConnected ? 'Telemetry Fetch Warning' : 'WebSocket Connection Error'}
                message={!isConnected && lastError ? lastError : error}
                onRetry={!isConnected ? reconnect : () => void refresh()}
                retryLabel={!isConnected ? 'Reconnect' : 'Retry Fetch'}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
            {connectionStatus !== 'connected' && (
              <button
                type="button"
                onClick={reconnect}
                className="nf-dashboard-btn nf-dashboard-btn--primary"
              >
                Reconnect WebSocket
              </button>
            )}
            <button
              type="button"
              onClick={() => void refresh()}
              className="nf-dashboard-btn"
            >
              Retry Fetch
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Primary Metric Cards Section */}
          <div className="nf-section">
            <div className="nf-section-header">
              <h2 className="nf-section-title">
                <Activity className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                Live Sensor Metrics
              </h2>
              <div className="flex items-center gap-2">
                <span className="nf-section-meta">{activeDeviceLabel}</span>
                {selectedDeviceId !== 'all' && (
                  <button
                    type="button"
                    onClick={() => updateSelectedDevice('all')}
                    className="nf-dashboard-btn"
                  >
                    All Devices
                  </button>
                )}
              </div>
            </div>

            <div className="nf-metrics-grid">
              <SensorMetricCard
                sensorName="Temperature"
                sensorType="temperature"
                value={activeReading?.temperature ?? null}
                unit="°C"
                status={
                  activeReading && activeReading.temperature > 80
                    ? 'abnormal'
                    : cardBaseStatus
                }
                deviceId={activeReading?.deviceId || activeReading?.device_id}
                location={activeDeviceInfo?.location}
                timestamp={activeReading?.timestamp}
                isAbnormal={Boolean(
                  activeReading && activeReading.temperature > 80
                )}
                minLabel={tempRange.minLabel}
                maxLabel={tempRange.maxLabel}
              />

              <SensorMetricCard
                sensorName="Humidity"
                sensorType="humidity"
                value={activeReading?.humidity ?? null}
                unit="%"
                status={
                  activeReading && activeReading.humidity < 20
                    ? 'warning'
                    : cardBaseStatus
                }
                deviceId={activeReading?.deviceId || activeReading?.device_id}
                location={activeDeviceInfo?.location}
                timestamp={activeReading?.timestamp}
                minLabel={humRange.minLabel}
                maxLabel={humRange.maxLabel}
              />

              <SensorMetricCard
                sensorName="Energy Consumption"
                sensorType="energy"
                value={
                  activeReading
                    ? activeReading.energy_consumption ?? activeReading.energy ?? null
                    : null
                }
                unit="kWh"
                status={cardBaseStatus}
                deviceId={activeReading?.deviceId || activeReading?.device_id}
                location={activeDeviceInfo?.location}
                timestamp={activeReading?.timestamp}
                minLabel={energyRange.minLabel}
                maxLabel={energyRange.maxLabel}
              />

              <SensorMetricCard
                sensorName="Air Quality Index"
                sensorType="aqi"
                value={
                  activeReading
                    ? activeReading.air_quality ?? activeReading.aqi ?? null
                    : null
                }
                unit="AQI"
                status={
                  activeReading &&
                  (activeReading.air_quality ?? activeReading.aqi ?? 0) > 150
                    ? 'abnormal'
                    : cardBaseStatus
                }
                deviceId={activeReading?.deviceId || activeReading?.device_id}
                location={activeDeviceInfo?.location}
                timestamp={activeReading?.timestamp}
                isAbnormal={Boolean(
                  activeReading &&
                    (activeReading.air_quality ?? activeReading.aqi ?? 0) > 150
                )}
                minLabel={aqiRange.minLabel}
                maxLabel={aqiRange.maxLabel}
              />
            </div>
          </div>

          {/* Device Fleet Matrix */}
          <div className="nf-section">
            <div className="nf-section-header">
              <h2 className="nf-section-title">
                <Cpu className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                Connected Sensor Devices
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'online', 'abnormal', 'stale'] as TelemetryStatusFilter[]).map(
                  (filterVal) => (
                    <button
                      key={filterVal}
                      type="button"
                      aria-pressed={statusFilter === filterVal}
                      onClick={() => setStatusFilter(filterVal)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize border transition-colors ${
                        statusFilter === filterVal
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                          : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {filterVal}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredDeviceEntries.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center bg-nexus-card/50 border border-nexus-border rounded-xl">
                No sensor devices match the &ldquo;{statusFilter}&rdquo; filter.
              </p>
            ) : (
              <div className="nf-devices-grid">
                {filteredDeviceEntries.map((dev) => (
                  <DeviceMatrixCard
                    key={dev.deviceId}
                    device={dev}
                    isSelected={selectedDeviceId === dev.deviceId}
                    onSelect={handleToggleDeviceSelection}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Live Incoming Packet Feed */}
          <div className="nf-stream-panel">
            <div className="nf-section-header mb-3">
              <h2 className="nf-section-title">
                <Clock className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                Recent Live Telemetry Packets
              </h2>
              <span className="nf-section-meta">
                Showing {Math.min(filteredStream.length, 10)} of {filteredStream.length} buffered
              </span>
            </div>

            {filteredStream.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No live WebSocket packets buffered in this session yet. Waiting for incoming telemetry...
              </p>
            ) : (
              <div className="nf-stream-table-wrap">
                <table className="nf-stream-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Device</th>
                      <th>Temp</th>
                      <th>Humidity</th>
                      <th>Energy</th>
                      <th>AQI</th>
                      <th className="text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStream
                      .slice(-10)
                      .reverse()
                      .map((packet, idx) => {
                        const devId = packet.deviceId || packet.device_id;
                        return (
                          <StreamPacketRow
                            key={`${devId}-${packet.timestamp}-${idx}`}
                            packet={packet}
                          />
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};

export default TelemetryDashboard;
