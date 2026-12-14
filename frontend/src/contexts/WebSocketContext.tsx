import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import { TelemetryReading, Alert, NodeExecutionEvent } from '../types';
import { GraphStatusEvent, RuleMatchedEvent } from '../types/execution';
import {
  websocketClient,
  ConnectionState,
  ConnectionHealth,
  WebSocketMessage,
  WebSocketStatusSnapshot,
} from '../services/websocketClient';

export type { ConnectionState, ConnectionHealth };

export interface ToastAlert {
  id: number | string;
  message: string;
  severity: 'critical' | 'warning' | 'info';
  timestamp: string;
}

export interface WebSocketContextType {
  isConnected: boolean;
  connectionStatus: ConnectionState;
  connectionHealth: ConnectionHealth;
  lastError: string | null;
  reconnectAttempt: number;
  maxReconnectAttempts: number;
  nextRetryAt: string | null;
  lastConnectedAt: string | null;
  lastMessageTimestamp: string | null;
  connectLatencyMs: number | null;
  messagesReceived: number;
  isStreamStale: boolean;
  reconnect: () => void;
  latestReadings: Record<string, TelemetryReading>; // deviceId -> reading
  recentTelemetryStream: TelemetryReading[];
  activeToasts: ToastAlert[];
  nodeExecutions: Record<string, NodeExecutionEvent>; // nodeId -> latest event
  graphStatuses: Record<string, GraphStatusEvent>; // graphId -> latest status event
  removeToast: (id: number | string) => void;
  subscribeTelemetry: (callback: (data: TelemetryReading) => void) => () => void;
  subscribeAlerts: (callback: (alert: Alert) => void) => () => void;
  subscribeNodeExecution: (callback: (event: NodeExecutionEvent) => void) => () => void;
  subscribeGraphStatus: (callback: (event: GraphStatusEvent) => void) => () => void;
  subscribeRuleMatched: (callback: (event: RuleMatchedEvent) => void) => () => void;
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

type RawTelemetryRecord = Record<string, unknown> & {
  deviceId?: string;
  device_id?: string;
  device_name?: string;
  temperature?: number | string;
  humidity?: number | string;
  energy_consumption?: number | string;
  energy?: number | string;
  air_quality?: number | string;
  aqi?: number | string;
  is_abnormal?: boolean;
  timestamp?: string;
  telemetry?: RawTelemetryRecord;
  metadata?: {
    deviceId?: string;
    deviceType?: string;
    location?: string;
  };
  measurements?: {
    temperature?: number | string;
    humidity?: number | string;
    energy?: number | string;
    aqi?: number | string;
  };
};

function normalizeTelemetryPayload(
  raw: unknown,
  fallbackTimestamp?: string
): TelemetryReading | null {
  if (!raw || typeof raw !== 'object') return null;

  const candidate = raw as RawTelemetryRecord;
  // Backend 'new_telemetry' wraps payload as { telemetry: broadcastPayload }
  const payload: RawTelemetryRecord =
    !candidate.deviceId &&
    !candidate.device_id &&
    candidate.telemetry &&
    typeof candidate.telemetry === 'object'
      ? candidate.telemetry
      : candidate;

  const devId: string | undefined =
    payload.deviceId || payload.device_id || payload.metadata?.deviceId;
  if (!devId) return null;

  const measurements = payload.measurements || {};
  const temperature = Number(payload.temperature ?? measurements.temperature ?? 0);
  const humidity = Number(payload.humidity ?? measurements.humidity ?? 0);
  const energyConsumption = Number(
    payload.energy_consumption ?? payload.energy ?? measurements.energy ?? 0
  );
  const airQuality = Number(payload.air_quality ?? payload.aqi ?? measurements.aqi ?? 0);

  return {
    ...(payload as Partial<TelemetryReading>),
    deviceId: devId,
    device_id: devId,
    device_name: payload.device_name || payload.metadata?.deviceId || devId,
    temperature,
    humidity,
    energy_consumption: energyConsumption,
    energy: payload.energy !== undefined ? Number(payload.energy) : energyConsumption,
    air_quality: airQuality,
    aqi: payload.aqi !== undefined ? Number(payload.aqi) : airQuality,
    is_abnormal:
      typeof payload.is_abnormal === 'boolean'
        ? payload.is_abnormal
        : temperature > 80 || airQuality > 150,
    timestamp: payload.timestamp || fallbackTimestamp || new Date().toISOString(),
  };
}

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [statusSnapshot, setStatusSnapshot] = useState<WebSocketStatusSnapshot>(() =>
    websocketClient.getSnapshot()
  );
  const [latestReadings, setLatestReadings] = useState<Record<string, TelemetryReading>>({});
  const [recentTelemetryStream, setRecentTelemetryStream] = useState<TelemetryReading[]>([]);
  const [activeToasts, setActiveToasts] = useState<ToastAlert[]>([]);
  const [nodeExecutions, setNodeExecutions] = useState<Record<string, NodeExecutionEvent>>({});
  const [graphStatuses, setGraphStatuses] = useState<Record<string, GraphStatusEvent>>({});

  const telemetrySubscribers = useRef<Set<(data: TelemetryReading) => void>>(new Set());
  const alertSubscribers = useRef<Set<(alert: Alert) => void>>(new Set());
  const nodeSubscribers = useRef<Set<(event: NodeExecutionEvent) => void>>(new Set());
  const graphStatusSubscribers = useRef<Set<(event: GraphStatusEvent) => void>>(new Set());
  const ruleMatchedSubscribers = useRef<Set<(event: RuleMatchedEvent) => void>>(new Set());
  const lastTelemetryTimestampByDevice = useRef<Map<string, string>>(new Map());

  const removeToast = useCallback((id: number | string) => {
    setActiveToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const subscribeTelemetry = useCallback((callback: (data: TelemetryReading) => void) => {
    telemetrySubscribers.current.add(callback);
    return () => {
      telemetrySubscribers.current.delete(callback);
    };
  }, []);

  const subscribeAlerts = useCallback((callback: (alert: Alert) => void) => {
    alertSubscribers.current.add(callback);
    return () => {
      alertSubscribers.current.delete(callback);
    };
  }, []);

  const subscribeNodeExecution = useCallback((callback: (event: NodeExecutionEvent) => void) => {
    nodeSubscribers.current.add(callback);
    return () => {
      nodeSubscribers.current.delete(callback);
    };
  }, []);

  const subscribeGraphStatus = useCallback((callback: (event: GraphStatusEvent) => void) => {
    graphStatusSubscribers.current.add(callback);
    return () => {
      graphStatusSubscribers.current.delete(callback);
    };
  }, []);

  const subscribeRuleMatched = useCallback((callback: (event: RuleMatchedEvent) => void) => {
    ruleMatchedSubscribers.current.add(callback);
    return () => {
      ruleMatchedSubscribers.current.delete(callback);
    };
  }, []);

  const reconnect = useCallback(() => {
    websocketClient.reconnect();
  }, []);

  useEffect(() => {
    const unsubStatus = websocketClient.subscribeStatus((nextSnapshot) => {
      setStatusSnapshot(nextSnapshot);
    });

    const unsubMessages = websocketClient.subscribeMessages((data: WebSocketMessage) => {
      const evtName = data.event;

      // 1. Telemetry updates (supports both 'telemetry:update' and legacy 'new_telemetry')
      if (evtName === 'telemetry:update' || evtName === 'new_telemetry') {
        const reading = normalizeTelemetryPayload(data.data ?? data.telemetry, data.timestamp);
        if (reading) {
          const devId = reading.deviceId || reading.device_id;

          // Backend ingestSingle broadcasts both 'telemetry:update' and 'new_telemetry'
          // with the same timestamp; skip duplicate 'new_telemetry' frame for the same reading.
          const lastTs = lastTelemetryTimestampByDevice.current.get(devId);
          if (evtName === 'new_telemetry' && lastTs === reading.timestamp) {
            return;
          }
          lastTelemetryTimestampByDevice.current.set(devId, reading.timestamp);

          setLatestReadings(prev => ({
            ...prev,
            [devId]: reading,
          }));
          setRecentTelemetryStream(prev => {
            const next = [...prev, reading];
            return next.slice(-60); // keep last 60 streaming points
          });
          telemetrySubscribers.current.forEach(cb => cb(reading));
        }
      }

      // 2. Alert notifications
      if (evtName === 'alert:created' || evtName === 'new_alert') {
        const rawAlert = (data.data || data.alert) as (Partial<Alert> & { deviceId?: string }) | undefined;
        if (rawAlert) {
          const alert: Alert = {
            ...(rawAlert as Alert),
            device_id: rawAlert.device_id || rawAlert.deviceId || '',
          };
          const newToast: ToastAlert = {
            id: alert.id || Date.now(),
            message: alert.message,
            severity: alert.severity,
            timestamp: new Date().toLocaleTimeString(),
          };
          setActiveToasts(prev => [newToast, ...prev].slice(0, 5));
          alertSubscribers.current.forEach(cb => cb(alert));
        }
      }

      // 3. Visual Node execution events for live canvas glow & wires
      if (evtName === 'node:execution') {
        const execEvent = data.data as NodeExecutionEvent | undefined;
        if (execEvent && execEvent.nodeId) {
          setNodeExecutions(prev => ({
            ...prev,
            [execEvent.nodeId]: execEvent,
          }));
          nodeSubscribers.current.forEach(cb => cb(execEvent));
        }
      }

      // 4. Pipeline lifecycle events ('graph:activated' | 'graph:status')
      if (evtName === 'graph:activated' || evtName === 'graph:status') {
        const statusEvt = data.data as GraphStatusEvent | undefined;
        if (statusEvt && statusEvt.graphId) {
          const normalized: GraphStatusEvent = {
            ...statusEvt,
            timestamp: statusEvt.timestamp || data.timestamp,
          };
          setGraphStatuses(prev => ({
            ...prev,
            [normalized.graphId]: normalized,
          }));
          graphStatusSubscribers.current.forEach(cb => cb(normalized));
        }
      }

      // 5. Rule threshold match events
      if (evtName === 'rule:matched') {
        const matchEvt = data.data as RuleMatchedEvent | undefined;
        if (matchEvt && matchEvt.nodeId) {
          ruleMatchedSubscribers.current.forEach(cb => cb(matchEvt));
        }
      }
    });

    websocketClient.acquire();

    return () => {
      unsubMessages();
      unsubStatus();
      telemetrySubscribers.current.clear();
      alertSubscribers.current.clear();
      nodeSubscribers.current.clear();
      graphStatusSubscribers.current.clear();
      ruleMatchedSubscribers.current.clear();
      lastTelemetryTimestampByDevice.current.clear();
      websocketClient.release();
    };
  }, []);

  const isConnected = statusSnapshot.status === 'connected';

  const contextValue = useMemo<WebSocketContextType>(
    () => ({
      isConnected,
      connectionStatus: statusSnapshot.status,
      connectionHealth: statusSnapshot.health,
      lastError: statusSnapshot.lastError,
      reconnectAttempt: statusSnapshot.reconnectAttempt,
      maxReconnectAttempts: statusSnapshot.maxReconnectAttempts,
      nextRetryAt: statusSnapshot.nextRetryAt,
      lastConnectedAt: statusSnapshot.lastConnectedAt,
      lastMessageTimestamp: statusSnapshot.lastMessageAt,
      connectLatencyMs: statusSnapshot.connectLatencyMs,
      messagesReceived: statusSnapshot.messagesReceived,
      isStreamStale: statusSnapshot.isStale,
      reconnect,
      latestReadings,
      recentTelemetryStream,
      activeToasts,
      nodeExecutions,
      graphStatuses,
      removeToast,
      subscribeTelemetry,
      subscribeAlerts,
      subscribeNodeExecution,
      subscribeGraphStatus,
      subscribeRuleMatched,
    }),
    [
      isConnected,
      statusSnapshot,
      reconnect,
      latestReadings,
      recentTelemetryStream,
      activeToasts,
      nodeExecutions,
      graphStatuses,
      removeToast,
      subscribeTelemetry,
      subscribeAlerts,
      subscribeNodeExecution,
      subscribeGraphStatus,
      subscribeRuleMatched,
    ]
  );

  return (
    <WebSocketContext.Provider value={contextValue}>
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocket = () => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
};
