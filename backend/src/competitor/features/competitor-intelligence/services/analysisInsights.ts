import type { AnalysisChartSeries, AnalysisCompanyScores, AnalysisResults } from '../models/Analysis';
import type { CompanyResearch, ProviderResearch } from '../integrations/providerResearchService';

const score = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const asRecord = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const asStrings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : [];

function keywords(company: CompanyResearch): Array<Record<string, unknown>> {
  const value = asRecord(company.seo.data).keywords;
  return Array.isArray(value) ? value.map(asRecord).filter((item) => typeof item.keyword === 'string' && item.keyword.trim()) : [];
}

function linkedinData(company: CompanyResearch): Record<string, unknown> {
  return asRecord(asRecord(company.linkedin.data).company);
}

function websiteData(company: CompanyResearch): Record<string, unknown> {
  return asRecord(company.website.data);
}

function dimension(key: string, label: string, scoreValue: number | null, evidence: string) {
  return { key, label, score: scoreValue, evidence };
}

/** Scores are comparative evidence summaries, never provider metrics. Missing sources remain unavailable. */
export function buildAnalysisInsights(research: ProviderResearch, report: AnalysisResults): Pick<AnalysisResults, 'competitiveScores' | 'chartData'> {
  const companies = [research.target, ...research.competitors];
  const names = new Map<string, string | null>();
  names.set(research.target.domain, report.companyComparison?.find((c) => c.domain === research.target.domain)?.companyName ?? research.target.domain);
  for (const company of research.competitors) names.set(company.domain, report.companyComparison?.find((c) => c.domain === company.domain)?.companyName ?? company.domain);

  const keywordSets = companies.map((company) => keywords(company));
  const maximumKeywordCount = Math.max(0, ...keywordSets.map((set) => set.length));
  const allTerms = new Set(keywordSets.flatMap((set) => set.map((entry) => String(entry.keyword).toLowerCase())));
  const targetTerms = new Set(keywordSets[0].map((entry) => String(entry.keyword).toLowerCase()));
  const absentTerms = [...allTerms].filter((term) => !targetTerms.has(term));
  const gapCount = Math.max(asStrings(report.contentGaps?.map((item) => item.topic)).length, absentTerms.length);
  const opportunityScore = gapCount ? score(Math.min(100, gapCount * 10)) : null;

  const companyScores: AnalysisCompanyScores[] = companies.map((company, index) => {
    const terms = keywordSets[index];
    const ranked = terms.map((item) => item.rankPosition).filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);
    const seoScore = company.seo.status === 'AVAILABLE' && terms.length > 0
      ? score((maximumKeywordCount ? terms.length / maximumKeywordCount : 0) * 65 + (ranked.length ? ranked.filter((position) => position <= 10).length / ranked.length * 35 : 0))
      : null;
    const keywordCoverage = company.seo.status === 'AVAILABLE' && terms.length > 0 && allTerms.size > 0
      ? score(new Set(terms.map((item) => String(item.keyword).toLowerCase())).size / allTerms.size * 100)
      : null;
    const website = websiteData(company);
    const headings = asStrings(website.headings);
    const websiteSignals = [
      typeof website.title === 'string' && Boolean(website.title.trim()),
      typeof website.metaDescription === 'string' && Boolean(website.metaDescription.trim()),
      headings.length > 0,
      typeof website.wordCount === 'number' && website.wordCount > 0,
    ];
    const websiteScore = company.website.status === 'AVAILABLE' && websiteSignals.some(Boolean)
      ? score(websiteSignals.reduce((sum, present) => sum + (present ? 25 : 0), 0))
      : null;
    const linkedIn = linkedinData(company);
    const linkedinSignals = [
      typeof linkedIn.name === 'string' && Boolean(linkedIn.name.trim()),
      typeof linkedIn.description === 'string' && Boolean(linkedIn.description.trim()),
      typeof linkedIn.industry === 'string' && Boolean(linkedIn.industry.trim()),
      typeof linkedIn.followers === 'number' && Number.isFinite(linkedIn.followers),
    ];
    const digitalScore = company.linkedin.status === 'AVAILABLE' && linkedinSignals.some(Boolean)
      ? score(linkedinSignals.reduce((sum, present) => sum + (present ? 25 : 0), 0))
      : null;
    const dimensions = [
      dimension('seoVisibility', 'SEO visibility', seoScore, terms.length ? `${terms.length} ranked keyword records; ${ranked.filter((position) => position <= 10).length} supplied rankings in top 10.` : `SEO source status: ${company.seo.status}.`),
      dimension('keywordCoverage', 'Keyword coverage', keywordCoverage, terms.length ? `${terms.length} unique ranked keyword records out of ${allTerms.size} observed across the compared companies.` : `SEO source status: ${company.seo.status}.`),
      dimension('websiteCompleteness', 'Website content completeness', websiteScore, websiteSignals.filter(Boolean).length ? `${websiteSignals.filter(Boolean).length} of 4 supplied website signals present: title, meta description, headings, word count.` : `Website source status: ${company.website.status}.`),
      dimension('digitalPresence', 'LinkedIn profile completeness', digitalScore, linkedinSignals.filter(Boolean).length ? `${linkedinSignals.filter(Boolean).length} of 4 supplied LinkedIn signals present: company name, description, industry, followers.` : `LinkedIn source status: ${company.linkedin.status}.`),
      dimension('contentOpportunity', 'Content opportunity evidence', index === 0 ? opportunityScore : null, index === 0 ? `${gapCount} distinct competitor keyword or report gap topics observed; this measures opportunity volume, not performance.` : 'Content gap opportunities are target-relative and are not scored for competitors.'),
    ];
    const performance = [seoScore, keywordCoverage, websiteScore, digitalScore].filter((value): value is number => value !== null);
    const overallScore = performance.length >= 2 ? score(performance.reduce((sum, value) => sum + value, 0) / performance.length) : null;
    const availableDimensions = dimensions.filter((item) => item.score !== null).length;
    const confidence: AnalysisCompanyScores['confidence'] = performance.length >= 4 ? 'high' : performance.length >= 3 ? 'medium' : performance.length >= 2 ? 'low' : 'insufficient';
    return { domain: company.domain, companyName: names.get(company.domain) ?? null, overallScore, confidence, availableDimensions, dimensions };
  });

  const series: AnalysisChartSeries[] = [
    {
      key: 'overallScore', title: 'Evidence-based competitive score', explanation: 'Average of available SEO visibility, keyword coverage, website completeness, and LinkedIn profile completeness scores. Unavailable sources are excluded.', unit: 'score / 100',
      items: companyScores.map((company) => ({ domain: company.domain, companyName: company.companyName, value: company.overallScore })),
    },
    {
      key: 'rankedKeywordRecords', title: 'Observed ranked keyword records', explanation: 'Count of keyword records returned by DataForSEO for each company. This is limited by the configured collection limit and is not total market coverage.', unit: 'records',
      items: companies.map((company, index) => ({ domain: company.domain, companyName: names.get(company.domain) ?? null, value: company.seo.status === 'AVAILABLE' ? keywordSets[index].length : null })),
    },
    {
      key: 'topTenRankings', title: 'Observed top 10 rankings', explanation: 'Count of collected keyword records with a supplied ranking position from 1 to 10.', unit: 'ranked keywords',
      items: companies.map((company, index) => ({ domain: company.domain, companyName: names.get(company.domain) ?? null, value: company.seo.status === 'AVAILABLE' ? keywordSets[index].filter((item) => typeof item.rankPosition === 'number' && item.rankPosition <= 10).length : null })),
    },
  ];
  return {
    competitiveScores: {
      methodologyVersion: 'sci-evidence-score-v1',
      formula: 'Performance score is the mean of available SEO visibility, keyword coverage, website content completeness, and LinkedIn profile completeness dimensions. SEO visibility weights relative collected keyword count 65% and supplied top-10 ranking share 35%; keyword coverage is unique collected terms divided by the compared set; website and LinkedIn completeness award 25 points per observed documented field. Content opportunity is reported separately and excluded from performance scores. Overall score is withheld when fewer than two performance dimensions are available.',
      companies: companyScores,
    },
    chartData: series,
  };
}

