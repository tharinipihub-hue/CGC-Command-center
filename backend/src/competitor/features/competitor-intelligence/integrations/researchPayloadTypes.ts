import type { ProviderResearch } from './providerResearchService';

export interface ResearchPayload {
  analysis_id: string;
  idempotency_key?: string;
  callback?: { analysis_id: string; url?: string };
  target_domain: string;
  company_context?: {
    company_name?: string | null;
    industry?: string | null;
    description?: string | null;
    products_and_services?: string | null;
    target_market?: string | null;
    target_audience?: string | null;
  };
  linkedin_url?: string;
  location_code?: number;
  language_code: string;
  keyword_limit: number;
  competitors: Array<{
    domain: string;
    linkedin_url?: string;
    company_name?: string;
    industry?: string | null;
    description?: string | null;
  }>;
  source_research?: ProviderResearch;
}
