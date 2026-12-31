import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  password: z.string().min(1).max(200),
});

export const passwordSchema = z.string().min(12).max(200).regex(/[A-Za-z]/, 'Password must include a letter.').regex(/[0-9]/, 'Password must include a number.');

export const createUserSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  displayName: z.string().trim().min(1).max(120),
  password: passwordSchema,
  role: z.enum(['super_admin', 'admin', 'user', 'developer']),
});

export const updateUserSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  role: z.enum(['super_admin', 'admin', 'user', 'developer']).optional(),
}).strict().refine((value) => value.displayName !== undefined || value.role !== undefined, 'Provide a display name or role to update.');

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
}).strict().refine((value) => value.currentPassword !== value.newPassword, 'Choose a new password different from the current password.');

export const passwordResetSchema = z.object({ newPassword: passwordSchema }).strict();
