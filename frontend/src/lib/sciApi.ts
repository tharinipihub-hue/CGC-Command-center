const SCI_BASE = '/api/sci';

export interface SciUser {
  id?: string;
  _id?: string;
  email: string;
  name?: string;
  role: string;
  authSource?: 'competitor' | 'command_centre';
}

export interface SciAnalysis {
  _id?: string;
  id?: string;
  analysisId?: string;
  domain?: string;
  targetDomain?: string;
  companyName?: string | null;
  selectedCompetitorsCount?: number;
  competitorsCount?: number | null;
  competitors?: Array<string | { companyName?: string; domain?: string }>;
  status: string;
  processingStage?: string | null;
  processingMessage?: string | null;
  stageUpdatedAt?: string | null;
  hasPdfReport?: boolean;
  hasExcelReport?: boolean;
  hasSavedResearch?: boolean;
  pdfReportUrl?: string | null;
  excelReportUrl?: string | null;
  errorMessage?: string | null;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string | null;
  summary?: Record<string, unknown>;
  results?: unknown;
  providerStatuses?: {
    target?: { domain?: string | null; seo?: { status?: string; error?: string | null } | null; linkedin?: { status?: string; error?: string | null } | null; website?: { status?: string; error?: string | null } | null } | null;
    competitors?: Array<{ domain?: string | null; seo?: { status?: string; error?: string | null } | null; linkedin?: { status?: string; error?: string | null } | null; website?: { status?: string; error?: string | null } | null }>;
  } | null;
}

async function sciRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('sns_auth_token') || sessionStorage.getItem('sns_auth_token')
      : null;

  const res = await fetch(`${SCI_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || data?.message || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return (data?.data ?? data) as T;
}

async function sciBlobRequest(path: string, expectedType: string, expectedSignature: number[] | string): Promise<Blob> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('sns_auth_token') || sessionStorage.getItem('sns_auth_token')
      : null;
  const res = await fetch(`${SCI_BASE}${path}`, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data?.error?.message || data?.message || `Request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const blob = await res.blob();
  const header = new Uint8Array(await blob.slice(0, expectedSignature.length).arrayBuffer());
  const signatureMatches = typeof expectedSignature === 'string'
    ? new TextDecoder().decode(header) === expectedSignature
    : expectedSignature.every((byte, index) => header[index] === byte);
  if (res.headers.get('content-type')?.toLowerCase().split(';')[0] !== expectedType || !signatureMatches) {
    throw new Error('The saved report response does not match its expected file format.');
  }
  return blob;
}

export const sciApi = {
  me: () => sciRequest<{ user: SciUser }>('/auth/me'),
  getDashboardStats: () => sciRequest<Record<string, unknown>>('/dashboard/stats'),
  getDashboardOverview: () => sciRequest<Record<string, unknown>>('/dashboard/overview'),
  listAnalyses: async () => {
    type AnalysisPage = { analyses?: SciAnalysis[]; items?: SciAnalysis[]; total?: number; page?: number; pageSize?: number; totalPages?: number };
    const first = await sciRequest<AnalysisPage>('/analyses?page=1&pageSize=100&status=all');
    const items = first.items || first.analyses || [];
    const totalPages = Math.max(1, first.totalPages || 1);
    const remaining = await Promise.all(Array.from({ length: totalPages - 1 }, (_, index) =>
      sciRequest<AnalysisPage>(`/analyses?page=${index + 2}&pageSize=100&status=all`),
    ));
    const allItems = [...items, ...remaining.flatMap((page) => page.items || page.analyses || [])];
    return { ...first, items: allItems, analyses: allItems, total: first.total ?? allItems.length };
  },
  createAnalysis: (payload: Record<string, unknown>, idempotencyKey?: string) =>
    sciRequest<{ analysis?: SciAnalysis; analysisId?: string; id?: string }>('/analyses', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify(payload),
    }),
  recoverSavedResearch: (id: string) => sciRequest<{ analysisId: string; status: string; processingMessage?: string }>(`/analyses/${encodeURIComponent(id)}/recover-saved-research`, { method: 'POST', body: JSON.stringify({}) }),
  deleteAnalysis: (id: string) => sciRequest<{ deleted: boolean }>(`/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteAnalyses: (analysisIds: string[]) => sciRequest<{ deletedIds: string[]; inProgressIds: string[]; notFoundIds: string[] }>('/analyses/bulk', { method: 'DELETE', body: JSON.stringify({ analysisIds }) }),
  getWorkbenchStatus: () => sciRequest<{ state: 'configured' | 'not_configured'; message: string }>('/analyses/workbench/status'),
  getAnalysis: (id: string) => sciRequest<SciAnalysis>(`/analyses/${encodeURIComponent(id)}`),
  getAnalysisStatus: (id: string) => sciRequest<{ status?: string; processingStage?: string | null; processingMessage?: string | null; errorMessage?: string | null }>(`/analyses/${encodeURIComponent(id)}/status`),
  getReports: (id: string) => sciRequest<Record<string, unknown>>(`/analyses/${encodeURIComponent(id)}/reports`),
  getPdfBlob: (id: string) => sciBlobRequest(`/analyses/${encodeURIComponent(id)}/reports/pdf`, 'application/pdf', '%PDF-'),
  getExcelBlob: (id: string) => sciBlobRequest(
    `/analyses/${encodeURIComponent(id)}/reports/xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    [0x50, 0x4b, 0x03, 0x04],
  ),
  getHealth: () =>
    sciRequest<{ mongodbConnected?: boolean; services?: { mongodb?: string | { status?: string }; snsWorkbench?: unknown } }>('/health'),
};
