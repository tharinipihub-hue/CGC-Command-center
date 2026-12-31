import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { connectDatabase } from './config/db';
import v1Router from './routes/v1';
import { startQueueWorker } from './workers/queueWorker';
import { startFestivalWorker } from './workers/festivalWorker';
import { errorHandler } from './layers/security/middleware';
import analysisRoutes from './competitor/features/competitor-intelligence/routes/analysisRoutes';
import dashboardRoutes from './competitor/features/dashboard/routes/dashboardRoutes';
import queueRoutes from './competitor/features/queue/routes/queueRoutes';
import { startAnalysisWorker } from './competitor/features/competitor-intelligence/services/analysisWorker';

export const app = express();
app.set('trust proxy', 1);

// Security Headers
app.use(helmet());

// CORS
const allowedOrigins =
  env.nodeEnv === 'production'
    ? env.frontendUrl
    : Array.from(new Set([env.frontendUrl, 'http://localhost:3000', 'http://127.0.0.1:3000']));
app.use(cors({ origin: allowedOrigins, credentials: true }));

// Rate Limiting
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 2000,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests, please try again later.' },
    },
  })
);

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Versioned API Routes
app.use('/api/v1', v1Router);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/analyses', analysisRoutes);
app.use('/api/v1/queue', queueRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found.', data: null, error: { code: 'NOT_FOUND' } });
});

// Centralized Error Handler
app.use(errorHandler);

async function bootstrap() {
  const databaseConnected = await connectDatabase();
  if (!databaseConnected && env.nodeEnv === 'production') {
    throw new Error('Production startup aborted because MongoDB is unavailable.');
  }

  startQueueWorker();
  startFestivalWorker();
  startAnalysisWorker();

  const server = app.listen(env.port, () => {
    console.log(`[Backend] Express v1 server listening on http://localhost:${env.port}/api/v1`);
  });

  const shutdown = (signal: string) => {
    console.log(`[Backend] ${signal} received, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown startup error.';
    console.error(`[Backend] Startup failed: ${message}`);
    process.exitCode = 1;
  });
}
