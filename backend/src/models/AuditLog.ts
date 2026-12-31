import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditLog extends Document {
  actorEmail: string;
  actorRole: string;
  action: string;
  details: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorEmail: { type: String, required: true, index: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    details: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);

export async function recordAudit(
  actorEmail: string,
  actorRole: string,
  action: string,
  details = ''
): Promise<void> {
  try {
    await AuditLog.create({ actorEmail, actorRole, action, details });
  } catch (err) {
    console.error('[AuditLog] Failed to record:', err);
  }
}
