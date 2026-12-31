import mongoose, { Schema, Document } from 'mongoose';

export interface IAppSettings extends Document {
  key: string;
  allowedDomains: string[];
  updatedBy?: string;
  updatedAt: Date;
}

const AppSettingsSchema = new Schema<IAppSettings>(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    allowedDomains: {
      type: [String],
      default: ['snssquare.com', 'snsgroups.com'],
    },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

export const AppSettings =
  mongoose.models.AppSettings || mongoose.model<IAppSettings>('AppSettings', AppSettingsSchema);

export async function getAllowedDomains(): Promise<string[]> {
  let doc = await AppSettings.findOne({ key: 'global' }).lean<{ allowedDomains?: string[] } | null>();
  if (!doc) {
    doc = await AppSettings.create({
      key: 'global',
      allowedDomains: ['snssquare.com', 'snsgroups.com'],
    });
  }
  const list = Array.isArray(doc?.allowedDomains) && doc.allowedDomains.length > 0
    ? doc.allowedDomains
    : ['snssquare.com', 'snsgroups.com'];
  return list.map((d) => String(d).toLowerCase().trim()).filter(Boolean);
}
