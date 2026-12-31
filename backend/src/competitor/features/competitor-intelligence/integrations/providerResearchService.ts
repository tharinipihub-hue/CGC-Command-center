import { env } from '../../../shared/config/env';
import { normalizeAndValidateDomain } from '../../../shared/utils/domainValidator';

export type ProviderStatus = 'AVAILABLE' | 'NO_RESULTS' | 'SOURCE_FAILED' | 'SOURCE_MISSING';
export interface ProviderResult {
  status: ProviderStatus;
  collectedAt?: string;
  data: Record<string, unknown> | null;
  error: string | null;
}
export interface CompanyResearch {
  domain: string;
  seo: ProviderResult;
  linkedin: ProviderResult;
  website: ProviderResult;
}
export type ProviderResearch = {
  target: CompanyResearch;
  competitors: CompanyResearch[];
  competitorDiscovery?: ProviderResult;
  discoveredCompetitors?: Array<{ companyName: string; domain: string }>;
  targetDomainResolution?: ProviderResult;
};

const now = () => new Date().toISOString();
const result = (status: ProviderStatus, data: Record<string, unknown> | null = null, error: string | null = null): ProviderResult => ({ status, collectedAt: now(), data, error });

export async function resolveCompanyDomain(input: { companyName: string; industry?: string | null; locationCode?: number | null; languageCode: string }): Promise<{ domain: string | null; result: ProviderResult }> {
  const { dataForSeoLogin, dataForSeoPassword } = env.researchProviders;
  if (!dataForSeoLogin || !dataForSeoPassword) return { domain: null, result: result('SOURCE_MISSING', null, 'DataForSEO credentials are not configured for company domain resolution.') };
  try {
    const query = [input.companyName.trim(), input.industry?.trim()].filter(Boolean).join(' ');
    const body = await fetchJson('https://api.dataforseo.com/v3/serp/google/organic/live/advanced', {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${dataForSeoLogin}:${dataForSeoPassword}`).toString('base64')}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify([{ keyword: query, ...(input.locationCode ? { location_code: input.locationCode } : {}), language_code: input.languageCode, depth: 10 }]),
    }, 'DataForSEO company domain resolution');
    const root = record(body);
    const task = Array.isArray(root?.tasks) ? record(root.tasks[0]) : null;
    const taskStatus = typeof task?.status_code === 'number' ? task.status_code : 20000;
    if (taskStatus >= 40000) throw new Error(pickString(task?.status_message) || `DataForSEO domain resolution failed (${taskStatus}).`);
    const taskResult = Array.isArray(task?.result) ? record(task.result[0]) : null;
    const items = Array.isArray(taskResult?.items) ? taskResult.items.map(record).filter((item): item is Record<string, unknown> => Boolean(item)) : [];
    const excluded = /^(google\.|youtube\.|facebook\.|linkedin\.|instagram\.|wikipedia\.|crunchbase\.|zoominfo\.)/i;
    const candidates = items.flatMap((item) => {
      const raw = typeof item.domain === 'string' ? item.domain : typeof item.url === 'string' ? item.url : '';
      const domain = normalizeAndValidateDomain(raw);
      if (!domain || excluded.test(domain) || (item.type && item.type !== 'organic')) return [];
      return [{ domain, title: pickString(item.title) ?? null, position: typeof item.rank_group === 'number' ? item.rank_group : null }];
    }).filter((item, index, all) => all.findIndex((candidate) => candidate.domain === item.domain) === index);
    if (!candidates.length) return { domain: null, result: result('NO_RESULTS', { query, candidates: [] }, 'No suitable company website was found in the available organic search results.') };
    return { domain: candidates[0].domain, result: result('AVAILABLE', { query, resolvedDomain: candidates[0].domain, candidates: candidates.slice(0, 5) }) };
  } catch (error) { return { domain: null, result: sourceFailed(error) }; }
}

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function pickString(...values: unknown[]): string | null {
  return values.find((value): value is string => typeof value === 'string' && value.trim().length > 0)?.toString().trim() ?? null;
}

function withTimeout(timeoutMs: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

async function fetchJson(url: string, init: RequestInit, label: string): Promise<unknown> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const timeout = withTimeout(env.researchProviders.timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: timeout.signal, redirect: 'error' });
      const text = await response.text();
      let body: unknown = null;
      try { body = text ? JSON.parse(text) : null; } catch { throw new Error(`${label} returned an invalid JSON response.`); }
      if (response.ok) return body;
      const retryable = response.status === 429 || response.status >= 500;
      const bodyRecord = record(body);
      lastError = new Error(`${label} request failed (HTTP ${response.status})${pickString(bodyRecord?.message, bodyRecord?.error) ? `: ${pickString(bodyRecord?.message, bodyRecord?.error)}` : '.'}`);
      if (!retryable || attempt === 1) throw lastError;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') lastError = new Error(`${label} timed out.`);
      else if (error instanceof Error) lastError = error;
      else lastError = new Error(`${label} request failed.`);
      if (!(error instanceof TypeError) || attempt === 1) throw lastError;
    } finally {
      timeout.clear();
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw lastError ?? new Error(`${label} request failed.`);
}

async function fetchText(url: string, headers: Record<string, string>, label: string): Promise<string> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const timeout = withTimeout(env.researchProviders.timeoutMs);
    try {
      const response = await fetch(url, { headers, signal: timeout.signal, redirect: 'error' });
      if (!response.ok) {
        lastError = new Error(`${label} request failed (HTTP ${response.status}).`);
        if ((response.status < 500 && response.status !== 429) || attempt === 1) throw lastError;
      } else return await response.text();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') lastError = new Error(`${label} timed out.`);
      else if (error instanceof Error) lastError = error;
      else lastError = new Error(`${label} request failed.`);
      if (!(error instanceof TypeError) || attempt === 1) throw lastError;
    } finally { timeout.clear(); }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw lastError ?? new Error(`${label} request failed.`);
}

function sourceMissing(reason: string): ProviderResult { return result('SOURCE_MISSING', null, reason); }
function sourceFailed(error: unknown): ProviderResult {
  const message = error instanceof Error ? error.message : 'Provider request failed.';
  return result('SOURCE_FAILED', null, message.slice(0, 500));
}

async function collectSeo(domain: string, locationCode: number | null, languageCode: string, limit: number): Promise<ProviderResult> {
  const { dataForSeoLogin, dataForSeoPassword } = env.researchProviders;
  if (!dataForSeoLogin || !dataForSeoPassword) return sourceMissing('DataForSEO credentials are not configured.');
  try {
    const body = await fetchJson('https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${dataForSeoLogin}:${dataForSeoPassword}`).toString('base64')}`,
        'Content-Type': 'application/json', Accept: 'application/json',
      },
      body: JSON.stringify([{ target: domain, ...(locationCode ? { location_code: locationCode } : {}), language_code: languageCode, limit }]),
    }, 'DataForSEO');
    const root = record(body);
    const task = Array.isArray(root?.tasks) ? record(root.tasks[0]) : null;
    const taskStatus = typeof task?.status_code === 'number' ? task.status_code : 20000;
    if (taskStatus >= 40000) throw new Error(pickString(task?.status_message) || `DataForSEO task failed (${taskStatus}).`);
    const taskResult = Array.isArray(task?.result) ? record(task.result[0]) : null;
    const items = Array.isArray(taskResult?.items) ? taskResult.items.map(record).filter((v): v is Record<string, unknown> => Boolean(v)) : [];
    if (!items.length) return result('NO_RESULTS', { domain, keywords: [], totalCount: typeof taskResult?.total_count === 'number' ? taskResult.total_count : null });
    const keywords = items.map((item) => {
      const keywordInfo = record(item.keyword_data) ?? {};
      const info = record(keywordInfo.keyword_info) ?? {};
      const keywordProperties = record(keywordInfo.keyword_properties) ?? {};
      const rankInfo = record(item.ranked_serp_element) ?? {};
      const serpItem = record(rankInfo.serp_item) ?? {};
      return {
        keyword: pickString(keywordInfo.keyword, item.keyword) ?? null,
        searchVolume: typeof info.search_volume === 'number' ? info.search_volume : null,
        cpc: typeof info.cpc === 'number' ? info.cpc : null,
        competition: typeof info.competition === 'number' ? info.competition : null,
        difficulty: typeof keywordProperties.keyword_difficulty === 'number' ? keywordProperties.keyword_difficulty : null,
        intent: pickString(record(keywordInfo.search_intent_info)?.main_intent) ?? null,
        rankPosition: typeof serpItem.rank_group === 'number' ? serpItem.rank_group : null,
        url: pickString(serpItem.url) ?? null,
      };
    });
    return result('AVAILABLE', { domain, keywords, totalCount: typeof taskResult?.total_count === 'number' ? taskResult.total_count : null });
  } catch (error) { return sourceFailed(error); }
}

async function discoverCompetitors(domain: string, locationCode: number | null, languageCode: string, limit: number): Promise<ProviderResult> {
  const { dataForSeoLogin, dataForSeoPassword } = env.researchProviders;
  if (!dataForSeoLogin || !dataForSeoPassword) return result('SOURCE_MISSING', null, 'DataForSEO credentials are not configured for competitor discovery.');
  try {
    const body = await fetchJson('https://api.dataforseo.com/v3/dataforseo_labs/google/competitors_domain/live', {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${dataForSeoLogin}:${dataForSeoPassword}`).toString('base64')}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify([{ target: domain, ...(locationCode ? { location_code: locationCode } : {}), language_code: languageCode, limit }]),
    }, 'DataForSEO competitor discovery');
    const root = record(body);
    const task = Array.isArray(root?.tasks) ? record(root.tasks[0]) : null;
    const taskStatus = typeof task?.status_code === 'number' ? task.status_code : 20000;
    if (taskStatus >= 40000) throw new Error(pickString(task?.status_message) || `DataForSEO competitor discovery failed (${taskStatus}).`);
    const taskResult = Array.isArray(task?.result) ? record(task.result[0]) : null;
    const items = Array.isArray(taskResult?.items) ? taskResult.items.map(record).filter((item): item is Record<string, unknown> => Boolean(item)) : [];
    const candidates = items.map((item) => {
      const foundDomain = pickString(item.domain, item.target);
      const normalizedDomain = foundDomain ? normalizeDomain(foundDomain) : '';
      if (!normalizedDomain || normalizedDomain === domain) return null;
      return {
        domain: normalizedDomain,
        companyName: pickString(item.title, item.name, item.company_name) || normalizedDomain,
        ...(typeof item.avg_position === 'number' ? { averagePosition: item.avg_position } : {}),
        ...(typeof item.intersection === 'number' ? { keywordIntersection: item.intersection } : {}),
        ...(typeof item.relevance === 'number' ? { relevance: item.relevance } : {}),
      };
    }).filter((item): item is NonNullable<typeof item> => Boolean(item));
    const unique = candidates.filter((item, index, all) => all.findIndex((candidate) => candidate.domain === item.domain) === index);
    if (!unique.length) return result('NO_RESULTS', { domain, candidates: [], totalCount: typeof taskResult?.total_count === 'number' ? taskResult.total_count : 0 });
    return result('AVAILABLE', { domain, candidates: unique, totalCount: typeof taskResult?.total_count === 'number' ? taskResult.total_count : unique.length });
  } catch (error) { return sourceFailed(error); }
}

async function collectLinkedin(linkedinUrl?: string | null): Promise<ProviderResult> {
  if (!linkedinUrl) return sourceMissing('No LinkedIn company URL was provided for this company.');
  if (!env.researchProviders.harvestApiKey) return sourceMissing('Harvest credentials are not configured.');
  try {
    const url = new URL('https://api.harvestapi.io/linkedin/company');
    url.searchParams.set('query', linkedinUrl);
    const body = record(await fetchJson(url.toString(), { headers: { 'X-API-Key': env.researchProviders.harvestApiKey, Accept: 'application/json' } }, 'Harvest'));
    const company = record(body?.element);
    if (!company || !Object.keys(company).length) return result('NO_RESULTS', { company: null });
    const normalized = {
      name: pickString(company.name, company.title),
      linkedinUrl: pickString(company.linkedinUrl, company.url, linkedinUrl),
      description: pickString(company.description, company.about),
      industry: pickString(company.industry, company.industries),
      location: pickString(company.headquarters, company.location, company.locations),
      followers: typeof company.followers === 'number' ? company.followers : null,
      employeeCount: typeof company.staffCount === 'number' ? company.staffCount : typeof company.employeeCount === 'number' ? company.employeeCount : null,
      website: pickString(company.website),
    };
    return result('AVAILABLE', { company: normalized });
  } catch (error) { return sourceFailed(error); }
}

async function collectWebsite(domain: string): Promise<ProviderResult> {
  const apiKey = env.researchProviders.jinaApiKey;
  try {
    const headers = { ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}), Accept: 'text/plain' };
    const homepageUrl = `https://r.jina.ai/https://${domain}/`;
    const homepage = await fetchText(homepageUrl, headers, 'Jina Reader');
    if (!homepage.trim()) return result('NO_RESULTS', { domain, content: '', wordCount: 0 });
    const sourceHost = domain.toLowerCase().replace(/^www\./, '');
    const linkedPages = [...homepage.matchAll(/\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/gi)]
      .map((match) => match[1])
      .flatMap((href) => {
        try {
          const parsed = new URL(href, `https://${domain}`);
          const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
          if (host !== sourceHost || !/^\/(about|company|services?|solutions?|products?)(\/|$)/i.test(parsed.pathname)) return [];
          return [parsed.toString()];
        } catch { return []; }
      })
      .filter((url, index, all) => all.indexOf(url) === index)
      .slice(0, 3);
    const extraResults = await Promise.all(linkedPages.map(async (pageUrl) => {
      const jinaUrl = `https://r.jina.ai/${pageUrl}`;
      try { return { url: pageUrl, content: await fetchText(jinaUrl, headers, 'Jina Reader'), error: null as string | null }; }
      catch (error) { return { url: pageUrl, content: '', error: error instanceof Error ? error.message : 'Jina Reader page request failed.' }; }
    }));
    const allPages = [{ url: `https://${domain}/`, content: homepage }, ...extraResults.filter((page) => page.content.trim())];
    const combinedContent = allPages.map((page) => `Page: ${page.url}\n${page.content}`).join('\n\n');
    const title = homepage.match(/^Title:\s*(.+)$/im)?.[1]?.trim() ?? null;
    const description = homepage.match(/^Description:\s*(.+)$/im)?.[1]?.trim() ?? null;
    const headings = [...combinedContent.matchAll(/^#{1,6}\s+(.+)$/gm)].slice(0, 60).map((match) => match[1].trim());
    const pageTitles = allPages.map((page) => page.content.match(/^Title:\s*(.+)$/im)?.[1]?.trim()).filter((value): value is string => Boolean(value));
    const wordCount = combinedContent.trim().split(/\s+/).length;
    const partialErrors = extraResults.filter((page) => page.error).map((page) => `${page.url}: ${page.error}`);
    return result('AVAILABLE', { domain, title, metaDescription: description, pageTitles, headings, wordCount, pages: allPages.map((page) => page.url), content: combinedContent.slice(0, 48000) }, partialErrors.length ? partialErrors.join(' ').slice(0, 500) : null);
  } catch (error) { return sourceFailed(error); }
}

async function collectCompany(domain: string, linkedinUrl: string | null | undefined, locationCode: number | null, languageCode: string, keywordLimit: number): Promise<CompanyResearch> {
  const normalizedDomain = normalizeDomain(domain);
  const [seo, linkedin, website] = await Promise.all([
    collectSeo(normalizedDomain, locationCode, languageCode, keywordLimit),
    collectLinkedin(linkedinUrl),
    collectWebsite(normalizedDomain),
  ]);
  return { domain: normalizedDomain, seo, linkedin, website };
}

export async function collectProviderResearch(input: {
  domain: string;
  linkedinCompanyUrl?: string | null;
  selectedCompetitors?: Array<{ domain: string; linkedinCompanyUrl?: string | null }>;
  locationCode?: number | null;
  languageCode: string;
  keywordLimit: number;
  competitorLimit?: number;
}): Promise<ProviderResearch> {
  const targetDomain = normalizeDomain(input.domain);
  const seen = new Set([targetDomain]);
  const suppliedCompetitors = (input.selectedCompetitors ?? []).filter((company) => {
    const domain = normalizeDomain(company.domain);
    if (seen.has(domain)) return false;
    seen.add(domain);
    return true;
  });
  const [target, competitorDiscovery] = await Promise.all([
    collectCompany(input.domain, input.linkedinCompanyUrl, input.locationCode ?? null, input.languageCode, input.keywordLimit),
    suppliedCompetitors.length ? Promise.resolve(undefined) : discoverCompetitors(targetDomain, input.locationCode ?? null, input.languageCode, Math.max(1, Math.min(30, input.competitorLimit ?? 5))),
  ]);
  const discoveredCompetitors = competitorDiscovery?.status === 'AVAILABLE'
    ? ((competitorDiscovery.data?.candidates as Array<{ domain: string; companyName: string }> | undefined) ?? []).slice(0, Math.max(1, Math.min(30, input.competitorLimit ?? 5)))
    : [];
  const uniqueCompetitors = suppliedCompetitors.length
    ? suppliedCompetitors
    : discoveredCompetitors.map((company) => ({ domain: company.domain, linkedinCompanyUrl: null }));
  for (const company of uniqueCompetitors) seen.add(normalizeDomain(company.domain));
  const competitors = new Array<CompanyResearch>(uniqueCompetitors.length);
  let nextIndex = 0;
  const workerCount = Math.min(4, uniqueCompetitors.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIndex < uniqueCompetitors.length) {
      const index = nextIndex++;
      const company = uniqueCompetitors[index];
      competitors[index] = await collectCompany(company.domain, company.linkedinCompanyUrl, input.locationCode ?? null, input.languageCode, input.keywordLimit);
    }
  }));
  return { target, competitors, ...(competitorDiscovery ? { competitorDiscovery } : {}), ...(discoveredCompetitors.length ? { discoveredCompetitors } : {}) };
}
