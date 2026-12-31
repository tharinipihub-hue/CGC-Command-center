import mongoose, { Schema, Document } from 'mongoose';

export interface ITemplateFolder extends Document {
  name: string;
  normalizedName: string;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TemplateFolderSchema = new Schema<ITemplateFolder>(
  {
    name: { type: String, required: true, trim: true },
    normalizedName: { type: String, required: true, unique: true, lowercase: true, trim: true },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);

export const TemplateFolder =
  mongoose.models.TemplateFolder ||
  mongoose.model<ITemplateFolder>('TemplateFolder', TemplateFolderSchema);

export interface ISavedTemplate extends Document {
  name: string;
  folderId: mongoose.Types.ObjectId;
  campaignType: 'newsletter' | 'occasion';
  subject: string;
  headline: string;
  hero_body_1: string;
  hero_body_2: string;
  pillars: Array<{ title: string; detail: string }>;
  generatedContent?: Record<string, unknown>;
  greeting?: string;
  ctaText?: string;
  ctaUrl?: string;
  images?: unknown[];
  htmlEmail?: string;
  brief?: string;
  sourceJobId?: string;
  sourceStatus: 'DRAFT' | 'SENT';
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SavedTemplateSchema = new Schema<ISavedTemplate>(
  {
    name: { type: String, required: true, trim: true },
    folderId: { type: Schema.Types.ObjectId, ref: 'TemplateFolder', required: true, index: true },
    campaignType: { type: String, enum: ['newsletter', 'occasion'], default: 'newsletter' },
    subject: { type: String, default: '' },
    headline: { type: String, default: '' },
    hero_body_1: { type: String, default: '' },
    hero_body_2: { type: String, default: '' },
    pillars: { type: Schema.Types.Mixed, default: [] },
    generatedContent: { type: Schema.Types.Mixed },
    greeting: { type: String, default: '' },
    ctaText: { type: String, default: '' },
    ctaUrl: { type: String, default: '' },
    images: { type: Schema.Types.Mixed, default: [] },
    htmlEmail: { type: String, default: '' },
    brief: { type: String, default: '' },
    sourceJobId: { type: String, default: '' },
    sourceStatus: { type: String, enum: ['DRAFT', 'SENT'], default: 'DRAFT' },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);

export const SavedTemplate =
  mongoose.models.SavedTemplate ||
  mongoose.model<ISavedTemplate>('SavedTemplate', SavedTemplateSchema);
