import React from 'react';
import { Wifi, WifiOff, RefreshCw, AlertCircle } from 'lucide-react';
import { useWebSocket, ConnectionState } from '../../contexts/WebSocketContext';
import '../../styles/ConnectionStatus.css';

export interface ConnectionStatusProps {
  showLabel?: boolean;
  showReconnect?: boolean;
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

/**
 * Compact WebSocket connection indicator powered by shared WebSocketContext.
 * Does not create a separate WebSocket connection.
 */
export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({
  showLabel = true,
  showReconnect = true,
  compact = false,
  className = '',
}) => {
  const { connectionStatus, lastError, reconnectAttempt, reconnect } = useWebSocket();
  const meta = STATUS_META[connectionStatus] ?? STATUS_META.disconnected;

  const renderIcon = () => {
    switch (connectionStatus) {
      case 'connected':
        return <Wifi className="nf-conn-icon" aria-hidden="true" />;
      case 'connecting':
        return <RefreshCw className="nf-conn-icon nf-conn-icon--spin" aria-hidden="true" />;
      case 'error':
        return <AlertCircle className="nf-conn-icon" aria-hidden="true" />;
      case 'disconnected':
      default:
        return <WifiOff className="nf-conn-icon" aria-hidden="true" />;
    }
  };

  const tooltip =
    lastError ||
    (connectionStatus === 'connected'
      ? 'Real-time WebSocket stream active'
      : `WebSocket status: ${meta.label}`);

  return (
    <div
      role="status"
      aria-live="polite"
      title={tooltip}
      className={`nf-conn-status nf-conn-status--${connectionStatus} ${
        compact ? 'nf-conn-status--compact' : ''
      } ${className}`.trim()}
    >
      <span
        className={`nf-conn-dot nf-conn-dot--${connectionStatus}`}
        aria-hidden="true"
      />
      {renderIcon()}
      {showLabel && (
        <span className="nf-conn-label">
          {compact ? meta.compactLabel : meta.label}
        </span>
      )}
      {connectionStatus === 'connecting' && reconnectAttempt > 0 && (
        <span className="nf-conn-attempt">#{reconnectAttempt}</span>
      )}
      {showReconnect &&
        (connectionStatus === 'disconnected' || connectionStatus === 'error') && (
          <button
            type="button"
            onClick={reconnect}
            className="nf-conn-retry-btn"
            aria-label="Reconnect WebSocket stream"
          >
            Retry
          </button>
        )}
    </div>
  );
};

export default ConnectionStatus;
