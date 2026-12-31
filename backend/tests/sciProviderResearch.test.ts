import assert from 'node:assert/strict';
import test from 'node:test';
import { env, parsePublicBackendUrl } from '../src/competitor/shared/config/env';
import { collectProviderResearch, resolveCompanyDomain } from '../src/competitor/features/competitor-intelligence/integrations/providerResearchService';
import { workbenchDispatchDisposition } from '../src/competitor/features/competitor-intelligence/services/analysisWorker';

test('SCI provider results stay associated with normalized target and competitor domains', async () => {
  const originalFetch = globalThis.fetch;
  const originalProviders = { ...env.researchProviders };
  env.researchProviders.dataForSeoLogin = 'test-login';
  env.researchProviders.dataForSeoPassword = 'test-password';
  env.researchProviders.harvestApiKey = 'test-harvest-key';
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('dataforseo_labs')) {
      const task = JSON.parse(String(init?.body))[0] as { target: string };
      if (task.target === 'beta.example') return new Response(JSON.stringify({ message: 'temporary provider error' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify({ tasks: [{ status_code: 20000, result: [{ total_count: 0, items: [] }] }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.includes('harvestapi.io')) {
      return new Response(JSON.stringify({ status: 200, element: null, error: 'No company matched' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('Title: Example company\n# Company overview\nPublic website text.', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  };

  try {
    const research = await collectProviderResearch({
      domain: 'https://www.alpha.example/path',
      linkedinCompanyUrl: 'https://www.linkedin.com/company/alpha',
      selectedCompetitors: [{ domain: 'www.beta.example', linkedinCompanyUrl: null }],
      languageCode: 'en',
      keywordLimit: 20,
    });
    assert.equal(research.target.domain, 'alpha.example');
    assert.equal(research.target.seo.status, 'NO_RESULTS');
    assert.equal(research.target.linkedin.status, 'NO_RESULTS');
    assert.equal(research.target.website.status, 'AVAILABLE');
    assert.equal(research.competitors[0].domain, 'beta.example');
    assert.equal(research.competitors[0].seo.status, 'SOURCE_FAILED');
    assert.equal(research.competitors[0].linkedin.status, 'SOURCE_MISSING');
    assert.equal(research.competitors[0].website.status, 'AVAILABLE');
    assert.deepEqual(research.competitors.map((company) => company.domain), ['beta.example']);
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(env.researchProviders, originalProviders);
  }
});

test('SCI discovers competitors only when none are supplied and separates no-results from failures', async () => {
  const originalFetch = globalThis.fetch;
  const originalProviders = { ...env.researchProviders };
  env.researchProviders.dataForSeoLogin = 'test-login';
  env.researchProviders.dataForSeoPassword = 'test-password';
  env.researchProviders.harvestApiKey = '';
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('competitors_domain')) {
      return new Response(JSON.stringify({ tasks: [{ status_code: 20000, result: [{ items: [
        { domain: 'peer.example', intersection: 18 }, { domain: 'target.example', intersection: 99 }, { domain: 'second.example', intersection: 7 },
      ] }] }] }), { status: 200 });
    }
    if (url.includes('ranked_keywords')) {
      const request = JSON.parse(String(init?.body))[0] as { target: string };
      if (request.target === 'peer.example') return new Response(JSON.stringify({ tasks: [{ status_code: 20000, result: [{ total_count: 0, items: [] }] }] }), { status: 200 });
      if (request.target === 'second.example') return new Response('provider unavailable', { status: 503 });
      return new Response(JSON.stringify({ tasks: [{ status_code: 20000, result: [{ total_count: 1, items: [{ keyword_data: { keyword: 'target query', keyword_info: { search_volume: 20 } }, ranked_serp_element: { serp_item: { rank_group: 5 } } }] }] }] }), { status: 200 });
    }
    return new Response('Title: Company\n# Services\nCompany services evidence.', { status: 200 });
  };
  try {
    const research = await collectProviderResearch({ domain: 'target.example', languageCode: 'en', keywordLimit: 20, competitorLimit: 2 });
    assert.equal(research.competitorDiscovery?.status, 'AVAILABLE');
    assert.deepEqual(research.discoveredCompetitors?.map((company) => company.domain), ['peer.example', 'second.example']);
    assert.deepEqual(research.competitors.map((company) => company.domain), ['peer.example', 'second.example']);
    assert.equal(research.competitors[0].seo.status, 'NO_RESULTS');
    assert.equal(research.competitors[1].seo.status, 'SOURCE_FAILED');
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(env.researchProviders, originalProviders);
  }
});

test('SCI resolves a company name to a validated organic-result domain and preserves discovery evidence', async () => {
  const originalFetch = globalThis.fetch;
  const originalProviders = { ...env.researchProviders };
  env.researchProviders.dataForSeoLogin = 'test-login';
  env.researchProviders.dataForSeoPassword = 'test-password';
  globalThis.fetch = async (_input, init) => {
    const requestBody = JSON.parse(String(init?.body)) as Array<{ keyword: string }>;
    assert.equal(requestBody[0]?.keyword, 'SNS Square software');
    return new Response(JSON.stringify({ tasks: [{ status_code: 20000, result: [{ items: [
      { type: 'organic', domain: 'linkedin.com', title: 'SNS Square LinkedIn' },
      { type: 'organic', url: 'https://www.snssquare.com/about', title: 'SNS Square' },
    ] }] }] }), { status: 200 });
  };
  try {
    const resolved = await resolveCompanyDomain({ companyName: 'SNS Square', industry: 'software', languageCode: 'en' });
    assert.equal(resolved.domain, 'snssquare.com');
    assert.equal(resolved.result.status, 'AVAILABLE');
    assert.equal((resolved.result.data?.candidates as Array<{ domain: string }>)[0]?.domain, 'snssquare.com');
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(env.researchProviders, originalProviders);
  }
});

test('SCI Workbench acknowledgement waits for callback unless reports are verified', () => {
  assert.equal(workbenchDispatchDisposition('running', false), 'awaiting_callback');
  assert.equal(workbenchDispatchDisposition('completed', false), 'awaiting_callback');
  assert.equal(workbenchDispatchDisposition('completed', true), 'completed');
  assert.equal(workbenchDispatchDisposition('failed', false), 'failed');
});

test('SCI callback URL rejects examples and local-only backend addresses', () => {
  assert.equal(parsePublicBackendUrl('https://your-public-backend-domain.com'), '');
  assert.equal(parsePublicBackendUrl('https://api.example.com'), '');
  assert.equal(parsePublicBackendUrl('http://localhost:4002'), '');
  assert.equal(parsePublicBackendUrl('https://api.real-company.com'), 'https://api.real-company.com');
});
