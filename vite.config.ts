import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import os from 'node:os';
import { attachWebSocketRelay } from './server/index.mjs';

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

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'uno-family-lan-ws',
      configureServer(server) {
        if (server.httpServer) {
          attachWebSocketRelay(server.httpServer);
        }
        server.middlewares.use('/api/network-info', (_req, res) => {
          const ips = getLanIps();
          const port = server.config.server.port || 5173;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              ips,
              port,
              urls: ips.map((ip) => `http://${ip}:${port}`),
            })
          );
        });
      },
    },
  ],
});
