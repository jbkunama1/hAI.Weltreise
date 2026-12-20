import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './server/adminRoutes';
import { getDataStore } from './server/db';
import { ensureSeeded } from './server/db/seed';
import { isOriginAllowed } from './server/security';
import { attachSocketServer } from './server/socketServer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const dataStore = getDataStore();
  ensureSeeded(dataStore);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: IS_PROD
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'data:', 'blob:'],
              connectSrc: ["'self'", 'ws:', 'wss:'],
              objectSrc: ["'none'"],
              frameAncestors: ["'self'"],
            },
          }
        : false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin, undefined)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed'));
        }
      },
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '64kb' }));

  const sendHealth = (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      status: 'ok',
      dbDriver: dataStore.driver,
      uptime: Math.floor(process.uptime()),
    });
  };

  app.get('/health', sendHealth);
  app.get('/api/health', sendHealth);

  app.use('/api', createApiRouter(dataStore));

  // Saubere JSON-Fehlerantwort bei abgelehnter CORS-Origin oder ungültigem JSON
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err?.message === 'Origin not allowed') {
      res.status(403).json({ error: 'Origin not allowed' });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Ungültiges JSON-Format.' });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);
  attachSocketServer(httpServer, { dataStore });

  if (IS_PROD) {
    const distDir = path.resolve(
      __dirname,
      fs.existsSync(path.resolve(__dirname, 'dist/index.html')) ? 'dist' : '.'
    );
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path.startsWith('/api/') || req.path === '/health') {
        next();
        return;
      }
      const indexFile = path.resolve(distDir, 'index.html');
      if (!indexFile.startsWith(distDir + path.sep)) {
        res.status(403).end();
        return;
      }
      res.sendFile(indexFile);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Globetrotter server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Globetrotter server:', err);
  process.exit(1);
});
