import mongoose, { Schema, Document } from 'mongoose';

export type JobStatus =
  | 'DRAFT'
  | 'QUEUED'
  | 'PROCESSING'
  | 'ACCEPTED'
  | 'FAILED'
  | 'UNKNOWN'
  | 'BLOCKED_SUPPRESSED'
  | 'CANCELLED';

export interface ICampaignJob extends Document {
  jobId: string;
  idempotencyKey?: string;
  festivalId?: mongoose.Types.ObjectId | string;
  campaignType: 'newsletter' | 'occasion';
  brief: string;
  recipientEmail: string;
  recipientName: string;
  company: string;
  templateId?: number;
  params: Record<string, unknown>;
  subject: string;
  htmlEmail?: string;
  status: JobStatus;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedBy?: string;
  approvedAt?: Date;
  scheduledTimezone?: string;
  retries: number;
  providerMessageId?: string;
  deliveredCount?: number;
  openedCount?: number;
  clickedCount?: number;
  events?: Array<{ type: string; link?: string; timestamp: Date }>;
  lastWebhookEvent?: string;
  error?: string;
  runAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CampaignJobSchema = new Schema<ICampaignJob>(
  {
    jobId: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, index: true },
    festivalId: { type: Schema.Types.ObjectId, ref: 'Festival' },
    campaignType: { type: String, enum: ['newsletter', 'occasion'], default: 'newsletter' },
    brief: { type: String, default: '' },
    recipientEmail: { type: String, required: true, lowercase: true, trim: true },
    recipientName: { type: String, default: '' },
    company: { type: String, default: '' },
    templateId: { type: Number },
    params: { type: Schema.Types.Mixed, default: {} },
    subject: { type: String, required: true },
    htmlEmail: { type: String },
    status: {
      type: String,
      enum: [
        'GENERATED',
        'DRAFT',
        'PENDING_APPROVAL',
        'APPROVED',
        'SCHEDULED',
        'QUEUED',
        'PROCESSING',
        'ACCEPTED',
        'SENT',
        'FAILED',
        'UNKNOWN',
        'BLOCKED_SUPPRESSED',
        'CANCELLED',
        'ARCHIVED',
      ],
      default: 'QUEUED',
    },
    approvalStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'APPROVED',
    },
    approvedBy: { type: String },
    approvedAt: { type: Date },
    scheduledTimezone: { type: String, default: 'UTC' },
    retries: { type: Number, default: 0 },
    providerMessageId: { type: String, index: true },
    deliveredCount: { type: Number, default: 0 },
    openedCount: { type: Number, default: 0 },
    clickedCount: { type: Number, default: 0 },
    events: [
      {
        type: { type: String, required: true },
        link: { type: String },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    lastWebhookEvent: { type: String },
    error: { type: String },
    runAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

CampaignJobSchema.index({ status: 1, runAt: 1 });
CampaignJobSchema.index({ festivalId: 1, recipientEmail: 1 });

export const CampaignJob = mongoose.model<ICampaignJob>('CampaignJob', CampaignJobSchema);
