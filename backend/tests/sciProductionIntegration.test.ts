import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { deflateRawSync } from 'node:zlib';
import { compressResearchPayloadForWorkbench, estimateAnalysisInputTokens } from '../src/competitor/features/competitor-intelligence/integrations/researchPayloadCompression';
import { normalizeWorkbenchPayload, retryDelayFromHeaders, snsWorkbenchService, WorkbenchRequestError, workbenchCallbackSchema, type WorkbenchRequestPayload } from '../src/competitor/features/competitor-intelligence/integrations/snsWorkbenchService';
import type { ResearchPayload } from '../src/competitor/features/competitor-intelligence/integrations/researchPayloadTypes';
import { env } from '../src/competitor/shared/config/env';
import { app } from '../src/index';
import { isDuplicateWorkbenchCallback } from '../src/competitor/features/competitor-intelligence/services/analysisService';
import type { ProviderResearch } from '../src/competitor/features/competitor-intelligence/integrations/providerResearchService';
import { extractWorkbenchCallbackAnalysisId } from '../src/competitor/features/competitor-intelligence/controllers/analysisController';

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeXlsx(): Buffer {
  const files = [
    ['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'],
    ['xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"></workbook>'],
  ].map(([name, source]) => ({ name: Buffer.from(name), raw: Buffer.from(source), compressed: deflateRawSync(Buffer.from(source)) }));
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const crc = crc32(file.raw);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); localHeader.writeUInt16LE(20, 4); localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(crc, 14); localHeader.writeUInt32LE(file.compressed.length, 18); localHeader.writeUInt32LE(file.raw.length, 22);
    localHeader.writeUInt16LE(file.name.length, 26);
    local.push(localHeader, file.name, file.compressed);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); centralHeader.writeUInt16LE(20, 4); centralHeader.writeUInt16LE(20, 6); centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(crc, 16); centralHeader.writeUInt32LE(file.compressed.length, 20); centralHeader.writeUInt32LE(file.raw.length, 24);
    centralHeader.writeUInt16LE(file.name.length, 28); centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, file.name);
    offset += localHeader.length + file.name.length + file.compressed.length;
  }
  const centralBytes = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBytes.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBytes, eocd]);
}

function makePdf(): Buffer {
  const stream = 'BT /F1 12 Tf 72 720 Td (SNS SCI report) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let source = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(source, 'latin1'));
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(source, 'latin1');
  source += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(source, 'latin1');
}

function research(): ProviderResearch {
  const result = (status: ProviderResearch['target']['seo']['status'], data: Record<string, unknown> | null, error: string | null = null) => ({ status, data, error });
  return {
    target: { domain: 'sns-square.example', seo: result('AVAILABLE', { organicTraffic: 902, keywords: [{ keyword: 'data strategy', searchVolume: 1500, cpc: 2.1, difficulty: 44, intent: 'commercial', rankPosition: 3 }] }), linkedin: result('SOURCE_FAILED', null, 'Harvest HTTP 503'), website: result('AVAILABLE', { title: 'SNS Square', headings: ['Services'], content: 'Enterprise data and digital strategy services. '.repeat(2000) }) },
    competitors: [
      { domain: 'competitor-a.example', seo: result('NO_RESULTS', { keywords: [], totalCount: 0 }), linkedin: result('AVAILABLE', { company: { followers: 1200 } }), website: result('SOURCE_MISSING', null, 'Jina not run') },
      { domain: 'competitor-b.example', seo: result('SOURCE_FAILED', null, 'DataForSEO timeout'), linkedin: result('NO_RESULTS', { company: null }), website: result('AVAILABLE', { title: 'Peer', headings: ['Products'], content: 'Products for analytics.' }) },
    ],
  };
}

function payload(): ResearchPayload {
  return { analysis_id: 'sci-production-fixture', callback: { analysis_id: 'sci-production-fixture', url: 'https://backend.example/api/v1/analyses/sci-production-fixture/webhook' }, target_domain: 'sns-square.example', company_context: { company_name: 'SNS Square', industry: 'Technology' }, language_code: 'en', keyword_limit: 50, competitors: [{ domain: 'competitor-a.example' }, { domain: 'competitor-b.example' }], source_research: research() };
}

function reportPayload(): WorkbenchRequestPayload {
  return { ...payload(), idempotency_key: 'sci-fixture-idempotency', source_research: research() };
}

test('SCI integration estimates prompt and compressed research together and preserves complete research separately', () => {
  const fullPrompt = 'SCI INTEGRITY RULES '.repeat(400) + 'REPORT SECTIONS '.repeat(400);
  const source = payload();
  const originalResearchJson = JSON.stringify(source.source_research);
  const compact = compressResearchPayloadForWorkbench(source, fullPrompt, 7_000);
  assert.equal(compact.estimatedTokens, estimateAnalysisInputTokens(compact.payload, fullPrompt));
  assert.ok(compact.estimatedTokens <= 7_000);
  assert.equal(JSON.stringify(source.source_research), originalResearchJson);
  assert.equal(compact.payload.callback?.url, source.callback?.url);
  assert.equal(compact.payload.source_research?.competitors.length, 2);
  assert.equal(compact.payload.source_research?.competitors[0].seo.status, 'NO_RESULTS');
  assert.equal(compact.payload.source_research?.competitors[1].seo.error, 'DataForSEO timeout');
  assert.equal(compact.payload.source_research?.target.linkedin.error, 'Harvest HTTP 503');
});

test('SCI oversized keyword evidence is sampled for Workbench while preserving metrics, statuses, and errors', () => {
  const source = payload();
  source.source_research!.target.seo.data!.keywords = Array.from({ length: 8000 }, (_, i) => ({ keyword: `ranked term ${i}`, rankPosition: i + 1, searchVolume: 100 + i }));
  const compressed = compressResearchPayloadForWorkbench(source, 'short complete prompt');
  assert.ok(compressed.estimatedTokens <= 6000);
  assert.equal(compressed.payload.source_research?.target.seo.status, 'AVAILABLE');
  assert.equal(compressed.payload.source_research?.target.linkedin.error, 'Harvest HTTP 503');
  assert.equal(compressed.payload.source_research?.competitors[1].seo.error, 'DataForSEO timeout');
  const seo = compressed.payload.source_research!.target.seo.data!;
  assert.ok((seo.keywords as unknown[]).length <= 50);
  assert.equal((seo.keywordEvidence as Record<string, unknown>).availableUniqueKeywords, 8000);
  assert.equal((source.source_research!.target.seo.data!.keywords as unknown[]).length, 8000);
});

test('SCI Workbench dispatch sends validated compressed research, callback routing, domains, and idempotency key', async () => {
  const originalUrl = env.snsWorkbench.webhookUrl;
  const originalCallbackSecret = env.snsWorkbench.callbackSecret;
  const originalPublicUrl = env.publicBackendUrl;
  const originalFetch = globalThis.fetch;
  let outbound: WorkbenchRequestPayload | undefined;
  env.snsWorkbench.webhookUrl = 'https://workbench.example/webhook';
  env.snsWorkbench.callbackSecret = 'integration-test-secret';
  env.publicBackendUrl = 'https://backend.example';
  globalThis.fetch = async (_input, init) => {
    outbound = JSON.parse(String(init?.body)) as WorkbenchRequestPayload;
    return new Response(JSON.stringify({ status: 'running' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const compacted = compressResearchPayloadForWorkbench(reportPayload()).payload as WorkbenchRequestPayload;
    const result = await snsWorkbenchService.executeWorkflow(compacted);
    assert.equal(result.status, 'running');
    assert.ok(outbound);
    assert.equal(outbound.callback?.url, 'https://backend.example/api/v1/analyses/sci-production-fixture/webhook');
    assert.equal(outbound.idempotency_key, 'sci-fixture-idempotency');
    assert.equal(outbound.source_research?.competitors[0].domain, 'competitor-a.example');
    assert.equal(outbound.source_research?.competitors[1].domain, 'competitor-b.example');
    assert.equal(outbound.source_research?.target.seo.status, 'AVAILABLE');
    assert.equal(outbound.source_research?.competitors[0].seo.status, 'NO_RESULTS');
    assert.equal(outbound.source_research?.competitors[1].seo.error, 'DataForSEO timeout');
    assert.equal('report_content' in outbound, false);
    assert.equal(outbound.analysis_id, reportPayload().analysis_id);
  } finally {
    globalThis.fetch = originalFetch;
    env.snsWorkbench.webhookUrl = originalUrl;
    env.snsWorkbench.callbackSecret = originalCallbackSecret;
    env.publicBackendUrl = originalPublicUrl;
  }
});

test('SCI report normalization validates result fields and verified PDF/XLSX artifacts before completion', async () => {
  const pdf = makePdf();
  const xlsx = makeXlsx();
  const normalized = normalizeWorkbenchPayload({ status: 'completed', result: {
    results: { targetSummary: { title: 'SNS Square' }, seoComparison: [{ label: 'Organic keywords', targetValue: 10, competitorAverage: 8 }], keywordInsights: [{ keyword: 'data strategy', searchVolume: 1500, targetRank: 3 }], recommendations: [{ title: 'Improve content', priority: 'High', category: 'Content', description: 'Publish a useful service guide.' }] },
    pdfData: pdf.toString('base64'), xlsxData: xlsx.toString('base64'),
  } });
  const verified = await snsWorkbenchService.verifyReportArtifacts(normalized);
  assert.equal(verified.status, 'completed');
  assert.equal(snsWorkbenchService.hasRequiredReports(verified), true);
  assert.equal(verified.results?.keywordInsights?.[0].targetRank, 3);
  assert.throws(() => normalizeWorkbenchPayload({ status: 'completed', result: { results: { recommendations: [{ title: 'Bad', priority: 'Urgent', category: 'SEO', description: 'Invalid priority.' }] } } }), /does not match the SCI results schema/);
  const malformedPdf = normalizeWorkbenchPayload({ status: 'completed', result: { pdfData: Buffer.from('%PDF-1.4 but truncated').toString('base64'), xlsxData: xlsx.toString('base64') } });
  await assert.rejects(snsWorkbenchService.verifyReportArtifacts(malformedPdf), /invalid PDF artifact/i);
  const broken = normalizeWorkbenchPayload({ status: 'completed', result: { pdfData: pdf.toString('base64'), xlsxData: Buffer.from('PK\x03\x04fake [Content_Types].xml xl/workbook.xml PK\x05\x06').toString('base64') } });
  await assert.rejects(snsWorkbenchService.verifyReportArtifacts(broken), /invalid XLSX artifact/i);
});

test('Workbench callback contract and duplicate recognition are stable across callback retries', () => {
  const body = { status: 'completed', execution_id: 'run-1' };
  assert.equal(workbenchCallbackSchema.safeParse(body).success, true);
  assert.equal(workbenchCallbackSchema.safeParse({ status: 'done' }).success, false);
  assert.equal(isDuplicateWorkbenchCallback('running', ['digest-1'], 'digest-1'), true);
  assert.equal(isDuplicateWorkbenchCallback('completed', [], 'digest-2'), true);
  assert.equal(isDuplicateWorkbenchCallback('running', ['digest-1'], 'digest-2'), false);
});

test('SCI callback integration fails closed when callback authentication is missing or invalid', async () => {
  const oldSecret = env.snsWorkbench.callbackSecret;
  try {
    env.snsWorkbench.callbackSecret = '';
    const disabled = await request(app).post('/api/v1/analyses/sci-callback-fixture/webhook').send({ status: 'completed' });
    assert.equal(disabled.status, 503);
    env.snsWorkbench.callbackSecret = 'integration-test-secret';
    const invalid = await request(app).post('/api/v1/analyses/sci-callback-fixture/webhook').set('x-webhook-secret', 'wrong').send({ status: 'completed' });
    assert.equal(invalid.status, 401);
  } finally {
    env.snsWorkbench.callbackSecret = oldSecret;
  }
});

test('SCI callback analysis ID extraction supports Workbench envelopes and exact correlation', () => {
  assert.equal(extractWorkbenchCallbackAnalysisId({ analysis_id: 'expected' }), 'expected');
  assert.equal(extractWorkbenchCallbackAnalysisId({ data: { analysisId: 'expected' } }), 'expected');
  assert.equal(extractWorkbenchCallbackAnalysisId({ items: [{ json: { _responseData: { analysis_id: 'expected' } } }] }), 'expected');
  assert.equal(extractWorkbenchCallbackAnalysisId({ status: 'completed' }), null);
  assert.notEqual(extractWorkbenchCallbackAnalysisId({ analysis_id: 'other' }), 'expected');
});

test('Workbench rate-limit headers determine bounded retry delay', () => {
  assert.equal(retryDelayFromHeaders(new Headers({ 'retry-after': '12', 'x-ratelimit-reset-tokens': '7.5s' })), 12_000);
  assert.equal(retryDelayFromHeaders(new Headers({ 'x-ratelimit-reset-tokens': '2m' })), 120_000);
  assert.equal(retryDelayFromHeaders(new Headers({ 'retry-after': 'invalid' })), undefined);
});

test('SCI dispatch surfaces forwarded 429 retry headers to the queued retry policy', async () => {
  const oldUrl = env.snsWorkbench.webhookUrl;
  const oldFetch = globalThis.fetch;
  env.snsWorkbench.webhookUrl = 'https://workbench.example/webhook';
  globalThis.fetch = async () => new Response('rate limited', { status: 429, headers: { 'retry-after': '9', 'x-ratelimit-reset-tokens': '8s' } });
  try {
    await assert.rejects(snsWorkbenchService.executeWorkflow(reportPayload()), (error: unknown) => {
      assert.ok(error instanceof WorkbenchRequestError);
      assert.equal(error.statusCode, 429);
      assert.equal(error.retryable, true);
      assert.equal(error.retryAfterMs, 9_000);
      return true;
    });
  } finally {
    globalThis.fetch = oldFetch;
    env.snsWorkbench.webhookUrl = oldUrl;
  }
});
