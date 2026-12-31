import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const createContactSchema = z.object({
  name: z.string().min(1, 'Name is required').max(120),
  email: z.string().email('Valid email is required'),
  company: z.string().max(150).optional().default(''),
  sector: z.string().max(100).optional().default(''),
  role: z.string().max(100).optional().default(''),
  location: z.string().max(120).optional().default('Global'),
  phone: z.string().max(40).optional().default(''),
  city: z.string().max(100).optional().default(''),
  state: z.string().max(100).optional().default(''),
  country: z.string().max(100).optional().default(''),
  website: z.string().max(255).optional().default(''),
  optIn: z.boolean().optional(),
  suppressed: z.boolean().optional(),
});

export const intelSearchSchema = z.object({
  query: z.string().min(2, 'Search query must be at least 2 characters').max(300),
  search_depth: z.enum(['basic', 'advanced']).optional().default('basic'),
  time_range: z.enum(['day', 'week', 'month', 'year']).optional().default('month'),
  include_domains: z.array(z.string()).optional(),
});

export const generateCampaignSchema = z.object({
  campaign_type: z.enum(['newsletter', 'occasion']).default('newsletter'),
  brief: z.string().min(3, 'Campaign brief must be at least 3 characters').max(25000),
  occasion_name: z.string().max(200).optional(),
  recipient_name: z.string().max(120).optional(),
  recipient_email: z.string().email().optional().or(z.literal('')),
  company: z.string().max(150).optional(),
  sector: z.string().max(100).optional(),
  designation: z.string().max(100).optional(),
  location: z.string().max(120).optional(),
});

export const dispatchCampaignSchema = z.object({
  campaignType: z.enum(['newsletter', 'occasion']).default('newsletter'),
  brief: z.string().max(25000).optional().default(''),
  recipients: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        email: z.string().email('Valid recipient email is required'),
        company: z.string().max(150).optional().default(''),
      })
    )
    .min(1, 'At least one recipient is required')
    .max(500, 'Maximum 500 recipients per batch'),
  templateId: z.number().int().positive().optional(),
  subject: z.string().min(1, 'Subject is required').max(300),
  headline: z.string().max(300).optional().default(''),
  hero_body_1: z.string().max(5000).optional().default(''),
  hero_body_2: z.string().max(5000).optional().default(''),
  pillars: z.array(z.string()).optional().default([]),
  htmlEmail: z.string().optional(),
  generatedContent: z.record(z.string(), z.unknown()).optional(),
  greeting: z.string().max(300).optional(),
  ctaText: z.string().max(300).optional(),
  ctaUrl: z.string().max(2000).optional(),
  images: z.array(z.record(z.string(), z.unknown())).optional(),
  runAt: z.string().optional(),
  scheduledTimezone: z.string().optional(),
});

export const unsubscribeQuerySchema = z.object({
  email: z.string().email('Valid email is required'),
  token: z.string().optional(),
});

export const festivalSchema = z.object({
  festivalName: z.string().min(2, 'Festival name is required').max(150),
  description: z.string().max(1000).optional().default(''),
  country: z.string().min(2, 'Country is required').max(100),
  state: z.string().max(100).optional().default(''),
  city: z.string().max(100).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  website: z.string().max(255).optional().default(''),
  applicableStates: z.array(z.string()).optional().default([]),
  applicableCities: z.array(z.string()).optional().default([]),
  region: z.string().max(100).optional().default('Global'),
  category: z.enum(['Cultural', 'National', 'Religious', 'Corporate', 'Global', 'Event']).optional().default('Cultural'),
  languages: z.array(z.string()).optional().default(['English']),
  startDate: z.string().min(4),
  endDate: z.string().min(4),
  year: z.number().int().min(2024).max(2100),
  isRecurring: z.boolean().optional().default(true),
  calendarSource: z.string().optional().default('admin_curated'),
  status: z.enum(['DRAFT', 'VERIFIED', 'ARCHIVED']).optional().default('VERIFIED'),
  approved: z.boolean().optional().default(true),
});

export const scheduleCampaignSchema = z.object({
  runAt: z.string().min(4, 'Valid ISO date is required'),
  timezone: z.string().optional().default('UTC'),
});
