import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
// @ts-expect-error Local .mjs server module
import { attachWebSocketRelay } from '../../../server/index.mjs';
import { applyAction, createGame, getPlayerView } from '../../engine/rules';
import { DEFAULT_HOUSE_RULES } from '../../engine/types';
import { ServerToClientMessage } from '../protocol';

function connectWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

function nextMessage(ws: WebSocket): Promise<ServerToClientMessage> {
  return new Promise((resolve) => {
    ws.once('message', (data) => {
      resolve(JSON.parse(data.toString()));
    });
  });
}

describe('Local Wi-Fi WebSocket Multiplayer Integration (Host + 3 Phones)', () => {
  let server: http.Server;
  let wsUrl: string;

  beforeAll(async () => {
    server = http.createServer();
    attachWebSocketRelay(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('synchronizes 3 smartphone clients via iPad host without leaking private hands and supports reconnection', async () => {
    const host = await connectWs(wsUrl);
    const p1 = await connectWs(wsUrl);
    const p2 = await connectWs(wsUrl);
    const p3 = await connectWs(wsUrl);

    const roomCode = '7777';
    const createdPromise = nextMessage(host);
    host.send(JSON.stringify({ type: 'HOST_CREATE_ROOM', roomCode }));
    const created = await createdPromise;
    expect(created.type).toBe('ROOM_CREATED');

    // Join 3 smartphones
    const joinedPlayers: string[] = [];
    host.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as ServerToClientMessage;
      if (msg.type === 'PLAYER_JOINED') {
        joinedPlayers.push(msg.playerId);
      }
    });

    p1.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode, playerId: 'ph1', name: 'Mom', avatar: '🦊' }));
    p2.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode, playerId: 'ph2', name: 'Dad', avatar: '🐼' }));
    p3.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode, playerId: 'ph3', name: 'Kid', avatar: '🦁' }));

    await new Promise((r) => setTimeout(r, 80));
    expect(joinedPlayers).toEqual(['ph1', 'ph2', 'ph3']);

    // Host creates authoritative game and syncs each phone's private view
    let gameState = createGame(
      'fam_7777',
      'family',
      [
        { id: 'ph1', name: 'Mom', avatar: '🦊', isAI: false },
        { id: 'ph2', name: 'Dad', avatar: '🐼', isAI: false },
        { id: 'ph3', name: 'Kid', avatar: '🦁', isAI: false },
      ],
      DEFAULT_HOUSE_RULES
    );

    const p1ViewPromise = nextMessage(p1);
    const p2ViewPromise = nextMessage(p2);
    const p3ViewPromise = nextMessage(p3);

    for (const p of gameState.players) {
      host.send(
        JSON.stringify({
          type: 'HOST_SYNC_PLAYER',
          roomCode,
          targetPlayerId: p.id,
          view: getPlayerView(gameState, p.id),
        })
      );
    }

    const [v1, v2, v3] = await Promise.all([p1ViewPromise, p2ViewPromise, p3ViewPromise]);
    expect(v1.type).toBe('PLAYER_VIEW');
    expect(v2.type).toBe('PLAYER_VIEW');
    expect(v3.type).toBe('PLAYER_VIEW');

    if (v1.type === 'PLAYER_VIEW' && v2.type === 'PLAYER_VIEW') {
      // Verify private hand isolation: p1 only sees ph1's hand, not ph2's
      expect(v1.view.myPlayerId).toBe('ph1');
      expect(v1.view.myHand).toEqual(gameState.players[0].hand);
      expect(v1.view.myHand).not.toEqual(v2.view.myHand);
      for (const pub of v1.view.table.players) {
        expect((pub as unknown as { hand?: unknown }).hand).toBeUndefined();
      }
    }

    // Smartphone 1 sends a DRAW_CARD action to Host
    const hostActionPromise = nextMessage(host);
    p1.send(
      JSON.stringify({
        type: 'CLIENT_ACTION',
        roomCode,
        playerId: 'ph1',
        action: { type: 'DRAW_CARD', playerId: 'ph1' },
      })
    );
    const clientAction = await hostActionPromise;
    expect(clientAction.type).toBe('CLIENT_ACTION');

    if (clientAction.type === 'CLIENT_ACTION') {
      const res = applyAction(gameState, clientAction.action);
      expect(res.error).toBeUndefined();
      gameState = res.state;
      expect(gameState.players[0].hand.length).toBe(8);
    }

    // Reconnection test: p2 disconnects and rejoins with same playerId
    p2.close();
    await new Promise((r) => setTimeout(r, 40));

    const p2Reconnected = await connectWs(wsUrl);
    const rejoinPromise = nextMessage(host);
    p2Reconnected.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode,
        playerId: 'ph2',
        name: 'Dad',
        avatar: '🐼',
      })
    );
    const rejoinMsg = await rejoinPromise;
    expect(rejoinMsg.type).toBe('PLAYER_JOINED');
    if (rejoinMsg.type === 'PLAYER_JOINED') {
      expect(rejoinMsg.playerId).toBe('ph2');
    }

    host.close();
    p1.close();
    p2Reconnected.close();
    p3.close();
  });
});
