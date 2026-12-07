import Peer, { DataConnection } from 'peerjs';
import { ClientToServerMessage, ServerToClientMessage } from './protocol';

export interface PeerHostHandle {
  sendToPlayer: (playerId: string, msg: ServerToClientMessage) => void;
  broadcastLobby: (msg: ServerToClientMessage) => void;
  close: () => void;
}

export function createPeerHost(
  roomCode: string,
  onClientMessage: (msg: ClientToServerMessage, bindPlayer: (playerId: string) => void) => void,
  onPlayerDisconnected: (playerId: string) => void,
  onReady: () => void,
  onError: (err: string) => void
): PeerHostHandle {
  const peer = new Peer(`unofam-${roomCode.toUpperCase()}`, { debug: 0 });
  const connections = new Set<DataConnection>();
  const playerConns = new Map<string, DataConnection>();

  peer.on('open', () => {
    onReady();
  });

  peer.on('error', (err) => {
    onError(err.message || 'Peer connection error');
  });

  peer.on('connection', (conn) => {
    connections.add(conn);
    let boundPlayerId: string | null = null;

    conn.on('data', (raw) => {
      try {
        const msg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as ClientToServerMessage;
        onClientMessage(msg, (pid) => {
          boundPlayerId = pid;
          playerConns.set(pid, conn);
        });
      } catch {
        // ignore malformed
      }
    });

    conn.on('close', () => {
      connections.delete(conn);
      if (boundPlayerId && playerConns.get(boundPlayerId) === conn) {
        playerConns.delete(boundPlayerId);
        onPlayerDisconnected(boundPlayerId);
      }
    });
  });

  return {
    sendToPlayer: (playerId, msg) => {
      const conn = playerConns.get(playerId);
      if (conn && conn.open) {
        conn.send(msg);
      }
    },
    broadcastLobby: (msg) => {
      connections.forEach((conn) => {
        if (conn.open) conn.send(msg);
      });
    },
    close: () => {
      connections.forEach((c) => c.close());
      peer.destroy();
    },
  };
}

export interface PeerClientHandle {
  send: (msg: ClientToServerMessage) => void;
  close: () => void;
}

export function connectToPeerHost(
  roomCode: string,
  onServerMessage: (msg: ServerToClientMessage) => void,
  onOpen: () => void,
  onClose: () => void,
  onError: (err: string) => void
): PeerClientHandle {
  const peer = new Peer({ debug: 0 });
  let conn: DataConnection | null = null;
  const queue: ClientToServerMessage[] = [];

  peer.on('open', () => {
    const c = peer.connect(`unofam-${roomCode.toUpperCase()}`, { reliable: true });
    conn = c;

    c.on('open', () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (next) c.send(next);
      }
      onOpen();
    });

    c.on('data', (raw) => {
      try {
        const msg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as ServerToClientMessage;
        onServerMessage(msg);
      } catch {
        // ignore
      }
    });

    c.on('close', onClose);
    c.on('error', (err) => onError(err.message || 'Could not reach iPad host'));
  });

  peer.on('error', (err) => {
    onError(err.message || 'Peer connection error');
  });

  return {
    send: (msg) => {
      if (conn && conn.open) {
        conn.send(msg);
      } else {
        queue.push(msg);
      }
    },
    close: () => {
      conn?.close();
      peer.destroy();
    },
  };
}
