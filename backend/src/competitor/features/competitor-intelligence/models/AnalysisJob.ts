import mongoose, { Document, Schema } from 'mongoose';

export type AnalysisJobStatus = 'queued' | 'processing' | 'awaiting_callback' | 'retry_wait' | 'completed' | 'failed' | 'interrupted';

export interface IAnalysisJob extends Document {
  analysisId: string;
  status: AnalysisJobStatus;
  attempts: number;
  runAt: Date;
  leaseUntil?: Date | null;
  lastError?: string | null;
  lastAttemptAt?: Date | null;
  retrySafe: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AnalysisJobSchema = new Schema<IAnalysisJob>({
  analysisId: { type: String, required: true, unique: true, index: true },
  status: { type: String, enum: ['queued', 'processing', 'awaiting_callback', 'retry_wait', 'completed', 'failed', 'interrupted'], default: 'queued', index: true },
  attempts: { type: Number, min: 0, default: 0 },
  runAt: { type: Date, default: Date.now, index: true },
  leaseUntil: { type: Date, default: null },
  lastError: { type: String, default: null, maxlength: 2000 },
  lastAttemptAt: { type: Date, default: null },
  retrySafe: { type: Boolean, default: false, index: true },
}, { timestamps: true, versionKey: false });

AnalysisJobSchema.index({ status: 1, runAt: 1, createdAt: 1 });

export const AnalysisJobModel = mongoose.models.AnalysisJob || mongoose.model<IAnalysisJob>('AnalysisJob', AnalysisJobSchema);
