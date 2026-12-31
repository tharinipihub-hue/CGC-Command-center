import { Response } from 'express';
import { z } from 'zod';

const successEnvelopeSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.unknown(),
  error: z.null(),
});

export function success<T>(res: Response, data: T, message = 'Request completed successfully.', status = 200): void {
  const envelope = successEnvelopeSchema.parse({ success: true, message, data, error: null });
  res.status(status).json(envelope);
}
