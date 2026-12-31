const CONFIGURED_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const API_URL =
  typeof window !== 'undefined' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(CONFIGURED_API_URL)
    ? '/api/v1'
    : CONFIGURED_API_URL;

export type Role = 'super_admin' | 'admin' | 'user';

export interface ContactRecord {
  _id?: string;
  name: string;
  email: string;
  company: string;
  sector: string;
  role: string;
  location: string;
  optIn: boolean;
  suppressed: boolean;
}

export interface BrevoTemplate {
  id: number;
  name: string;
  subject: string;
  isActive: boolean;
}

export interface GeneratedCopy {
  header_title: string;
  header_subtitle: string;
  subject: string;
  headline: string;
  hero_body_1: string;
  hero_body_2: string;
  hero_body_3?: string;
  hero_body_4?: string;
  section2_intro?: string;
  cta_heading?: string;
  cta_body?: string;
  cta_button_text?: string;
  closing_body?: string;
  closing_tagline?: string;
  pillars: string[];
  html_email?: string;
  content_source: string;
}

export interface QueueJob {
  _id: string;
  jobId: string;
  campaignType: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  status: string;
  providerMessageId?: string;
  deliveredCount?: number;
  openedCount?: number;
  clickedCount?: number;
  events?: Array<{ type: string; link?: string; timestamp?: string }>;
  error?: string;
  createdAt: string;
}

export interface FestivalCountry {
  code: string;
  name: string;
  displayName: string;
  aliases: string[];
}

export interface FestivalLibraryRecord {
  _id?: string;
  festivalName: string;
  country: string;
  startDate: string;
  endDate: string;
  category?: string;
  status?: string;
  description?: string;
}

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token =
    authToken ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('sns_auth_token') || sessionStorage.getItem('sns_auth_token')
      : null);

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected server response (${res.status}).`);
  }
  if (!res.ok || json.success === false) {
    throw new Error(json.error?.message || `Request failed (${res.status})`);
  }
  return json.data as T;
}

export async function forgotPassword(email: string) {
  return request<{ sent: boolean; message: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPassword(token: string, newPassword: string) {
  return request<{ reset: boolean; message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

export const api = {
  health: () => request<{ service: string; version: string; mongodbConnected: boolean }>('/health'),
  register: (name: string, email: string, password: string) =>
    request<{ token: string; user: { email: string; role: Role; name?: string } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  getAllowedDomains: () => request<{ domains: string[] }>('/settings/domains'),
  updateAllowedDomains: (domains: string[]) =>
    request<{ domains: string[] }>('/settings/domains', {
      method: 'PUT',
      body: JSON.stringify({ domains }),
    }),
  transferSuperAdmin: (targetUserId: string) =>
    request<{ transferredTo: string }>('/users/transfer-super-admin', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    }),
  getAuditLogs: () =>
    request<{ logs: Array<{ _id: string; actorEmail: string; actorRole: string; action: string; details: string; createdAt: string }> }>('/audit-logs'),
  login: (email: string, password: string) =>
    request<{ token: string; user: { email: string; role: Role; name?: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: { email: string; role: Role } }>('/auth/me'),
  getUsers: () => request<{ users: Array<{ _id: string; email: string; name?: string; role: Role; isActive: boolean }> }>('/users'),
  createUser: (payload: { email: string; password: string; name?: string; role: Role }) =>
    request<{ user: { email: string; role: Role; name?: string } }>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: string,
    payload: {
      name?: string;
      role?: Role;
      isActive?: boolean;
      agentPermissions?: { digitalNurturing?: boolean; competitorIntelligence?: boolean };
    }
  ) =>
    request<{ user: { _id: string; email: string; name?: string; role: Role; isActive: boolean } }>(`/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateProfile: (name: string) =>
    request<{ user: { email: string; role: Role; name?: string } }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ changed: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  getContacts: () => request<{ contacts: ContactRecord[] }>('/contacts'),
  addContact: (contact: Partial<ContactRecord>) =>
    request<{ contact: ContactRecord }>('/contacts', {
      method: 'POST',
      body: JSON.stringify(contact),
    }),
  deleteContact: (email: string) =>
    request<{ deleted: boolean; email: string }>(`/contacts/${encodeURIComponent(email)}`, {
      method: 'DELETE',
    }),
  syncSheets: (sheetUrl: string) =>
    request<{ imported: number }>('/contacts/sync-sheets', {
      method: 'POST',
      body: JSON.stringify({ sheetUrl }),
    }),
  getBrevoTemplates: () => request<{ templates: BrevoTemplate[] }>('/brevo/templates'),
  extractWhitepaper: async (file: File) => {
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('sns_auth_token') || sessionStorage.getItem('sns_auth_token')
        : null;
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_URL}/campaigns/extract-whitepaper`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(
        res.status === 413
          ? 'Uploaded PDF exceeds the server size limit.'
          : `Failed to extract whitepaper (${res.status}).`
      );
    }
    if (!res.ok || !json.success) {
      throw new Error(json?.error?.message || `Failed to extract whitepaper (${res.status}).`);
    }
    return json.data as { filename: string; characters: number; brief: string };
  },
  generateCampaign: (payload: {
    campaign_type: 'newsletter' | 'occasion';
    brief: string;
    occasion_name?: string;
    recipient_name?: string;
    recipient_email?: string;
    company?: string;
    sector?: string;
  }) =>
    request<GeneratedCopy>('/campaigns/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  dispatchCampaign: (payload: {
    campaignType: 'newsletter' | 'occasion';
    brief: string;
    recipients: Array<{ name: string; email: string; company?: string }>;
    templateId?: number;
    subject: string;
    headline: string;
    hero_body_1: string;
    hero_body_2: string;
    pillars: string[];
    htmlEmail?: string;
    generatedContent?: GeneratedCopy;
    greeting?: string;
    ctaText?: string;
    ctaUrl?: string;
    images?: Array<{
      id: string;
      url: string;
      placement: string;
      widthPct?: number;
      align?: string;
    }>;
    runAt?: string;
    scheduledTimezone?: string;
  }) =>
    request<{ queuedCount: number; jobs: QueueJob[] }>('/campaigns/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  rescheduleCampaign: (id: string, runAt: string, timezone: string) =>
    request<{ job: QueueJob }>(`/campaigns/${encodeURIComponent(id)}/schedule`, {
      method: 'POST',
      body: JSON.stringify({ runAt, timezone }),
    }),
  cancelScheduledCampaign: (id: string) =>
    request<{ cancelled: boolean; id: string }>(`/campaigns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  saveCampaignDraft: (payload: Record<string, any>) =>
    request<{ draft: QueueJob }>('/campaigns/drafts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveDraft: (payload: Record<string, any>) =>
    request<{ draft: QueueJob }>('/campaigns/drafts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  duplicateCampaign: (id: string) =>
    request<{ draft: QueueJob }>(`/campaigns/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),
  deleteCampaignDraft: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/campaigns/${encodeURIComponent(id)}/draft`, {
      method: 'DELETE',
    }),
  archiveCampaign: (id: string) =>
    request<{ job: QueueJob }>(`/campaigns/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
    }),
  getQueue: () => request<{ jobs: QueueJob[] }>('/campaigns/queue'),
  getFestivals: () => request<{ festivals: any[] }>('/festivals'),
  syncFestivals: (countryCode: string, year: number) =>
    request<Record<string, unknown>>('/festivals/sync', {
      method: 'POST',
      body: JSON.stringify({ countryCode, year }),
    }),
  getFestivalCountries: async () => {
    const response = await request<{ countries?: unknown }>('/festivals/countries');
    const countries = Array.isArray(response?.countries) ? response.countries : [];

    return {
      countries: countries.flatMap((value): FestivalCountry[] => {
        if (!value || typeof value !== 'object') return [];
        const country = value as Record<string, unknown>;
        if (typeof country.code !== 'string' || typeof country.name !== 'string') return [];

        return [{
          code: country.code,
          name: country.name,
          displayName: typeof country.displayName === 'string' ? country.displayName : country.name,
          aliases: Array.isArray(country.aliases)
            ? country.aliases.filter((alias): alias is string => typeof alias === 'string')
            : [],
        }];
      }),
    };
  },
  getLibraryFestivals: (country: string, year: number) =>
    request<{ festivals: FestivalLibraryRecord[] }>(
      `/festivals/library?country=${encodeURIComponent(country)}&year=${year}`
    ),
  getUpcomingFestivals: (days = 45) =>
    request<{ festivals: any[] }>(`/festivals/upcoming?days=${days}`),
  createFestival: (payload: Record<string, unknown>) =>
    request<{ festival: any }>('/festivals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFestival: (id: string, payload: Record<string, unknown>) =>
    request<{ festival: any }>(`/festivals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteFestival: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/festivals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getEligibleContacts: (festivalId: string, language?: string) =>
    request<{ contacts: ContactRecord[]; count: number }>(
      `/festivals/${festivalId}/eligible-contacts${language ? `?language=${encodeURIComponent(language)}` : ''}`
    ),
  generateFestivalContent: (festivalId: string, language?: string) =>
    request<{ festival: any; generated: GeneratedCopy }>(`/festivals/${festivalId}/generate`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),
  approveCampaign: (id: string) =>
    request<{ job: QueueJob }>(`/campaigns/${id}/approve`, { method: 'POST' }),
  scheduleCampaign: (id: string, runAt: string, timezone = 'UTC') =>
    request<{ job: QueueJob }>(`/campaigns/${id}/schedule`, {
      method: 'POST',
      body: JSON.stringify({ runAt, timezone }),
    }),
  cancelCampaign: (id: string) =>
    request<{ job: QueueJob }>(`/campaigns/${id}/cancel`, { method: 'POST' }),
  getDashboardOverview: () =>
    request<{
      kpis: {
        totalClients: number;
        activeClients: number;
        emailsSent: number;
        scheduledCampaigns: number;
        upcomingFestivals: number;
        deliveryRate: number | null;
        openRate: number | null;
        clickRate: number | null;
        clickToOpenRate: number | null;
        deliveredCount: number;
        pendingActions: number;
      };
      upcomingFestivals: any[];
      recentCampaigns: QueueJob[];
      recommendations: Array<{ type: string; title: string; detail: string; actionPage: string }>;
    }>('/dashboard/overview'),
  getDashboardAnalytics: (days = 30) =>
    request<{
      rangeDays: number;
      series: Array<{ date: string; accepted: number; failed: number; queued: number }>;
      totals: { accepted: number; failed: number; queued: number };
    }>(`/dashboard/analytics?days=${days}`),
  getTemplateFolders: () =>
    request<{ folders: Array<{ _id: string; name: string; templateCount: number; createdAt?: string }> }>('/template-folders'),
  createTemplateFolder: (name: string) =>
    request<{ folder: { _id: string; name: string; templateCount: number } }>('/template-folders', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameTemplateFolder: (id: string, name: string) =>
    request<{ folder: { _id: string; name: string; templateCount: number } }>(`/template-folders/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
  deleteTemplateFolder: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/template-folders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getSavedTemplates: (params?: { folderId?: string; search?: string; type?: string }) => {
    const qs = new URLSearchParams();
    if (params?.folderId) qs.set('folderId', params.folderId);
    if (params?.search) qs.set('search', params.search);
    if (params?.type && params.type !== 'all') qs.set('type', params.type);
    const q = qs.toString();
    return request<{ templates: any[] }>(`/saved-templates${q ? `?${q}` : ''}`);
  },
  createSavedTemplate: (payload: Record<string, unknown>) =>
    request<{ template: any }>('/saved-templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSavedTemplate: (id: string, payload: { name?: string; folderId?: string }) =>
    request<{ template: any }>(`/saved-templates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSavedTemplate: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/saved-templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  useSavedTemplate: (id: string) =>
    request<{ job: QueueJob }>(`/saved-templates/${encodeURIComponent(id)}/use`, {
      method: 'POST',
    }),
};
