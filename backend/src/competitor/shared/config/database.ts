import mongoose from 'mongoose';
import { env } from './env';

export type DatabaseConnectionState = 'connected' | 'connecting' | 'disconnected' | 'not_configured';

let lastConnectionError: string | null = null;

export function getDatabaseStatus(): {
  state: DatabaseConnectionState;
  message: string;
} {
  if (!env.mongodbUri) {
    return {
      state: 'not_configured',
      message: 'MONGODB_URI is not configured in environment variables.',
    };
  }

  switch (mongoose.connection.readyState) {
    case 1:
      return {
        state: 'connected',
        message: 'Connected to MongoDB.',
      };
    case 2:
      return {
        state: 'connecting',
        message: 'Connecting to MongoDB...',
      };
    default:
      return {
        state: 'disconnected',
        message: lastConnectionError
          ? `MongoDB disconnected (${lastConnectionError}).`
          : 'MongoDB is disconnected.',
      };
  }
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function connectToDatabase(): Promise<boolean> {
  if (!env.mongodbUri) {
    console.warn('[Database] MONGODB_URI is not set. Database connection skipped.');
    return false;
  }

  try {
    lastConnectionError = null;
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log('[Database] Connected to MongoDB successfully.');
    return true;
  } catch {
    lastConnectionError = 'connection error';
    console.error('[Database] MongoDB connection failed; details were omitted to protect connection credentials.');
    return false;
  }
}

export async function disconnectFromDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
