import crypto from 'crypto';
import { env } from '../config/env';

export interface BrevoTemplate {
  id: number;
  name: string;
  subject: string;
  isActive: boolean;
  htmlContent?: string;
}

export interface BrevoSendInput {
  toEmail: string;
  toName?: string;
  subject: string;
  templateId?: number;
  params?: Record<string, unknown>;
  htmlContent?: string;
  tag?: string;
}

export function buildUnsubscribeToken(email: string): string {
  return crypto
    .createHmac('sha256', env.unsubscribeHmacSecret)
    .update(email.trim().toLowerCase())
    .digest('hex');
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = buildUnsubscribeToken(email);
  if (token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
}

export function buildUnsubscribeUrl(email: string): string {
  const token = buildUnsubscribeToken(email);
  const url = new URL('/api/v1/unsubscribe', env.publicBackendUrl);
  url.searchParams.set('email', email.trim().toLowerCase());
  url.searchParams.set('token', token);
  return url.toString();
}

export async function listBrevoTemplates(): Promise<BrevoTemplate[]> {
  if (!env.brevoApiKey) {
    throw new Error('BREVO_API_KEY is not configured on the backend.');
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/templates?limit=50&offset=0', {
    headers: {
      accept: 'application/json',
      'api-key': env.brevoApiKey,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Brevo templates fetch failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { templates?: BrevoTemplate[] };
  return (data.templates || []).map((t) => ({
    id: t.id,
    name: t.name,
    subject: t.subject,
    isActive: t.isActive,
  }));
}

export async function sendViaBrevo(
  input: BrevoSendInput
): Promise<{ accepted: boolean; unknown?: boolean; messageId?: string; error?: string }> {
  if (!env.brevoApiKey) {
    return { accepted: false, error: 'BREVO_API_KEY is not configured.' };
  }

  const unsubscribeUrl = buildUnsubscribeUrl(input.toEmail);

  const body: Record<string, unknown> = {
    sender: {
      name: env.brevoSenderName,
      email: env.brevoSenderEmail,
    },
    to: [{ email: input.toEmail, name: input.toName || input.toEmail }],
    subject: input.subject,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    tags: [input.tag || 'sns-nurturing'],
  };

  if (input.templateId) {
    body.templateId = input.templateId;
    body.params = {
      ...(input.params || {}),
      UNSUBSCRIBE_URL: unsubscribeUrl,
    };
  } else if (input.htmlContent) {
    body.htmlContent = input.htmlContent.replace(/https:\/\/snssquare\.com\/unsubscribe/g, unsubscribeUrl);
  } else {
    return { accepted: false, error: 'Either templateId or htmlContent is required.' };
  }

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': env.brevoApiKey,
      },
      body: JSON.stringify(body),
    });

    if (res.status >= 200 && res.status < 300) {
      const data = (await res.json()) as { messageId?: string };
      return {
        accepted: true,
        messageId: data.messageId ? data.messageId.replace(/^<|>$/g, '') : undefined,
      };
    }

    if (res.status >= 500) {
      return { accepted: false, unknown: true, error: `Brevo 5xx (${res.status})` };
    }

    const errText = await res.text();
    return { accepted: false, error: `Brevo ${res.status}: ${errText}` };
  } catch (err) {
    return { accepted: false, unknown: true, error: (err as Error).message };
  }
}
