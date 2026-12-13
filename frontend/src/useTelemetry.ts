import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Device, TelemetryReading } from '../types';
import { api } from '../services/api';
import { useWebSocket, ConnectionState } from '../contexts/WebSocketContext';

export interface UseTelemetryOptions {
  deviceId?: string;
  fetchInitial?: boolean;
}

export interface UseTelemetryResult {
  readingsByDevice: Record<string, TelemetryReading>;
  readingsList: TelemetryReading[];
  latestReading: TelemetryReading | null;
  stream: TelemetryReading[];
  devices: Device[];
  isLoading: boolean;
  isRefreshing: boolean;
  hasData: boolean;
  error: string | null;
  isConnected: boolean;
  connectionStatus: ConnectionState;
  lastError: string | null;
  reconnectAttempt: number;
  lastUpdated: string | null;
  reconnect: () => void;
  refresh: () => Promise<void>;
}

/**
 * Reusable live telemetry hook backed by the shared WebSocketContext.
 * Does not create a separate WebSocket connection and never fabricates telemetry.
 */
export function useTelemetry(options: UseTelemetryOptions = {}): UseTelemetryResult {
  const { deviceId, fetchInitial = true } = options;

  const {
    isConnected,
    connectionStatus,
    lastError,
    reconnectAttempt,
    lastMessageTimestamp,
    reconnect,
    latestReadings: wsLatestReadings,
    recentTelemetryStream,
  } = useWebSocket();

  const [initialReadings, setInitialReadings] = useState<Record<string, TelemetryReading>>({});
  const [devices, setDevices] = useState<Device[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(fetchInitial);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadInitialData = useCallback(
    async (isManualRefresh = false) => {
      if (!fetchInitial) {
        if (isMountedRef.current) setIsLoading(false);
        return;
      }

      if (isMountedRef.current) {
        if (isManualRefresh) {
          setIsRefreshing(true);
        } else {
          setIsLoading(true);
        }
      }

      try {
        const [latestRes, devicesRes] = await Promise.allSettled([
          api.getLatestTelemetry(deviceId && deviceId !== 'all' ? deviceId : undefined),
          api.getDevices(),
        ]);

        if (!isMountedRef.current) return;

        let fetchErr: string | null = null;

        if (latestRes.status === 'fulfilled' && Array.isArray(latestRes.value)) {
          const mapped: Record<string, TelemetryReading> = {};
          for (const item of latestRes.value) {
            const devId = item.deviceId || item.device_id;
            if (devId) {
              mapped[devId] = {
                ...item,
                deviceId: devId,
                device_id: devId,
                device_name: item.device_name || devId,
                energy_consumption: item.energy_consumption ?? item.energy ?? 0,
                air_quality: item.air_quality ?? item.aqi ?? 0,
                is_abnormal:
                  typeof item.is_abnormal === 'boolean'
                    ? item.is_abnormal
                    : Number(item.temperature) > 80 ||
                      Number(item.air_quality ?? item.aqi ?? 0) > 150,
              };
            }
          }
          setInitialReadings(mapped);
        } else if (latestRes.status === 'rejected') {
          fetchErr =
            latestRes.reason instanceof Error
              ? latestRes.reason.message
              : 'Unable to fetch initial telemetry';
        }

        if (devicesRes.status === 'fulfilled' && Array.isArray(devicesRes.value)) {
          setDevices(devicesRes.value);
        }

        setError(fetchErr);
      } catch (err) {
        if (isMountedRef.current) {
          setError(err instanceof Error ? err.message : 'Unable to load telemetry');
        }
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [deviceId, fetchInitial]
  );

  useEffect(() => {
    loadInitialData(false);
  }, [loadInitialData]);

  // Live WebSocket readings always take precedence over initial API snapshot
  const readingsByDevice = useMemo(() => {
    const merged: Record<string, TelemetryReading> = { ...initialReadings };
    for (const [devId, wsReading] of Object.entries(wsLatestReadings)) {
      if (!devId) continue;
      if (deviceId && deviceId !== 'all' && devId !== deviceId) continue;
      merged[devId] = wsReading;
    }
    return merged;
  }, [initialReadings, wsLatestReadings, deviceId]);

  const readingsList = useMemo(() => {
    return Object.values(readingsByDevice).sort((a, b) => {
      const timeA = Date.parse(a.timestamp || '') || 0;
      const timeB = Date.parse(b.timestamp || '') || 0;
      return timeB - timeA;
    });
  }, [readingsByDevice]);

  const stream = useMemo(() => {
    if (!deviceId || deviceId === 'all') {
      return recentTelemetryStream;
    }
    return recentTelemetryStream.filter(
      (item) => (item.deviceId || item.device_id) === deviceId
    );
  }, [recentTelemetryStream, deviceId]);

  const latestReading = useMemo(() => {
    if (deviceId && deviceId !== 'all') {
      return readingsByDevice[deviceId] ?? null;
    }
    if (stream.length > 0) {
      return stream[stream.length - 1];
    }
    return readingsList[0] ?? null;
  }, [deviceId, readingsByDevice, stream, readingsList]);

  const lastUpdated = useMemo(() => {
    return latestReading?.timestamp ?? lastMessageTimestamp ?? null;
  }, [latestReading, lastMessageTimestamp]);

  const hasData = readingsList.length > 0 || stream.length > 0;

  // Clear loading once live WebSocket telemetry arrives or connection settles
  const effectiveLoading = isLoading && !hasData && connectionStatus === 'connecting';

  const refresh = useCallback(async () => {
    await loadInitialData(true);
  }, [loadInitialData]);

  return {
    readingsByDevice,
    readingsList,
    latestReading,
    stream,
    devices,
    isLoading: effectiveLoading,
    isRefreshing,
    hasData,
    error,
    isConnected,
    connectionStatus,
    lastError,
    reconnectAttempt,
    lastUpdated,
    reconnect,
    refresh,
  };
}
