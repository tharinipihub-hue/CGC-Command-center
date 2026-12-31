import mongoose from 'mongoose';
import { env } from './env';

let isConnected = false;

export async function connectDatabase(): Promise<boolean> {
  if (!env.mongodbUri) {
    console.warn(
      '[MongoDB] MONGODB_URI is not set. Running in degraded mode without database persistence.'
    );
    return false;
  }

  if (isConnected) return true;

  try {
    await mongoose.connect(env.mongodbUri);
    isConnected = true;
    console.log('[MongoDB] Connected to MongoDB Atlas successfully.');
    return true;
  } catch (err) {
    console.error('[MongoDB] Connection failed:', (err as Error).message);
    return false;
  }
}

export function isDatabaseConnected(): boolean {
  return isConnected && mongoose.connection.readyState === 1;
}
