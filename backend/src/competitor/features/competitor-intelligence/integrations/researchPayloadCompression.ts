import type { CompanyResearch, ProviderResearch } from './providerResearchService';
import type { ResearchPayload } from './researchPayloadTypes';

export const MAX_ESTIMATED_ANALYSIS_TOKENS = 60_000;
// Deliberately conservative; no tokenizer package is present and byte-rich JSON can tokenize densely.
const ESTIMATED_CHARS_PER_TOKEN = 2.5;
const MIN_EXCERPT_CHARS = 160;
const WEBSITE_EXCERPT_LIMIT = 1_200;
const WEBSITE_EXCERPT_FLOOR = 0;
const SEO_KEYWORD_LIMITS = [50, 25, 12, 8, 5] as const;
// Reserves budget for the configured SCI prompt (integrity rules + report sections); instruction text stays in Workbench.
export const SCI_INSTRUCTION_TOKEN_RESERVE = 2_400;

/** Conservative size estimate for serialized JSON plus the complete system instructions. */
export function estimateAnalysisInputTokens(payload: unknown, instructionText = ''): number {
  const instructionTokens = instructionText ? Math.ceil(Buffer.byteLength(instructionText, 'utf8') / ESTIMATED_CHARS_PER_TOKEN) : SCI_INSTRUCTION_TOKEN_RESERVE;
  // String inputs are already serialized JSON; stringify only object payloads.
  const serializedPayload = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return Math.ceil(Buffer.byteLength(serializedPayload, 'utf8') / ESTIMATED_CHARS_PER_TOKEN) + instructionTokens + 64;
}

function compact(value: unknown): unknown {
  if (Array.isArray(value)) {
    const compacted = value.map(compact).filter((item) => item !== undefined);
    return compacted.length ? compacted : undefined;
  }
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string') return value.trim() || undefined;
    return value === null ? undefined : value;
  }
  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    // Transport metadata is not analysis evidence and can contain duplicated headers/raw provider envelopes.
    if (/^(headers|responseHeaders|requestHeaders|rawResponse|raw_response|request|response|collectedAt|timestamp|traceId|taskId|task_id)$/i.test(key)) continue;
    const cleaned = compact(child);
    if (cleaned !== undefined) output[key] = cleaned;
  }
  return Object.keys(output).length ? output : undefined;
}

function uniqueStrings(values: unknown, max: number): string[] | undefined {
  if (!Array.isArray(values)) return undefined;
  const result = [...new Set(values.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter(Boolean))].slice(0, max);
  return result.length ? result : undefined;
}

function compactSeoData(data: Record<string, unknown>, keywordLimit: number): Record<string, unknown> {
  const cleaned = compact(data) as Record<string, unknown> | undefined;
  if (!cleaned || !Array.isArray(data.keywords)) return cleaned ?? {};

  const unique = new Map<string, Record<string, unknown>>();
  for (const item of data.keywords) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const keyword = item as Record<string, unknown>;
    const text = typeof keyword.keyword === 'string' ? keyword.keyword.trim() : '';
    if (!text) continue;
    const key = text.toLocaleLowerCase();
    const existing = unique.get(key);
    if (!existing) unique.set(key, keyword);
    else {
      const currentRank = typeof existing.rankPosition === 'number' ? existing.rankPosition : Infinity;
      const nextRank = typeof keyword.rankPosition === 'number' ? keyword.rankPosition : Infinity;
      if (nextRank < currentRank) unique.set(key, keyword);
    }
  }

  const entries = [...unique.values()];
  const byRank = [...entries].sort((a, b) => {
    const rankA = typeof a.rankPosition === 'number' ? a.rankPosition : Infinity;
    const rankB = typeof b.rankPosition === 'number' ? b.rankPosition : Infinity;
    return rankA - rankB || Number(b.searchVolume ?? 0) - Number(a.searchVolume ?? 0);
  });
  const byVolume = [...entries].sort((a, b) => Number(b.searchVolume ?? 0) - Number(a.searchVolume ?? 0));
  const selected = new Map<string, Record<string, unknown>>();
  // Keep the strongest ranking evidence and also retain high-volume terms that may reveal opportunities.
  for (const item of byRank.slice(0, Math.ceil(keywordLimit * 0.7))) selected.set(String(item.keyword).toLowerCase(), item);
  for (const item of byVolume) {
    if (selected.size >= keywordLimit) break;
    selected.set(String(item.keyword).toLowerCase(), item);
  }
  for (const item of byRank) {
    if (selected.size >= keywordLimit) break;
    selected.set(String(item.keyword).toLowerCase(), item);
  }

  const keywords = [...selected.values()].map((item) => compact(item) as Record<string, unknown>);
  return {
    ...cleaned,
    keywords,
    ...(entries.length > keywords.length ? {
      keywordEvidence: {
        availableUniqueKeywords: entries.length,
        includedKeywords: keywords.length,
        omittedKeywords: entries.length - keywords.length,
        selection: 'Best ranking positions plus highest search-volume terms.',
      },
    } : {}),
  };
}

function relevantExcerpt(content: string, company: CompanyResearch, excerptLimit: number): string | undefined {
  if (!content || excerptLimit <= 0) return undefined;
  const terms = new Set<string>([company.domain.replace(/^www\./, '').split('.')[0].toLowerCase()]);
  const keywords = company.seo.data?.keywords;
  if (Array.isArray(keywords)) for (const item of keywords) {
    if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).keyword === 'string') {
      terms.add(((item as Record<string, unknown>).keyword as string).toLowerCase());
    }
  }
  const candidates = content.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter((part) => part.length > 45);
  const ranked = candidates.map((text, index) => ({
    text,
    index,
    score: [...terms].reduce((score, term) => term.length > 2 && text.toLowerCase().includes(term) ? score + 2 : score, 0)
      + (/(service|solution|platform|industry|customer|expertise|business|technology|digital|software|cloud|data|ai)/i.test(text) ? 1 : 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index);
  const selected: string[] = [];
  let used = 0;
  for (const item of ranked) {
    const remaining = excerptLimit - used;
    if (remaining < MIN_EXCERPT_CHARS) break;
    const snippet = item.text.slice(0, remaining);
    selected.push(snippet);
    used += snippet.length + 1;
  }
  return selected.length ? selected.join('\n').slice(0, excerptLimit) : content.slice(0, excerptLimit).trim();
}

function compactCompany(company: CompanyResearch, excerptLimit: number, keywordLimit: number): CompanyResearch {
  const seo = {
    status: company.seo.status,
    ...(company.seo.error ? { error: company.seo.error } : {}),
    ...(company.seo.data ? { data: compactSeoData(company.seo.data, keywordLimit) } : {}),
  };
  const linkedin = {
    status: company.linkedin.status,
    ...(company.linkedin.error ? { error: company.linkedin.error } : {}),
    ...(company.linkedin.data ? { data: compact(company.linkedin.data) as Record<string, unknown> | undefined } : {}),
  };
  const websiteData = company.website.data ?? {};
  const content = typeof websiteData.content === 'string' ? websiteData.content : '';
  const excerpt = relevantExcerpt(content, company, excerptLimit) ?? '';
  const website = {
    status: company.website.status,
    ...(company.website.error ? { error: company.website.error } : {}),
    ...(company.website.data ? {
      data: {
        ...(typeof websiteData.domain === 'string' ? { domain: websiteData.domain } : {}),
        ...(typeof websiteData.title === 'string' && websiteData.title.trim() ? { title: websiteData.title.trim() } : {}),
        ...(uniqueStrings(websiteData.pageTitles, 12) ? { pageTitles: uniqueStrings(websiteData.pageTitles, 12) } : {}),
        ...(typeof websiteData.metaDescription === 'string' && websiteData.metaDescription.trim() ? { metaDescription: websiteData.metaDescription.trim().slice(0, 500) } : {}),
        ...(uniqueStrings(websiteData.headings, 24) ? { headings: uniqueStrings(websiteData.headings, 24) } : {}),
        ...(uniqueStrings(websiteData.pages, 12) ? { pages: uniqueStrings(websiteData.pages, 12) } : {}),
        ...(typeof websiteData.wordCount === 'number' ? { wordCount: websiteData.wordCount } : {}),
        ...(excerpt ? { excerpt } : {}),
      },
    } : {}),
  };
  return { domain: company.domain, seo, linkedin, website } as CompanyResearch;
}

function buildCompactPayload(payload: ResearchPayload, excerptLimit: number, keywordLimit: number): ResearchPayload {
  const research = payload.source_research;
  if (!research) return payload;
  return {
    analysis_id: payload.analysis_id,
    ...(payload.idempotency_key ? { idempotency_key: payload.idempotency_key } : {}),
    // Keep callback routing separate from research; the active Workbench LLM node must not interpolate this field.
    ...(payload.callback ? { callback: payload.callback } : {}),
    target_domain: payload.target_domain,
    ...(payload.company_context ? { company_context: compact(payload.company_context) as ResearchPayload['company_context'] } : {}),
    ...(payload.linkedin_url ? { linkedin_url: payload.linkedin_url } : {}),
    ...(payload.location_code ? { location_code: payload.location_code } : {}),
    language_code: payload.language_code,
    keyword_limit: payload.keyword_limit,
    competitors: payload.competitors.map((competitor) => compact(competitor) as ResearchPayload['competitors'][number]),
    source_research: {
      target: compactCompany(research.target, excerptLimit, keywordLimit),
      competitors: research.competitors.map((company) => compactCompany(company, excerptLimit, keywordLimit)),
      ...(research.targetDomainResolution ? { targetDomainResolution: compact(research.targetDomainResolution) as ProviderResearch['targetDomainResolution'] } : {}),
      ...(research.competitorDiscovery ? { competitorDiscovery: compact(research.competitorDiscovery) as ProviderResearch['competitorDiscovery'] } : {}),
      ...(research.discoveredCompetitors?.length ? { discoveredCompetitors: compact(research.discoveredCompetitors) as ProviderResearch['discoveredCompetitors'] } : {}),
    },
  };
}

/**
 * Compact transport-only website and ranked-keyword detail while preserving top-level metrics and every provider
 * status/error. If ranked keywords are sampled, the payload says how many were omitted and how selection worked.
 */
export function compressResearchPayloadForWorkbench(
  payload: ResearchPayload,
  instructionText = '',
  maxTokens = MAX_ESTIMATED_ANALYSIS_TOKENS,
): { payload: ResearchPayload; estimatedTokens: number } {
  for (const keywordLimit of SEO_KEYWORD_LIMITS) {
    let excerptLimit = WEBSITE_EXCERPT_LIMIT;
    let compactPayload = buildCompactPayload(payload, excerptLimit, keywordLimit);
    let estimatedTokens = estimateAnalysisInputTokens(compactPayload, instructionText);
    while (estimatedTokens > maxTokens && excerptLimit > WEBSITE_EXCERPT_FLOOR) {
      excerptLimit = Math.max(WEBSITE_EXCERPT_FLOOR, Math.floor(excerptLimit * 0.65));
      compactPayload = buildCompactPayload(payload, excerptLimit, keywordLimit);
      estimatedTokens = estimateAnalysisInputTokens(compactPayload, instructionText);
    }
    if (estimatedTokens <= maxTokens) return { payload: compactPayload, estimatedTokens };
  }
  const smallestPayload = buildCompactPayload(payload, WEBSITE_EXCERPT_FLOOR, SEO_KEYWORD_LIMITS.at(-1)!);
  const estimatedTokens = estimateAnalysisInputTokens(smallestPayload, instructionText);
  throw new Error(`SCI research payload remains too large (${estimatedTokens} estimated tokens; limit ${maxTokens}) after trimming website excerpts and retaining up to ${SEO_KEYWORD_LIMITS.at(-1)} representative ranked keywords per company. SEO metrics, provider statuses, and errors were preserved.`);
}

export function deduplicateResearchByDomain(research: ProviderResearch): ProviderResearch {
  const targetDomain = research.target.domain.toLowerCase();
  const seen = new Set([targetDomain]);
  return {
    target: research.target,
    ...(research.targetDomainResolution ? { targetDomainResolution: research.targetDomainResolution } : {}),
    ...(research.competitorDiscovery ? { competitorDiscovery: research.competitorDiscovery } : {}),
    ...(research.discoveredCompetitors ? { discoveredCompetitors: research.discoveredCompetitors } : {}),
    competitors: research.competitors.filter(({ domain }) => {
      const key = domain.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  };
}
