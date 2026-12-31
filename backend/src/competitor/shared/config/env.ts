import dotenv from 'dotenv';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

// Load .env from backend/ or workspace root if present
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const nodeEnv = process.env.NODE_ENV?.trim() || 'development';

export interface AppEnvConfig {
  port: number;
  nodeEnv: string;
  corsOrigins: string[];
  mongodbUri: string;
  publicBackendUrl: string;
  auth: {
    jwtSecret: string;
    bootstrapAdminEmail: string;
    bootstrapAdminPassword: string;
  };
  snsWorkbench: {
    webhookUrl: string;
    apiKey: string;
    authHeader: string;
    authValue: string;
    timeoutMs: number;
    callbackSecret: string;
    artifactHosts: string[];
  };
  researchProviders: {
    dataForSeoLogin: string;
    dataForSeoPassword: string;
    harvestApiKey: string;
    jinaApiKey: string;
    timeoutMs: number;
  };
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function parsePublicBackendUrl(raw: string | undefined): string {
  if (!raw?.trim()) return '';
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    const placeholder = host === 'your-public-backend-domain.com'
      || host === 'example.com'
      || host.endsWith('.example.com')
      || host.endsWith('.example.org')
      || host.endsWith('.example')
      || host.endsWith('.test');
    if (url.protocol !== 'https:' || placeholder || ['localhost', '127.0.0.1', '::1'].includes(host)
      || url.username || url.password || url.search || url.hash) return '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export const env: AppEnvConfig = {
  // Keep hosted deployments on their existing fallback while separating local development from CGC.
  port: parsePositiveInt(process.env.PORT, nodeEnv === 'development' ? 3002 : 3000),
  nodeEnv,
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  mongodbUri: process.env.MONGODB_URI?.trim() || '',
  publicBackendUrl: parsePublicBackendUrl(process.env.PUBLIC_BACKEND_URL),
  auth: {
    jwtSecret: process.env.AUTH_JWT_SECRET?.trim() || (nodeEnv === 'production' ? '' : randomBytes(32).toString('hex')),
    bootstrapAdminEmail: process.env.AUTH_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() || '',
    bootstrapAdminPassword: process.env.AUTH_BOOTSTRAP_ADMIN_PASSWORD || '',
  },
  snsWorkbench: {
    webhookUrl: process.env.SCI_WORKBENCH_WEBHOOK_URL?.trim() || '',
    apiKey: process.env.SCI_WORKBENCH_API_KEY?.trim() || process.env.SNS_WORKBENCH_API_KEY?.trim() || '',
    authHeader: process.env.SCI_WORKBENCH_AUTH_HEADER?.trim() || process.env.SNS_WORKBENCH_AUTH_HEADER?.trim() || 'Authorization',
    authValue: process.env.SCI_WORKBENCH_AUTH_VALUE?.trim() || process.env.SNS_WORKBENCH_AUTH_VALUE?.trim() || '',
    timeoutMs: parsePositiveInt(process.env.SCI_WORKBENCH_TIMEOUT_MS || process.env.SNS_WORKBENCH_TIMEOUT_MS, 300000),
    callbackSecret: process.env.SCI_WORKBENCH_CALLBACK_SECRET?.trim() || process.env.SNS_WORKBENCH_CALLBACK_SECRET?.trim() || '',
    artifactHosts: (process.env.SCI_WORKBENCH_ARTIFACT_HOSTS || process.env.SNS_WORKBENCH_ARTIFACT_HOSTS || '')
      .split(',').map((host) => host.trim().toLowerCase()).filter(Boolean),
  },
  researchProviders: {
    dataForSeoLogin: process.env.DATAFORSEO_LOGIN?.trim() || '',
    dataForSeoPassword: process.env.DATAFORSEO_PASSWORD?.trim() || '',
    harvestApiKey: process.env.HARVEST_API_KEY?.trim() || '',
    jinaApiKey: process.env.JINA_API_KEY?.trim() || '',
    timeoutMs: parsePositiveInt(process.env.SCI_PROVIDER_TIMEOUT_MS, 20000),
  },
};

if (nodeEnv === 'production') {
  const rawCors = process.env.CORS_ORIGIN?.trim() || '';
  if (!rawCors) {
    throw new Error('[Competitor Env] CORS_ORIGIN is required in production.');
  }
  const hasLocalhost = env.corsOrigins.some((origin) =>
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(origin)
  );
  if (hasLocalhost) {
    throw new Error('[Competitor Env] CORS_ORIGIN must not contain localhost in production.');
  }
  const hasWildcard = env.corsOrigins.some((origin) => origin === '*');
  if (hasWildcard) {
    throw new Error('[Competitor Env] CORS_ORIGIN must not contain "*" in production.');
  }
  const hasInsecureHttp = env.corsOrigins.some((origin) => /^http:\/\//i.test(origin));
  if (hasInsecureHttp) {
    throw new Error('[Competitor Env] CORS_ORIGIN must use https:// in production.');
  }
}
