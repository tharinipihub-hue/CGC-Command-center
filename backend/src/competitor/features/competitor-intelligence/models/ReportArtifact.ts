import mongoose, { Document, Schema } from 'mongoose';

export type ReportArtifactFormat = 'pdf' | 'xlsx';

export interface IReportArtifact extends Document {
  analysisId: string;
  format: ReportArtifactFormat;
  mimeType: string;
  data?: Buffer | null;
  sha256: string;
  createdAt: Date;
  updatedAt: Date;
}

const ReportArtifactSchema = new Schema<IReportArtifact>({
  analysisId: { type: String, required: true, index: true },
  format: { type: String, enum: ['pdf', 'xlsx'], required: true },
  mimeType: { type: String, required: true },
  data: { type: Schema.Types.Buffer, default: null },
  sha256: { type: String, required: true, minlength: 64, maxlength: 64 },
}, { timestamps: true, versionKey: false });

ReportArtifactSchema.index({ analysisId: 1, format: 1 }, { unique: true });

export const ReportArtifactModel = mongoose.models.SciReportArtifact
  || mongoose.model<IReportArtifact>('SciReportArtifact', ReportArtifactSchema);
