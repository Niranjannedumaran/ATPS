import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

function healthEndpointPlugin(): Plugin {
  const handler = (
    req: { url?: string },
    res: {
      statusCode: number;
      setHeader: (k: string, v: string) => void;
      end: (body: string) => void;
    },
    next: () => void
  ) => {
    const pathname = req.url?.split('?')[0];
    if (pathname === '/health' || pathname === '/api/health') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify(
          {
            status: 'ok',
            app: 'R.JewelleryShopCRM — APTS Jewellers',
            version: '1.0.0',
            timestamp: new Date().toISOString(),
            uptimeSeconds: Math.round(process.uptime()),
          },
          null,
          2
        )
      );
      return;
    }
    next();
  };

  return {
    name: 'health-endpoint',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), healthEndpointPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
