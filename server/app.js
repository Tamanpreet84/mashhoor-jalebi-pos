import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db/index.js';
import { initializeDatabase } from './db/seed.js';
import { errorHandler } from './middleware/errorHandler.js';
import publicRoutes from './routes/public.js';
import customerAuthRoutes from './routes/customerAuth.js';
import customerOrdersRoutes from './routes/customerOrders.js';
import webhooksRoutes from './routes/webhooks.js';
import staffAuthRoutes from './routes/staffAuth.js';
import staffOrdersRoutes from './routes/staffOrders.js';
import staffDashboardRoutes from './routes/staffDashboard.js';
import staffMenuRoutes from './routes/staffMenu.js';
import staffReportsRoutes from './routes/staffReports.js';
import staffSettingsRoutes from './routes/staffSettings.js';
import staffPrintRoutes from './routes/staffPrint.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function createApp() {
  const db = await getDb();
  await initializeDatabase(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(cors({ origin: true, credentials: true }));
  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  app.get('/api/health', async (_req, res) => {
    res.json({
      ok: true,
      service: 'mashhoor-jalebi-platform',
      storage: { mode: db.mode, persistent: db.persistent },
      timestamp: new Date().toISOString(),
    });
  });

  // Public customer storefront & webhooks
  app.use('/api/public', publicRoutes);
  app.use('/api/customer/auth', customerAuthRoutes);
  app.use('/api/customer/orders', customerOrdersRoutes);
  app.use('/api/webhooks', webhooksRoutes);

  // Private staff POS & management APIs (isolated scope)
  app.use('/api/staff/auth', staffAuthRoutes);
  app.use('/api/staff/orders', staffOrdersRoutes);
  app.use('/api/staff/dashboard', staffDashboardRoutes);
  app.use('/api/staff/menu', staffMenuRoutes);
  app.use('/api/staff/reports', staffReportsRoutes);
  app.use('/api/staff/settings', staffSettingsRoutes);
  app.use('/api/staff/print', staffPrintRoutes);

  // Serve built React SPA when not running purely as Vercel static+function split
  const distDir = path.resolve(__dirname, '../client/dist');
  if (fs.existsSync(distDir) && !process.env.VERCEL) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(errorHandler);
  return app;
}
