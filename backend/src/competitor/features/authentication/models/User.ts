import mongoose, { Document, Schema } from 'mongoose';
import type { UserRole } from '../../../shared/types/generatedPermissions';

export type { UserRole } from '../../../shared/types/generatedPermissions';

export interface IUser extends Document {
  email: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  role: UserRole;
  sessionVersion: number;
  failedLoginAttempts: number;
  lockUntil: Date | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  displayName: { type: String, required: true, trim: true, maxlength: 120 },
  passwordSalt: { type: String, required: true, select: false },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['super_admin', 'admin', 'user', 'developer'], required: true, default: 'user', index: true },
  sessionVersion: { type: Number, required: true, default: 0 },
  failedLoginAttempts: { type: Number, required: true, default: 0, min: 0 },
  lockUntil: { type: Date, default: null },
  active: { type: Boolean, default: true, index: true },
}, { timestamps: true, versionKey: false });

export const UserModel = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
