import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProviderResearch } from '../src/competitor/features/competitor-intelligence/integrations/providerResearchService';
import { compressResearchPayloadForWorkbench, estimateAnalysisInputTokens } from '../src/competitor/features/competitor-intelligence/integrations/researchPayloadCompression';
import type { ResearchPayload } from '../src/competitor/features/competitor-intelligence/integrations/researchPayloadTypes';

function provider(status: ProviderResearch['target']['seo']['status'], data: Record<string, unknown> | null, error: string | null = null) {
  return { status, data, error, collectedAt: '2026-12-14T00:00:00.000Z' };
}

function samplePayload(): ResearchPayload {
  const target = {
    domain: 'target.example.com',
    seo: provider('AVAILABLE', { domain: 'target.example.com', organicTraffic: 1234, keywords: [{ keyword: 'cloud strategy', searchVolume: 880, cpc: 3.4, difficulty: 45, intent: 'commercial', rankPosition: 4 }] }),
    linkedin: provider('SOURCE_FAILED', null, 'Harvest request failed (HTTP 401).'),
    website: provider('AVAILABLE', { domain: 'target.example.com', title: 'Target Title', metaDescription: 'Company description', headings: ['Services', 'Cloud strategy'], wordCount: 1800, content: Array(100).fill('We provide cloud strategy services for enterprise companies.').join(' ') }),
  };
  const competitor = {
    domain: 'peer.example.com',
    seo: provider('NO_RESULTS', { domain: 'peer.example.com', keywords: [], totalCount: 0 }),
    linkedin: provider('SOURCE_MISSING', null, 'No LinkedIn URL was supplied.'),
    website: provider('SOURCE_FAILED', null, 'Jina Reader timed out.'),
  };
  return {
    analysis_id: 'analysis-1', callback: { analysis_id: 'analysis-1', url: 'https://backend.example/api/v1/analyses/analysis-1/webhook' },
    target_domain: target.domain, company_context: { company_name: 'Target', industry: 'Technology', description: null },
    language_code: 'en', keyword_limit: 50,
    competitors: [{ domain: competitor.domain, company_name: 'Peer' }],
    source_research: { target, competitors: [competitor] },
  };
}

test('SCI payload compression removes transport metadata and long raw website copy while keeping callback separate', () => {
  const payload = samplePayload();
  payload.source_research!.target.website.data!.headers = { 'x-provider': 'internal' };
  payload.source_research!.competitorDiscovery = { status: 'SOURCE_FAILED', data: null, error: 'Competitor lookup failed.' };
  payload.source_research!.discoveredCompetitors = [{ companyName: 'Peer', domain: 'peer.example.com' }];
  const compressed = compressResearchPayloadForWorkbench(payload);
  assert.ok(compressed.estimatedTokens <= 6_000);
  assert.equal(compressed.payload.callback?.url, payload.callback?.url);
  const serialized = JSON.stringify(compressed.payload);
  assert.equal(serialized.includes('headers'), false);
  assert.equal(serialized.includes('collectedAt'), false);
  assert.equal(serialized.includes('We provide cloud strategy services for enterprise companies.'.repeat(10)), false);
  assert.equal(compressed.payload.source_research?.target.website.data?.title, 'Target Title');
  assert.deepEqual(compressed.payload.source_research?.target.website.data?.headings, ['Services', 'Cloud strategy']);
  assert.equal(compressed.payload.source_research?.competitorDiscovery?.status, 'SOURCE_FAILED');
  assert.equal(compressed.payload.source_research?.competitorDiscovery?.error, 'Competitor lookup failed.');
  assert.equal(compressed.payload.source_research?.discoveredCompetitors?.[0].domain, 'peer.example.com');
});

test('SCI compression preserves each provider status, errors, SEO metrics, rankings and company domains', () => {
  const result = compressResearchPayloadForWorkbench(samplePayload()).payload;
  const research = result.source_research!;
  assert.equal(research.target.domain, 'target.example.com');
  assert.equal(research.competitors[0].domain, 'peer.example.com');
  assert.equal(research.target.seo.status, 'AVAILABLE');
  assert.deepEqual(research.target.seo.data?.keywords, [{ keyword: 'cloud strategy', searchVolume: 880, cpc: 3.4, difficulty: 45, intent: 'commercial', rankPosition: 4 }]);
  assert.equal(research.target.linkedin.status, 'SOURCE_FAILED');
  assert.equal(research.target.linkedin.error, 'Harvest request failed (HTTP 401).');
  assert.equal(research.competitors[0].seo.status, 'NO_RESULTS');
  assert.equal(research.competitors[0].linkedin.status, 'SOURCE_MISSING');
  assert.equal(research.competitors[0].website.status, 'SOURCE_FAILED');
  assert.equal(result.target_domain, 'target.example.com');
  assert.equal(result.competitors[0].domain, 'peer.example.com');
});

test('SCI size validation trims website excerpts, then samples ranked and high-volume keyword evidence transparently', () => {
  const payload = samplePayload();
  payload.source_research!.target.website.data!.content = 'Relevant services paragraph. '.repeat(20_000);
  const compressed = compressResearchPayloadForWorkbench(payload);
  assert.ok(compressed.estimatedTokens <= 6_000);
  assert.equal(compressed.payload.source_research?.target.seo.status, 'AVAILABLE');

  const keywordHeavy = samplePayload();
  keywordHeavy.source_research!.target.seo.data!.keywords = Array.from({ length: 7_000 }, (_, index) => ({
    keyword: `important keyword ${index}`, searchVolume: index + 1, cpc: 1.2, difficulty: 30, intent: 'commercial', rankPosition: index + 1,
  }));
  const compressedKeywords = compressResearchPayloadForWorkbench(keywordHeavy);
  const seo = compressedKeywords.payload.source_research!.target.seo.data!;
  assert.ok(compressedKeywords.estimatedTokens <= 6_000);
  assert.equal((seo.keywords as unknown[]).length, 50);
  assert.equal((seo.keywordEvidence as Record<string, unknown>).availableUniqueKeywords, 7_000);
  assert.equal((seo.keywordEvidence as Record<string, unknown>).omittedKeywords, 6_950);
  assert.equal((keywordHeavy.source_research!.target.seo.data!.keywords as unknown[]).length, 7_000, 'original evidence stays intact');
  assert.ok((seo.keywords as Array<Record<string, unknown>>).some((item) => item.keyword === 'important keyword 6999'), 'highest-volume evidence is retained');
  assert.equal(seo.organicTraffic, 1234, 'aggregate SEO metrics are not removed');

  const tooLarge = samplePayload();
  tooLarge.company_context!.description = 'Oversized company context '.repeat(8_000);
  assert.throws(() => compressResearchPayloadForWorkbench(tooLarge), /after trimming website excerpts and retaining up to 5 representative ranked keywords/);
});

test('SCI token estimator counts serialized JSON once', () => {
  const evidence = { target_domain: 'target.example', source_research: { target: { seo: { status: 'AVAILABLE' } } } };
  const json = JSON.stringify(evidence);
  assert.equal(estimateAnalysisInputTokens(json), estimateAnalysisInputTokens(evidence));
});
