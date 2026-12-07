import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = parseInt(process.env.PORT || '3000', 10);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function getLanIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

// Room registry: roomCode -> { host: WebSocket, clients: Map<playerId, WebSocket> }
const rooms = new Map();

function sendJson(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

export function attachWebSocketRelay(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host}`);
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let boundRole = null; // 'host' | 'client'
    let boundRoom = null;
    let boundPlayerId = null;

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'PING') {
        sendJson(ws, { type: 'PONG' });
        return;
      }

      if (msg.type === 'HOST_CREATE_ROOM') {
        const code = String(msg.roomCode).toUpperCase();
        let room = rooms.get(code);
        if (!room) {
          room = { host: ws, clients: new Map() };
          rooms.set(code, room);
        } else {
          room.host = ws;
        }
        boundRole = 'host';
        boundRoom = code;
        sendJson(ws, { type: 'ROOM_CREATED', roomCode: code });
        return;
      }

      if (msg.type === 'JOIN_ROOM') {
        const code = String(msg.roomCode).toUpperCase();
        const room = rooms.get(code);
        if (!room || !room.host || room.host.readyState !== WebSocket.OPEN) {
          sendJson(ws, { type: 'ROOM_NOT_FOUND', roomCode: code });
          return;
        }
        boundRole = 'client';
        boundRoom = code;
        boundPlayerId = msg.playerId;
        room.clients.set(msg.playerId, ws);
        sendJson(room.host, {
          type: 'PLAYER_JOINED',
          playerId: msg.playerId,
          name: msg.name,
          avatar: msg.avatar,
        });
        return;
      }

      if (msg.type === 'HOST_LOBBY_UPDATE') {
        const room = rooms.get(String(msg.roomCode).toUpperCase());
        if (!room) return;
        for (const clientWs of room.clients.values()) {
          sendJson(clientWs, {
            type: 'LOBBY_STATE',
            roomCode: msg.roomCode,
            players: msg.players,
            rules: msg.rules,
          });
        }
        return;
      }

      if (msg.type === 'HOST_SYNC_PLAYER') {
        const room = rooms.get(String(msg.roomCode).toUpperCase());
        if (!room) return;
        const clientWs = room.clients.get(msg.targetPlayerId);
        sendJson(clientWs, { type: 'PLAYER_VIEW', view: msg.view });
        return;
      }

      if (msg.type === 'HOST_ERROR') {
        const room = rooms.get(String(msg.roomCode).toUpperCase());
        if (!room) return;
        const clientWs = room.clients.get(msg.targetPlayerId);
        sendJson(clientWs, { type: 'ERROR_MESSAGE', message: msg.message });
        return;
      }

      if (msg.type === 'CLIENT_ACTION') {
        const room = rooms.get(String(msg.roomCode).toUpperCase());
        if (!room) return;
        sendJson(room.host, {
          type: 'CLIENT_ACTION',
          playerId: msg.playerId,
          action: msg.action,
        });
      }
    });

    ws.on('close', () => {
      if (!boundRoom) return;
      const room = rooms.get(boundRoom);
      if (!room) return;

      if (boundRole === 'client' && boundPlayerId) {
        if (room.clients.get(boundPlayerId) === ws) {
          room.clients.delete(boundPlayerId);
          sendJson(room.host, {
            type: 'PLAYER_DISCONNECTED',
            playerId: boundPlayerId,
          });
        }
      }
    });
  });

  return wss;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host}`);

    if (url.pathname === '/api/network-info') {
      const ips = getLanIps();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ips,
          port: PORT,
          urls: ips.map((ip) => `http://${ip}:${PORT}`),
        })
      );
      return;
    }

    let filePath = path.join(DIST_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }

    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Build not found. Run npm run build first.');
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  attachWebSocketRelay(server);

  server.listen(PORT, '0.0.0.0', () => {
    const ips = getLanIps();
    console.log('\n🎴 UNO Family Local LAN Server running!');
    console.log(`   Local:   http://localhost:${PORT}`);
    for (const ip of ips) {
      console.log(`   Wi-Fi:   http://${ip}:${PORT}`);
    }
    console.log('   Zero internet required. Connect iPad & phones to the same Wi-Fi.\n');
  });
}
