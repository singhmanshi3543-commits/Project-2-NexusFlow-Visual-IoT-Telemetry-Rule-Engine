import { useState, useEffect, useCallback, useMemo } from 'react';
import { useWebSocket } from '../contexts/WebSocketContext';
import {
  TelemetryDataPoint,
  TelemetryAggregatedStats,
  MetricSeriesConfig,
  UseTelemetryOptions,
  UseTelemetryResult,
  DEFAULT_TELEMETRY_SERIES,
} from '../types/telemetry';

/**
 * Normalizes incoming telemetry packet fields so chart series and stats work
 * uniformly across camelCase and snake_case payloads.
 */
export function normalizeTelemetryReading(reading: TelemetryDataPoint): TelemetryDataPoint {
  return {
    ...reading,
    deviceId: reading.deviceId || reading.device_id,
    energy: reading.energy ?? reading.energy_consumption,
  };
}

/**
 * Filters a stream of telemetry packets to a target device ID if provided.
 */
export function filterTelemetryByDevice(
  readings: TelemetryDataPoint[],
  deviceId?: string
): TelemetryDataPoint[] {
  if (!deviceId || deviceId === 'all') {
    return readings.map(normalizeTelemetryReading);
  }
  return readings
    .filter((r) => (r.deviceId || r.device_id) === deviceId)
    .map(normalizeTelemetryReading);
}

/**
 * Appends an incoming telemetry packet into a bounded sliding-window buffer.
 */
export function appendTelemetryReading(
  buffer: TelemetryDataPoint[],
  incoming: TelemetryDataPoint,
  bufferSize = 60,
  deviceId?: string
): TelemetryDataPoint[] {
  const itemDeviceId = incoming.deviceId || incoming.device_id;
  if (deviceId && deviceId !== 'all' && itemDeviceId !== deviceId) {
    return buffer;
  }

  const normalized = normalizeTelemetryReading(incoming);
  const next = [...buffer, normalized];
  return next.length > bufferSize ? next.slice(-bufferSize) : next;
}

/**
 * Computes real-time min, max, average, and current statistics for each metric series.
 */
export function computeTelemetryStats(
  readings: TelemetryDataPoint[],
  seriesConfig: MetricSeriesConfig[] = DEFAULT_TELEMETRY_SERIES
): Record<string, TelemetryAggregatedStats> {
  const result: Record<string, TelemetryAggregatedStats> = {};

  seriesConfig.forEach((cfg) => {
    const values = readings
      .map((r) => r[cfg.key])
      .filter((v): v is number => typeof v === 'number' && !isNaN(v));

    if (values.length === 0) {
      result[cfg.key] = {
        metric: cfg.label,
        current: 0,
        min: 0,
        max: 0,
        avg: 0,
        sampleCount: 0,
        unit: cfg.unit,
      };
      return;
    }

    const current = values[values.length - 1];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = values.reduce((sum, val) => sum + val, 0) / values.length;

    result[cfg.key] = {
      metric: cfg.label,
      current,
      min,
      max,
      avg,
      sampleCount: values.length,
      unit: cfg.unit,
    };
  });

  return result;
}

export function useTelemetry(options: UseTelemetryOptions = {}): UseTelemetryResult {
  const { deviceId, bufferSize = 60 } = options;
  const { isConnected, subscribeTelemetry, recentTelemetryStream } = useWebSocket();

  const [readings, setReadings] = useState<TelemetryDataPoint[]>([]);
  const [latestReading, setLatestReading] = useState<TelemetryDataPoint | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  // Sync with initial/recent stream on mount
  useEffect(() => {
    if (recentTelemetryStream && recentTelemetryStream.length > 0 && readings.length === 0) {
      const filtered = filterTelemetryByDevice(recentTelemetryStream, deviceId);
      const bounded = filtered.slice(-bufferSize);
      setReadings(bounded);
      if (bounded.length > 0) {
        setLatestReading(bounded[bounded.length - 1]);
      }
    }
  }, [recentTelemetryStream, deviceId, bufferSize, readings.length]);

  // Subscribe to live WebSocket streaming updates
  useEffect(() => {
    if (isPaused) return;

    const unsubscribe = subscribeTelemetry((data) => {
      const itemDeviceId = data.deviceId || data.device_id;
      if (deviceId && deviceId !== 'all' && itemDeviceId !== deviceId) {
        return;
      }

      const normalized = normalizeTelemetryReading(data);
      setLatestReading(normalized);
      setReadings((prev) => appendTelemetryReading(prev, normalized, bufferSize, deviceId));
    });

    return () => {
      unsubscribe();
    };
  }, [deviceId, bufferSize, isPaused, subscribeTelemetry]);

  // Compute aggregated metric statistics in real time
  const stats = useMemo<Record<string, TelemetryAggregatedStats>>(
    () => computeTelemetryStats(readings, DEFAULT_TELEMETRY_SERIES),
    [readings]
  );

  const clearReadings = useCallback(() => {
    setReadings([]);
    setLatestReading(null);
  }, []);

  const pause = useCallback(() => setIsPaused(true), []);
  const resume = useCallback(() => setIsPaused(false), []);

  return {
    readings,
    latestReading,
    stats,
    isConnected,
    clearReadings,
    pause,
    resume,
    isPaused,
  };
}
