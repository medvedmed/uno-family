import { ClientToServerMessage, ServerToClientMessage } from './protocol';

export type TransportStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export class LocalTransport {
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private listeners = new Set<(msg: ServerToClientMessage) => void>();
  private statusListeners = new Set<(status: TransportStatus) => void>();
  private queue: ClientToServerMessage[] = [];
  private reconnectTimer: number | null = null;
  private closedByUser = false;
  private status: TransportStatus = 'connecting';
  private role: 'host' | 'client';
  private roomCode: string;
  private playerId?: string;

  constructor(role: 'host' | 'client', roomCode: string, playerId?: string) {
    this.role = role;
    this.roomCode = roomCode;
    this.playerId = playerId;
    this.setupBroadcastChannel();
    this.connectWebSocket();
  }

  private setStatus(next: TransportStatus) {
    this.status = next;
    this.statusListeners.forEach((cb) => cb(next));
  }

  public getStatus(): TransportStatus {
    return this.status;
  }

  public onMessage(cb: (msg: ServerToClientMessage) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public onStatus(cb: (status: TransportStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => this.statusListeners.delete(cb);
  }

  private emit(msg: ServerToClientMessage) {
    this.listeners.forEach((cb) => cb(msg));
  }

  private setupBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`uno_family_${this.roomCode}`);
    this.bc.onmessage = (ev) => {
      const data = ev.data as { fromRole: string; payload: ClientToServerMessage };
      if (!data || data.fromRole === this.role) return;
      const msg = data.payload;

      if (this.role === 'host') {
        if (msg.type === 'JOIN_ROOM') {
          this.emit({
            type: 'PLAYER_JOINED',
            playerId: msg.playerId,
            name: msg.name,
            avatar: msg.avatar,
          });
        } else if (msg.type === 'CLIENT_ACTION') {
          this.emit({
            type: 'CLIENT_ACTION',
            playerId: msg.playerId,
            action: msg.action,
          });
        }
      } else {
        if (msg.type === 'HOST_LOBBY_UPDATE') {
          this.emit({
            type: 'LOBBY_STATE',
            roomCode: msg.roomCode,
            players: msg.players,
            rules: msg.rules,
          });
        } else if (
          msg.type === 'HOST_SYNC_PLAYER' &&
          msg.targetPlayerId === this.playerId
        ) {
          this.emit({ type: 'PLAYER_VIEW', view: msg.view });
        } else if (
          msg.type === 'HOST_ERROR' &&
          msg.targetPlayerId === this.playerId
        ) {
          this.emit({ type: 'ERROR_MESSAGE', message: msg.message });
        }
      }
    };
  }

  private getWsUrl(): string {
    if (typeof window === 'undefined') return 'ws://localhost:3000/ws';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private connectWebSocket() {
    if (this.closedByUser || typeof WebSocket === 'undefined') return;
    try {
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.setStatus('connected');
        while (this.queue.length > 0) {
          const next = this.queue.shift();
          if (next) ws.send(JSON.stringify(next));
        }
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data as string) as ServerToClientMessage;
          this.emit(parsed);
        } catch {
          // Ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.closedByUser) {
          this.setStatus('reconnecting');
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.setStatus('offline');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.closedByUser || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, 1500);
  }

  public send(msg: ClientToServerMessage) {
    // Send over WebSocket if open
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      this.queue.push(msg);
    }

    // Also broadcast locally for same-device multi-tab play
    if (this.bc) {
      this.bc.postMessage({ fromRole: this.role, payload: msg });
    }
  }

  public close() {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
  }
}
