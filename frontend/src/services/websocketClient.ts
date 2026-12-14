export type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export type ConnectionHealth = 'healthy' | 'degraded' | 'connecting' | 'offline';

export interface WebSocketMessage<T = unknown> {
  event: string;
  data?: T;
  telemetry?: T;
  alert?: T;
  url?: string;
  message?: string;
  timestamp?: string;
}

export interface WebSocketStatusSnapshot {
  status: ConnectionState;
  health: ConnectionHealth;
  lastError: string | null;
  reconnectAttempt: number;
  maxReconnectAttempts: number;
  nextRetryAt: string | null;
  lastConnectedAt: string | null;
  lastMessageAt: string | null;
  connectLatencyMs: number | null;
  messagesReceived: number;
  isStale: boolean;
}

type MessageListener = (message: WebSocketMessage) => void;
type StatusListener = (snapshot: WebSocketStatusSnapshot) => void;

const BASE_RECONNECT_DELAY_MS = 3000;
const MAX_RECONNECT_DELAY_MS = 30000;
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_JITTER_MS = 500;
const CONNECT_TIMEOUT_MS = 10000;
const HEARTBEAT_CHECK_INTERVAL_MS = 15000;
const STALE_STREAM_THRESHOLD_MS = 45000;

export function resolveWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  return `${protocol}//${host}/ws`;
}

/**
 * Singleton WebSocket client aligned with NexusFlow backend WebSocketHub (/ws).
 * Uses consumer reference counting to avoid duplicate WebSocket connections,
 * enforces connect timeouts, monitors stream staleness, and recovers on network online events.
 */
class WebSocketClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private consumers = 0;
  private shouldReconnect = false;
  private hadError = false;
  private networkListenersAttached = false;
  private connectStartedAt: number | null = null;

  private messageListeners: Set<MessageListener> = new Set();
  private statusListeners: Set<StatusListener> = new Set();

  private snapshot: WebSocketStatusSnapshot = {
    status: 'disconnected',
    health: 'offline',
    lastError: null,
    reconnectAttempt: 0,
    maxReconnectAttempts: MAX_RECONNECT_ATTEMPTS,
    nextRetryAt: null,
    lastConnectedAt: null,
    lastMessageAt: null,
    connectLatencyMs: null,
    messagesReceived: 0,
    isStale: false,
  };

  getSnapshot(): WebSocketStatusSnapshot {
    return { ...this.snapshot };
  }

  subscribeMessages(listener: MessageListener): () => void {
    if (!this.messageListeners.has(listener)) {
      this.messageListeners.add(listener);
    }
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  subscribeStatus(listener: StatusListener): () => void {
    const alreadySubscribed = this.statusListeners.has(listener);
    if (!alreadySubscribed) {
      this.statusListeners.add(listener);
    }
    listener(this.getSnapshot());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  acquire(): void {
    this.consumers += 1;
    this.shouldReconnect = true;
    this.attachNetworkListeners();
    this.startHeartbeatMonitor();
    this.connect();
  }

  release(): void {
    this.consumers = Math.max(0, this.consumers - 1);
    if (this.consumers === 0) {
      this.disconnect();
    }
  }

  reconnect(): void {
    this.shouldReconnect = true;
    this.clearReconnectTimer();
    this.clearConnectTimeout();
    this.teardownSocket();
    this.updateSnapshot({
      status: 'connecting',
      health: 'connecting',
      lastError: null,
      reconnectAttempt: 0,
      nextRetryAt: null,
      isStale: false,
    });
    this.connect();
  }

  connect(): void {
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.updateSnapshot({
        status: 'disconnected',
        health: 'offline',
        lastError: 'Browser offline. Waiting for network recovery...',
        nextRetryAt: null,
      });
      return;
    }

    this.clearReconnectTimer();
    this.clearConnectTimeout();
    this.hadError = false;
    this.connectStartedAt = Date.now();
    this.updateSnapshot({
      status: 'connecting',
      health: 'connecting',
      nextRetryAt: null,
    });

    try {
      const wsUrl = resolveWebSocketUrl();
      const ws = new WebSocket(wsUrl);
      this.socket = ws;

      this.connectTimeoutTimer = setTimeout(() => {
        if (this.socket !== ws || ws.readyState !== WebSocket.CONNECTING) return;
        this.hadError = true;
        this.updateSnapshot({
          status: 'error',
          health: 'offline',
          lastError: `WebSocket connection timed out after ${CONNECT_TIMEOUT_MS / 1000}s.`,
        });
        ws.close();
      }, CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        if (this.socket !== ws) return;
        this.clearConnectTimeout();
        this.hadError = false;
        const latency =
          this.connectStartedAt !== null ? Math.max(1, Date.now() - this.connectStartedAt) : null;
        this.connectStartedAt = null;
        this.updateSnapshot({
          status: 'connected',
          health: 'healthy',
          lastError: null,
          reconnectAttempt: 0,
          nextRetryAt: null,
          lastConnectedAt: new Date().toISOString(),
          connectLatencyMs: latency,
          isStale: false,
        });
      };

      ws.onmessage = (event: MessageEvent) => {
        if (this.socket !== ws) return;
        try {
          const parsed = JSON.parse(event.data) as WebSocketMessage;
          const now = new Date().toISOString();
          const nextCount = this.snapshot.messagesReceived + 1;

          if (parsed.event === 'connected') {
            this.updateSnapshot({
              status: 'connected',
              health: 'healthy',
              lastError: null,
              reconnectAttempt: 0,
              nextRetryAt: null,
              lastMessageAt: now,
              messagesReceived: nextCount,
              isStale: false,
            });
          } else {
            this.updateSnapshot({
              health: 'healthy',
              lastMessageAt: now,
              messagesReceived: nextCount,
              isStale: false,
            });
          }

          this.messageListeners.forEach((listener) => {
            try {
              listener(parsed);
            } catch (cbErr) {
              console.error('[WebSocket] Listener error:', cbErr);
            }
          });
        } catch (parseErr) {
          console.error('[WebSocket] Parse error:', parseErr);
        }
      };

      ws.onerror = () => {
        if (this.socket !== ws) return;
        this.clearConnectTimeout();
        this.hadError = true;
        this.updateSnapshot({
          status: 'error',
          health: 'degraded',
          lastError: 'WebSocket connection error. Retrying stream...',
        });
      };

      ws.onclose = (closeEvent: CloseEvent) => {
        if (this.socket !== ws) return;
        this.clearConnectTimeout();
        this.socket = null;

        if (!this.shouldReconnect || this.consumers === 0) {
          this.updateSnapshot({
            status: 'disconnected',
            health: 'offline',
            nextRetryAt: null,
          });
          return;
        }

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          this.updateSnapshot({
            status: 'disconnected',
            health: 'offline',
            lastError: 'Browser offline. Waiting for network recovery...',
            nextRetryAt: null,
          });
          return;
        }

        const nextAttempt = this.snapshot.reconnectAttempt + 1;
        if (nextAttempt > MAX_RECONNECT_ATTEMPTS) {
          this.updateSnapshot({
            status: 'error',
            health: 'offline',
            lastError: `Max reconnect attempts (${MAX_RECONNECT_ATTEMPTS}) reached. Click Retry to reconnect.`,
            reconnectAttempt: MAX_RECONNECT_ATTEMPTS,
            nextRetryAt: null,
          });
          return;
        }

        const closeReason = closeEvent.reason
          ? `Connection closed: ${closeEvent.reason}`
          : this.hadError
          ? 'WebSocket connection failed. Retrying...'
          : 'WebSocket connection closed. Reconnecting...';

        this.scheduleReconnect(nextAttempt, this.hadError ? 'error' : 'disconnected', closeReason);
      };
    } catch (err) {
      this.clearConnectTimeout();
      const message = err instanceof Error ? err.message : 'Failed to open WebSocket connection';
      console.error('[WebSocket] Connection failed:', err);
      const nextAttempt = this.snapshot.reconnectAttempt + 1;
      if (nextAttempt > MAX_RECONNECT_ATTEMPTS) {
        this.updateSnapshot({
          status: 'error',
          health: 'offline',
          lastError: `Max reconnect attempts (${MAX_RECONNECT_ATTEMPTS}) reached: ${message}`,
          reconnectAttempt: MAX_RECONNECT_ATTEMPTS,
          nextRetryAt: null,
        });
        return;
      }
      if (this.shouldReconnect && this.consumers > 0) {
        this.scheduleReconnect(nextAttempt, 'error', message);
      }
    }
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.detachNetworkListeners();
    this.stopHeartbeatMonitor();
    this.clearReconnectTimer();
    this.clearConnectTimeout();
    this.teardownSocket();
    this.updateSnapshot({
      status: 'disconnected',
      health: 'offline',
      reconnectAttempt: 0,
      nextRetryAt: null,
      isStale: false,
    });
  }

  private handleBrowserOnline = (): void => {
    if (!this.shouldReconnect || this.consumers === 0) return;
    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
      this.updateSnapshot({
        status: 'connecting',
        health: 'connecting',
        lastError: null,
        reconnectAttempt: 0,
        nextRetryAt: null,
      });
      this.connect();
    }
  };

  private handleBrowserOffline = (): void => {
    this.clearReconnectTimer();
    this.clearConnectTimeout();
    this.teardownSocket();
    this.updateSnapshot({
      status: 'disconnected',
      health: 'offline',
      lastError: 'Network connection lost. Waiting to come back online...',
      nextRetryAt: null,
    });
  };

  private attachNetworkListeners(): void {
    if (this.networkListenersAttached || typeof window === 'undefined') return;
    window.addEventListener('online', this.handleBrowserOnline);
    window.addEventListener('offline', this.handleBrowserOffline);
    this.networkListenersAttached = true;
  }

  private detachNetworkListeners(): void {
    if (!this.networkListenersAttached || typeof window === 'undefined') return;
    window.removeEventListener('online', this.handleBrowserOnline);
    window.removeEventListener('offline', this.handleBrowserOffline);
    this.networkListenersAttached = false;
  }

  private startHeartbeatMonitor(): void {
    if (this.heartbeatTimer !== null) return;
    this.heartbeatTimer = setInterval(() => {
      if (this.snapshot.status !== 'connected') return;
      const lastActivityStr = this.snapshot.lastMessageAt ?? this.snapshot.lastConnectedAt;
      if (!lastActivityStr) return;
      const lastActivityMs = Date.parse(lastActivityStr);
      if (!Number.isFinite(lastActivityMs)) return;

      const isStale = Date.now() - lastActivityMs > STALE_STREAM_THRESHOLD_MS;
      const nextHealth: ConnectionHealth = isStale ? 'degraded' : 'healthy';
      if (this.snapshot.isStale !== isStale || this.snapshot.health !== nextHealth) {
        this.updateSnapshot({
          isStale,
          health: nextHealth,
        });
      }
    }, HEARTBEAT_CHECK_INTERVAL_MS);
  }

  private stopHeartbeatMonitor(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(
    attempt: number,
    status: ConnectionState,
    reason: string | null
  ): void {
    this.clearReconnectTimer();
    const jitter = Math.floor(Math.random() * RECONNECT_JITTER_MS);
    const delay = Math.min(
      BASE_RECONNECT_DELAY_MS * Math.pow(1.5, Math.max(0, attempt - 1)) + jitter,
      MAX_RECONNECT_DELAY_MS
    );

    this.updateSnapshot({
      status,
      health: 'offline',
      lastError: reason,
      reconnectAttempt: attempt,
      nextRetryAt: new Date(Date.now() + delay).toISOString(),
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect && this.consumers > 0) {
        this.connect();
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeoutTimer !== null) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private teardownSocket(): void {
    if (!this.socket) return;
    const ws = this.socket;
    this.socket = null;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  }

  private updateSnapshot(patch: Partial<WebSocketStatusSnapshot>): void {
    const prev = this.snapshot;
    const next = { ...prev, ...patch };
    const changed =
      prev.status !== next.status ||
      prev.health !== next.health ||
      prev.lastError !== next.lastError ||
      prev.reconnectAttempt !== next.reconnectAttempt ||
      prev.nextRetryAt !== next.nextRetryAt ||
      prev.lastConnectedAt !== next.lastConnectedAt ||
      prev.lastMessageAt !== next.lastMessageAt ||
      prev.connectLatencyMs !== next.connectLatencyMs ||
      prev.messagesReceived !== next.messagesReceived ||
      prev.isStale !== next.isStale;

    if (!changed) return;
    this.snapshot = next;
    const copy = this.getSnapshot();
    this.statusListeners.forEach((listener) => {
      try {
        listener(copy);
      } catch (err) {
        console.error('[WebSocket] Status listener error:', err);
      }
    });
  }
}

export const websocketClient = new WebSocketClient();
