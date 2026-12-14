import React, { useEffect, useState } from 'react';
import { Wifi, WifiOff, RefreshCw, AlertCircle, Activity } from 'lucide-react';
import {
  useWebSocket,
  ConnectionState,
  ConnectionHealth,
} from '../../contexts/WebSocketContext';
import '../../styles/ConnectionStatus.css';

export interface ConnectionStatusProps {
  showLabel?: boolean;
  showReconnect?: boolean;
  showHealthMetrics?: boolean;
  compact?: boolean;
  className?: string;
}

const STATUS_META: Record<
  ConnectionState,
  { label: string; compactLabel: string }
> = {
  connected: { label: 'WS Connected', compactLabel: 'Live' },
  connecting: { label: 'Connecting...', compactLabel: 'Syncing' },
  disconnected: { label: 'Disconnected', compactLabel: 'Offline' },
  error: { label: 'Stream Error', compactLabel: 'Error' },
};

function getSecondsUntil(targetIso: string | null, nowMs: number): number | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return null;
  const diff = Math.ceil((targetMs - nowMs) / 1000);
  return diff > 0 ? diff : 0;
}

/**
 * Compact, accessible WebSocket connection indicator powered by shared WebSocketContext.
 * Displays health, latency, retry countdown, and manual reconnect without opening a second socket.
 */
export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({
  showLabel = true,
  showReconnect = true,
  showHealthMetrics = true,
  compact = false,
  className = '',
}) => {
  const {
    connectionStatus,
    connectionHealth,
    lastError,
    reconnectAttempt,
    maxReconnectAttempts,
    nextRetryAt,
    connectLatencyMs,
    messagesReceived,
    isStreamStale,
    reconnect,
  } = useWebSocket();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!nextRetryAt) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [nextRetryAt]);

  const meta = STATUS_META[connectionStatus] ?? STATUS_META.disconnected;
  const retryCountdown = getSecondsUntil(nextRetryAt, nowMs);
  const effectiveHealth: ConnectionHealth = isStreamStale ? 'degraded' : connectionHealth;
  const visualModifier =
    connectionStatus === 'connected' && isStreamStale ? 'degraded' : connectionStatus;

  const displayLabel =
    connectionStatus === 'connected' && isStreamStale
      ? compact
        ? 'Stale'
        : 'Stream Stale'
      : compact
      ? meta.compactLabel
      : meta.label;

  const renderIcon = () => {
    switch (connectionStatus) {
      case 'connected':
        return isStreamStale ? (
          <Activity className="nf-conn-icon" aria-hidden="true" />
        ) : (
          <Wifi className="nf-conn-icon" aria-hidden="true" />
        );
      case 'connecting':
        return <RefreshCw className="nf-conn-icon nf-conn-icon--spin" aria-hidden="true" />;
      case 'error':
        return <AlertCircle className="nf-conn-icon" aria-hidden="true" />;
      case 'disconnected':
      default:
        return <WifiOff className="nf-conn-icon" aria-hidden="true" />;
    }
  };

  const healthSummary = [
    `Status: ${displayLabel}`,
    `Health: ${effectiveHealth}`,
    connectLatencyMs !== null ? `Latency: ${connectLatencyMs}ms` : null,
    messagesReceived > 0 ? `Frames: ${messagesReceived}` : null,
    lastError ? `Error: ${lastError}` : null,
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={connectionStatus === 'connecting'}
      aria-label={healthSummary}
      title={healthSummary}
      className={`nf-conn-status nf-conn-status--${visualModifier} ${
        compact ? 'nf-conn-status--compact' : ''
      } ${className}`.trim()}
    >
      <span
        className={`nf-conn-dot nf-conn-dot--${visualModifier}`}
        aria-hidden="true"
      />
      {renderIcon()}
      {showLabel && <span className="nf-conn-label">{displayLabel}</span>}

      {showHealthMetrics &&
        connectionStatus === 'connected' &&
        !compact &&
        connectLatencyMs !== null && (
          <span className="nf-conn-meta">{connectLatencyMs}ms</span>
        )}

      {reconnectAttempt > 0 && connectionStatus !== 'connected' && (
        <span className="nf-conn-attempt">
          #{reconnectAttempt}/{maxReconnectAttempts}
          {retryCountdown !== null && retryCountdown > 0 ? ` (${retryCountdown}s)` : ''}
        </span>
      )}

      {showReconnect &&
        (connectionStatus === 'disconnected' || connectionStatus === 'error') && (
          <button
            type="button"
            onClick={reconnect}
            className="nf-conn-retry-btn"
            aria-label={`Reconnect WebSocket stream${
              lastError ? `. Last error: ${lastError}` : ''
            }`}
          >
            Retry
          </button>
        )}
    </div>
  );
};

export default ConnectionStatus;
