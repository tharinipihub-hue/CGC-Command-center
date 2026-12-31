import mongoose, { Schema, Document } from 'mongoose';

export interface IFestival extends Document {
  festivalName: string;
  description: string;
  country: string;
  applicableStates: string[];
  applicableCities: string[];
  region: string;
  category: 'Cultural' | 'National' | 'Religious' | 'Corporate' | 'Global' | 'Event';
  languages: string[];
  startDate: Date;
  endDate: Date;
  year: number;
  isRecurring: boolean;
  calendarSource: string;
  status: 'DRAFT' | 'VERIFIED' | 'ARCHIVED';
  approved: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const FestivalSchema = new Schema<IFestival>(
  {
    festivalName: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    country: { type: String, required: true, trim: true },
    applicableStates: { type: [String], default: [] },
    applicableCities: { type: [String], default: [] },
    region: { type: String, default: 'Global', trim: true },
    category: {
      type: String,
      enum: ['Cultural', 'National', 'Religious', 'Corporate', 'Global', 'Event'],
      default: 'Cultural',
    },
    languages: { type: [String], default: ['English'] },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    year: { type: Number, required: true },
    isRecurring: { type: Boolean, default: true },
    calendarSource: { type: String, default: 'admin_curated' },
    status: {
      type: String,
      enum: ['DRAFT', 'VERIFIED', 'ARCHIVED'],
      default: 'DRAFT',
    },
    approved: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'festivals' }
);

FestivalSchema.index({ approved: 1, startDate: 1 });
FestivalSchema.index({ country: 1, year: 1 });

export const Festival = mongoose.model<IFestival>('Festival', FestivalSchema);
