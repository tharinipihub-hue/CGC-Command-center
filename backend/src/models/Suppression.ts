import mongoose, { Schema, Document } from 'mongoose';

export interface ISuppression extends Document {
  email: string;
  status: 'OPTED_OUT' | 'BOUNCED' | 'COMPLAINT';
  reason: string;
  source: string;
  suppressedAt: Date;
}

const SuppressionSchema = new Schema<ISuppression>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: {
      type: String,
      enum: ['OPTED_OUT', 'BOUNCED', 'COMPLAINT'],
      default: 'OPTED_OUT',
    },
    reason: { type: String, default: 'User requested unsubscribe' },
    source: { type: String, default: 'email_footer_link' },
    suppressedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const Suppression = mongoose.model<ISuppression>('Suppression', SuppressionSchema);
