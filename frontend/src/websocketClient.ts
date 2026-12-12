export type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface WebSocketMessage<T = any> {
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
  lastError: string | null;
  reconnectAttempt: number;
  lastConnectedAt: string | null;
  lastMessageAt: string | null;
}

type MessageListener = (message: WebSocketMessage) => void;
type StatusListener = (snapshot: WebSocketStatusSnapshot) => void;

const BASE_RECONNECT_DELAY_MS = 3000;
const MAX_RECONNECT_DELAY_MS = 30000;

export function resolveWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  return `${protocol}//${host}/ws`;
}

/**
 * Singleton WebSocket client aligned with NexusFlow backend WebSocketHub (/ws).
 * Uses consumer reference counting to avoid duplicate WebSocket connections
 * across React StrictMode remounts or multiple consumers.
 */
class WebSocketClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private consumers = 0;
  private shouldReconnect = false;
  private hadError = false;

  private messageListeners: Set<MessageListener> = new Set();
  private statusListeners: Set<StatusListener> = new Set();

  private snapshot: WebSocketStatusSnapshot = {
    status: 'disconnected',
    lastError: null,
    reconnectAttempt: 0,
    lastConnectedAt: null,
    lastMessageAt: null,
  };

  getSnapshot(): WebSocketStatusSnapshot {
    return { ...this.snapshot };
  }

  subscribeMessages(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  acquire(): void {
    this.consumers += 1;
    this.shouldReconnect = true;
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
    this.teardownSocket();
    this.updateSnapshot({
      status: 'connecting',
      lastError: null,
      reconnectAttempt: 0,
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

    this.clearReconnectTimer();
    this.hadError = false;
    this.updateSnapshot({ status: 'connecting' });

    try {
      const wsUrl = resolveWebSocketUrl();
      const ws = new WebSocket(wsUrl);
      this.socket = ws;

      ws.onopen = () => {
        if (this.socket !== ws) return;
        this.hadError = false;
        this.updateSnapshot({
          status: 'connected',
          lastError: null,
          reconnectAttempt: 0,
          lastConnectedAt: new Date().toISOString(),
        });
      };

      ws.onmessage = (event: MessageEvent) => {
        if (this.socket !== ws) return;
        try {
          const parsed = JSON.parse(event.data) as WebSocketMessage;
          const now = new Date().toISOString();

          if (parsed.event === 'connected') {
            this.updateSnapshot({
              status: 'connected',
              lastError: null,
              reconnectAttempt: 0,
              lastMessageAt: now,
            });
          } else {
            this.updateSnapshot({ lastMessageAt: now });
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
        this.hadError = true;
        this.updateSnapshot({
          status: 'error',
          lastError: 'WebSocket connection error. Retrying stream...',
        });
      };

      ws.onclose = (closeEvent: CloseEvent) => {
        if (this.socket !== ws) return;
        this.socket = null;

        if (!this.shouldReconnect || this.consumers === 0) {
          this.updateSnapshot({ status: 'disconnected' });
          return;
        }

        const nextAttempt = this.snapshot.reconnectAttempt + 1;
        const closeReason = closeEvent.reason
          ? `Connection closed: ${closeEvent.reason}`
          : this.hadError
          ? 'WebSocket connection failed. Retrying...'
          : null;

        this.updateSnapshot({
          status: this.hadError ? 'error' : 'disconnected',
          lastError: closeReason,
          reconnectAttempt: nextAttempt,
        });

        this.scheduleReconnect(nextAttempt);
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to open WebSocket connection';
      console.error('[WebSocket] Connection failed:', err);
      const nextAttempt = this.snapshot.reconnectAttempt + 1;
      this.updateSnapshot({
        status: 'error',
        lastError: message,
        reconnectAttempt: nextAttempt,
      });
      if (this.shouldReconnect && this.consumers > 0) {
        this.scheduleReconnect(nextAttempt);
      }
    }
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.clearReconnectTimer();
    this.teardownSocket();
    this.updateSnapshot({
      status: 'disconnected',
      reconnectAttempt: 0,
    });
  }

  private scheduleReconnect(attempt: number): void {
    this.clearReconnectTimer();
    const delay = Math.min(
      BASE_RECONNECT_DELAY_MS * Math.pow(1.5, Math.max(0, attempt - 1)),
      MAX_RECONNECT_DELAY_MS
    );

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
    this.snapshot = { ...this.snapshot, ...patch };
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
