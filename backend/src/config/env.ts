import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  mongodbUri: process.env.MONGODB_URI || '',
  workbenchWebhookUrl:
    process.env.NURTURING_WORKBENCH_WEBHOOK_URL ||
    'https://api.agents.snsihub.ai/webhook/digital-nurturing',
  workbenchWebhookToken: process.env.SNS_WORKBENCH_WEBHOOK_TOKEN || '',
  brevoApiKey: process.env.BREVO_API_KEY || '',
  brevoSenderEmail: process.env.BREVO_SENDER_EMAIL || 'briefings@snssquare.com',
  brevoSenderName: process.env.BREVO_SENDER_NAME || 'Tharini Parthasarathy',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  tavilyApiKey: process.env.TAVILY_API_KEY || '',
  unsubscribeHmacSecret:
    process.env.UNSUBSCRIBE_HMAC_SECRET || 'dev-change-this-secret-in-production',
  jwtSecret: process.env.JWT_SECRET || 'dev-jwt-secret-change-in-production',
  publicBackendUrl: process.env.PUBLIC_BACKEND_URL || 'http://localhost:4000',
};

if (env.nodeEnv === 'production') {
  const errors: string[] = [];
  const isDevFallback = (val: string) => /dev-|change-me|change-this/i.test(val);

  if (!env.mongodbUri) errors.push('MONGODB_URI is required');
  if (!process.env.JWT_SECRET || isDevFallback(env.jwtSecret)) {
    errors.push('JWT_SECRET must be set to a non-default production secret');
  }
  if (!process.env.UNSUBSCRIBE_HMAC_SECRET || isDevFallback(env.unsubscribeHmacSecret)) {
    errors.push('UNSUBSCRIBE_HMAC_SECRET must be set to a non-default production secret');
  }
  if (
    process.env.JWT_SECRET &&
    process.env.UNSUBSCRIBE_HMAC_SECRET &&
    env.jwtSecret === env.unsubscribeHmacSecret
  ) {
    errors.push('JWT_SECRET and UNSUBSCRIBE_HMAC_SECRET must be separate secrets');
  }
  if (!env.brevoApiKey) errors.push('BREVO_API_KEY is required');

  for (const [name, urlVal] of [
    ['PUBLIC_BACKEND_URL', process.env.PUBLIC_BACKEND_URL || ''],
    ['FRONTEND_URL', process.env.FRONTEND_URL || ''],
  ] as const) {
    if (!urlVal) {
      errors.push(`${name} is required`);
    } else {
      try {
        const parsed = new URL(urlVal);
        if (parsed.protocol !== 'https:') {
          errors.push(`${name} must use https:// in production`);
        }
        if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname.toLowerCase())) {
          errors.push(`${name} must not point to localhost in production`);
        }
      } catch {
        errors.push(`${name} must be a valid URL`);
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`[Env] Production configuration error(s):\n- ${errors.join('\n- ')}`);
  }
}
