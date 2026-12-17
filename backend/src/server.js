// TechNova Store backend: serves the website and the REST API that owns the data.
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';
import publicRoutes from './routes/public.js';
import internalRoutes from './routes/internal.js';
import { AppError } from './services.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4000;
const FRONTEND_DIR = path.resolve(process.env.FRONTEND_DIR || path.resolve(__dirname, '../../frontend/public'));

await store.init({ reset: process.env.RESET_DATA_ON_START === 'true' });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
      },
    },
  })
);
app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'technova-store-backend', time: new Date().toISOString() }));
app.use('/api/internal', internalRoutes);
app.use('/api', publicRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } }));

app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));
app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } });
});

app.listen(PORT, () => {
  console.log(JSON.stringify({ level: 'info', msg: 'TechNova backend listening', port: PORT, data_dir: store.dataDir(), frontend: FRONTEND_DIR }));
});
