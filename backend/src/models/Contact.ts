import mongoose, { Schema, Document } from 'mongoose';

export interface IContact extends Document {
  name: string;
  email: string;
  company: string;
  sector: string;
  role: string;
  location: string;
  country: string;
  state: string;
  city: string;
  phone?: string;
  website?: string;
  timezone: string;
  preferredLanguage: string;
  region: string;
  festivalPreferences: string[];
  optIn: boolean;
  suppressed: boolean;
  lifecycleStage: string;
  createdAt: Date;
  updatedAt: Date;
}

const ContactSchema = new Schema<IContact>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    company: { type: String, default: '', trim: true },
    sector: { type: String, default: 'Technology', trim: true },
    role: { type: String, default: '', trim: true },
    location: { type: String, default: 'UNKNOWN', trim: true },
    country: { type: String, default: 'UNKNOWN', trim: true },
    state: { type: String, default: 'UNKNOWN', trim: true },
    city: { type: String, default: 'UNKNOWN', trim: true },
    phone: { type: String, default: '', trim: true },
    website: { type: String, default: '', trim: true },
    timezone: { type: String, default: 'UTC', trim: true },
    preferredLanguage: { type: String, default: 'English', trim: true },
    region: { type: String, default: 'UNKNOWN', trim: true },
    festivalPreferences: { type: [String], default: [] },
    optIn: { type: Boolean, default: true },
    suppressed: { type: Boolean, default: false },
    lifecycleStage: { type: String, default: 'NURTURING' },
  },
  { timestamps: true }
);

export const Contact = mongoose.model<IContact>('Contact', ContactSchema);
