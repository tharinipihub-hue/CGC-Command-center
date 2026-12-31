import mongoose, { Schema, Document } from 'mongoose';
import crypto from 'crypto';

export type UserRole = 'super_admin' | 'admin' | 'user';

export interface AgentPermissions {
  digitalNurturing: boolean;
  competitorIntelligence: boolean;
}

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  role: UserRole;
  tokenVersion: number;
  resetTokenHash?: string;
  resetTokenExpiresAt?: Date;
  name: string;
  isActive?: boolean;
  agentPermissions?: Partial<AgentPermissions>;
  createdAt: Date;
  updatedAt: Date;
}

export function resolveAgentPermissions(
  role: UserRole,
  raw?: Partial<AgentPermissions> | null
): AgentPermissions {
  if (role === 'super_admin' || role === 'admin') {
    return { digitalNurturing: true, competitorIntelligence: true };
  }
  return {
    digitalNurturing: raw?.digitalNurturing !== false,
    competitorIntelligence: raw?.competitorIntelligence === true,
  };
}

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['super_admin', 'admin', 'user'], default: 'user' },
    tokenVersion: { type: Number, default: 0 },
    resetTokenHash: { type: String, default: undefined },
    resetTokenExpiresAt: { type: Date, default: undefined },
    name: { type: String, default: 'SNS User', trim: true },
    isActive: { type: Boolean, default: true },
    agentPermissions: {
      digitalNurturing: { type: Boolean, default: true },
      competitorIntelligence: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}
