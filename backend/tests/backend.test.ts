import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import { app } from '../src/index';
import { env } from '../src/competitor/shared/config/env';
import { nextFailedLoginState, verifyToken } from '../src/competitor/features/authentication/services/authService';
import { allowRoles } from '../src/competitor/shared/middleware/authentication';
import { HttpError } from '../src/competitor/shared/middleware/errorHandler';
import { normalizeWorkbenchPayload, workbenchCallbackSchema, workbenchRequestSchema, workbenchResponseSchema } from '../src/competitor/features/competitor-intelligence/integrations/snsWorkbenchService';
import { retryDelayForAttempt } from '../src/competitor/features/competitor-intelligence/services/analysisWorker';
import { normalizeAndValidateDomain } from '../src/competitor/shared/utils/domainValidator';
import { validateCreateAnalysis } from '../src/competitor/shared/middleware/validateRequest';
import { analysisInputSchema } from '../src/competitor/features/competitor-intelligence/schemas/analysisSchemas';
import { AnalysisModel } from '../src/competitor/features/competitor-intelligence/models/Analysis';
import { toWorkbenchRequestPayload } from '../src/competitor/features/competitor-intelligence/services/analysisService';
import { analysisDataScope, canCreateAccount, canCreateAnalysis, isPlatformAdministrator, migrateLegacyRole } from '../src/competitor/features/authentication/services/permissionService';
import { createUserSchema } from '../src/competitor/features/authentication/schemas/authSchemas';
import { analysisListQuerySchema } from '../src/competitor/features/competitor-intelligence/schemas/analysisSchemas';
import { hasPermission } from '../src/competitor/features/authentication/services/permissionService';
import { signAuthToken } from '../src/layers/security/rbac';
import { getSupportedFestivalCountries } from '../src/services/festivalService';
import { CampaignJob } from '../src/models/CampaignJob';
import { campaignDraftDeleteFilter, campaignJobLookupFilter } from '../src/routes/v1';

const createApp = () => app;

test('campaign action lookups handle job IDs and Mongo ObjectIds, with draft-only deletion', () => {
  const jobId = 'sns-draft-c345789a';
  const jobIdFilter = campaignJobLookupFilter(jobId);
  assert.deepEqual(jobIdFilter, { jobId });
  assert.doesNotThrow(() => CampaignJob.findOne(jobIdFilter).cast(CampaignJob));
  const draftDeleteFilter = campaignDraftDeleteFilter(jobId);
  assert.deepEqual(draftDeleteFilter, { jobId, status: 'DRAFT' });
  assert.doesNotThrow(() => CampaignJob.findOneAndDelete(draftDeleteFilter).cast(CampaignJob));

  const objectId = '507f1f77bcf86cd799439011';
  const objectIdFilter = campaignJobLookupFilter(objectId);
  assert.deepEqual(objectIdFilter, { $or: [{ _id: objectId }, { jobId: objectId }] });
  assert.doesNotThrow(() => CampaignJob.findOne(objectIdFilter).cast(CampaignJob));
});

function validateAnalysisCompetitorLimit(value: unknown): { error?: unknown; validated?: unknown } {
  const responseLocals: Record<string, unknown> = {};
  let error: unknown;
  validateCreateAnalysis(
    { body: { domain: 'example.com', competitor_limit: value } } as never,
    { locals: responseLocals } as never,
    (nextError?: unknown) => { error = nextError; },
  );
  return { error, validated: responseLocals.validatedAnalysis };
}

test('normalizeAndValidateDomain normalizes URLs and rejects invalid domains', () => {
  assert.equal(normalizeAndValidateDomain('example.com'), 'example.com');
  assert.equal(
    normalizeAndValidateDomain('https://www.Example.COM/pricing?ref=1'),
    'example.com',
  );
  assert.equal(normalizeAndValidateDomain('sub.domain-test.io'), 'sub.domain-test.io');

  assert.equal(normalizeAndValidateDomain(''), null);
  assert.equal(normalizeAndValidateDomain('invalid domain with spaces'), null);
  assert.equal(normalizeAndValidateDomain('localhost'), null);
  assert.equal(normalizeAndValidateDomain('http://'), null);
  assert.equal(normalizeAndValidateDomain('https://user:pass@example.com'), null);
});

test('analysis competitor limits accept 1, 10, 20, 21, and 30 through validation and schema', () => {
  for (const competitorLimit of [1, 10, 20, 21, 30]) {
    const result = validateAnalysisCompetitorLimit(competitorLimit);
    assert.equal(result.error, undefined, `expected ${competitorLimit} competitors to be accepted`);
    assert.equal(
      analysisInputSchema.safeParse(result.validated).success,
      true,
      `expected ${competitorLimit} competitors to pass the Zod schema`,
    );
    assert.equal(
      (result.validated as { competitorLimit: number }).competitorLimit,
      competitorLimit,
    );
    const modelDocument = new AnalysisModel({
      analysisId: `limit-${competitorLimit}`,
      ownerId: '507f1f77bcf86cd799439011',
      domain: 'example.com',
      languageCode: 'en',
      languageName: 'English',
      competitorLimit,
      keywordLimit: 50,
    });
    assert.equal(modelDocument.validateSync(), undefined);
  }
});

test('analysis competitor limits reject zero, negative, and above-maximum values clearly', () => {
  for (const competitorLimit of [0, -1, 31]) {
    const result = validateAnalysisCompetitorLimit(competitorLimit);
    assert.ok(result.error instanceof HttpError);
    assert.equal((result.error as HttpError).statusCode, 400);
    assert.equal((result.error as HttpError).field, 'competitor_limit');
    assert.match((result.error as Error).message, /whole number between 1 and 30/);
  }

  for (const competitorLimit of [0, 31]) {
    const modelDocument = new AnalysisModel({
      analysisId: `invalid-limit-${competitorLimit}`,
      ownerId: '507f1f77bcf86cd799439011',
      domain: 'example.com',
      languageCode: 'en',
      languageName: 'English',
      competitorLimit,
      keywordLimit: 50,
    });
    assert.ok(modelDocument.validateSync()?.errors.competitorLimit);
  }
});

function validateManualRequest(body: Record<string, unknown>): { error?: unknown; validated?: unknown } {
  const responseLocals: Record<string, unknown> = {};
  let error: unknown;
  validateCreateAnalysis({ body } as never, { locals: responseLocals } as never, (nextError?: unknown) => { error = nextError; });
  if (error) return { error };
  const parsed = analysisInputSchema.safeParse(responseLocals.validatedAnalysis);
  return parsed.success ? { validated: parsed.data } : { error: parsed.error };
}

function manualCompetitor(index: number) {
  return { company_name: `Company ${index}`, domain: `company-${index}.example.com` };
}

test('SCI accepts a company name without a known domain or manually selected competitors', () => {
  const result = validateManualRequest({ company_name: 'Example Company', competitors: [], competitor_limit: 5 });
  assert.equal(result.error, undefined);
  const validated = result.validated as { companyName: string; domain: string | null; selectedCompetitors: unknown[] };
  assert.equal(validated.companyName, 'Example Company');
  assert.equal(validated.domain, null);
  assert.deepEqual(validated.selectedCompetitors, []);
  const doc = new AnalysisModel({ analysisId: 'name-only-target', ownerId: '507f1f77bcf86cd799439011', ...validated });
  assert.equal(doc.validateSync(), undefined);
});

test('manual competitor contract accepts and persists 1, 10, and 30 selected companies', () => {
  for (const count of [1, 10, 30]) {
    const competitors = Array.from({ length: count }, (_, index) => manualCompetitor(index + 1));
    const result = validateManualRequest({
      company_name: 'Target Company', domain: 'target.example.com', industry: 'Software',
      competitor_limit: count, competitors,
    });
    assert.equal(result.error, undefined, `expected ${count} selected competitors to validate`);
    const validated = result.validated as { selectedCompetitors: Array<{ companyName: string; domain: string }>; competitorLimit: number };
    assert.equal(validated.selectedCompetitors.length, count);
    assert.equal(validated.competitorLimit, count);

    const doc = new AnalysisModel({
      analysisId: `manual-${count}`, ownerId: '507f1f77bcf86cd799439011', domain: 'target.example.com', companyName: 'Target Company',
      industry: 'Software', languageCode: 'en', languageName: 'English', competitorLimit: count, keywordLimit: 50,
      selectedCompetitors: validated.selectedCompetitors,
    });
    assert.equal(doc.validateSync(), undefined);
    const payload = toWorkbenchRequestPayload(doc);
    assert.equal(payload.competitors.length, count);
    assert.equal(payload.competitors[0].domain, 'company-1.example.com');
    assert.equal(payload.target_domain, 'target.example.com');
    assert.equal(payload.language_code, 'en');
    assert.equal(payload.keyword_limit, 50);
  }
});

test('SCI research mapping preserves company evidence and every selected competitor', () => {
  const doc = new AnalysisModel({
    analysisId: 'webhook-contract', ownerId: '507f1f77bcf86cd799439011',
    companyName: 'Target Company', domain: 'target.example.com',
    linkedinCompanyUrl: 'https://www.linkedin.com/company/target/',
    locationCode: 2840, languageCode: 'en', languageName: 'English',
    competitorLimit: 2, keywordLimit: 20,
    selectedCompetitors: [
      { companyName: 'Competitor One', domain: 'one.example.com', linkedinCompanyUrl: 'https://www.linkedin.com/company/one/' },
      { companyName: 'Competitor Two', domain: 'two.example.com', linkedinCompanyUrl: 'https://www.linkedin.com/company/two/' },
    ],
  });
  const payload = toWorkbenchRequestPayload(doc);
  assert.deepEqual({ ...payload, callback: { analysis_id: payload.callback?.analysis_id } }, {
    analysis_id: 'webhook-contract',
    idempotency_key: 'sci-webhook-contract',
    callback: { analysis_id: 'webhook-contract' },
    target_domain: 'target.example.com',
    company_context: {
      company_name: 'Target Company', industry: null, description: null,
      products_and_services: null, target_market: null, target_audience: null,
    },
    linkedin_url: 'https://www.linkedin.com/company/target/',
    location_code: 2840,
    language_code: 'en',
    keyword_limit: 20,
    competitors: [
      { domain: 'one.example.com', linkedin_url: 'https://www.linkedin.com/company/one/', company_name: 'Competitor One', industry: null, description: null },
      { domain: 'two.example.com', linkedin_url: 'https://www.linkedin.com/company/two/', company_name: 'Competitor Two', industry: null, description: null },
    ],
  });
  assert.equal(payload.idempotency_key, 'sci-webhook-contract');
  assert.deepEqual(payload.competitors.map((competitor) => competitor.domain), ['one.example.com', 'two.example.com']);
  assert.equal('report_content' in payload, false);
});

test('manual competitor contract rejects duplicate and target domains', () => {
  const duplicate = validateManualRequest({
    company_name: 'Target Company', domain: 'target.example.com', industry: 'Software', competitor_limit: 2,
    competitors: [manualCompetitor(1), { company_name: 'Duplicate', domain: 'https://www.company-1.example.com/' }],
  });
  assert.ok(duplicate.error instanceof HttpError);
  assert.match((duplicate.error as Error).message, /domains must be unique/);

  const targetDuplicate = validateManualRequest({
    company_name: 'Target Company', domain: 'target.example.com', industry: 'Software', competitor_limit: 1,
    competitors: [{ company_name: 'Same target', domain: 'https://www.target.example.com/' }],
  });
  assert.ok(targetDuplicate.error instanceof HttpError);
  assert.match((targetDuplicate.error as Error).message, /cannot match the target/);
});

test('manual competitor contract rejects missing fields, invalid URLs, and mismatched counts', () => {
  const missingTarget = validateManualRequest({ domain: 'target.example.com', industry: 'Software', competitors: [manualCompetitor(1)] });
  assert.ok(missingTarget.error instanceof HttpError);
  assert.equal((missingTarget.error as HttpError).field, 'company_name');

  const missingCompetitor = validateManualRequest({ company_name: 'Target', domain: 'target.example.com', industry: 'Software', competitors: [{ domain: 'peer.example.com' }] });
  assert.ok(missingCompetitor.error instanceof HttpError);
  assert.match((missingCompetitor.error as Error).message, /company_name is required/);

  const invalidWebsite = validateManualRequest({ company_name: 'Target', domain: 'target.example.com', industry: 'Software', competitors: [{ company_name: 'Peer', domain: 'not a url' }] });
  assert.ok(invalidWebsite.error instanceof HttpError);
  assert.match((invalidWebsite.error as Error).message, /valid website URL/);

  const invalidLinkedIn = validateManualRequest({ company_name: 'Target', domain: 'target.example.com', industry: 'Software', linkedin_company_url: 'https://linkedin.com/in/person', competitors: [manualCompetitor(1)] });
  assert.ok(invalidLinkedIn.error instanceof HttpError);
  assert.match((invalidLinkedIn.error as Error).message, /valid LinkedIn company URL/);

  const regionalLinkedIn = validateManualRequest({
    company_name: 'Target', domain: 'target.example.com', industry: 'Technology',
    linkedin_company_url: 'https://in.linkedin.com/company/target', competitor_limit: 1,
    competitors: [{ ...manualCompetitor(1), linkedin_company_url: 'https://www.linkedin.com/company/peer' }],
  });
  assert.equal(regionalLinkedIn.error, undefined);

  const mismatchedCount = validateManualRequest({ company_name: 'Target', domain: 'target.example.com', industry: 'Software', competitor_limit: 10, competitors: [manualCompetitor(1)] });
  assert.ok(mismatchedCount.error instanceof HttpError);
  assert.match((mismatchedCount.error as Error).message, /must match the number/);
});

test('normalizeWorkbenchPayload handles async execution IDs, results, missing report URLs, and failures', () => {
  const asyncRes = normalizeWorkbenchPayload({
    status: 'running',
    execution_id: 'exec-123',
  });
  assert.equal(asyncRes.status, 'running');
  assert.equal(asyncRes.workflowExecutionId, 'exec-123');
  assert.equal(asyncRes.pdfReportUrl, null);
  assert.equal(asyncRes.excelReportUrl, null);

  const syncRes = normalizeWorkbenchPayload({
    status: 'completed',
    competitors: [{ domain: 'peer.example', overlap_score: 72 }],
    keywords: [{ keyword: 'seo tool', searchVolume: 1200 }],
    pdf_report_url: 'https://reports.example/report.pdf',
  });
  assert.equal(syncRes.status, 'completed');
  assert.equal(syncRes.competitors?.length, 1);
  assert.equal(syncRes.competitors?.[0].overlapScore, 72);
  assert.equal(syncRes.pdfReportUrl, 'https://reports.example/report.pdf');
  assert.equal(syncRes.excelReportUrl, null);

  const failedRes = normalizeWorkbenchPayload({
    status: 'failed',
    error: 'Upstream timeout',
  });
  assert.equal(failedRes.status, 'failed');
  assert.equal(failedRes.errorMessage, 'Upstream timeout');

  const unexpectedRes = normalizeWorkbenchPayload(null);
  assert.equal(unexpectedRes.status, 'running');
  assert.equal(unexpectedRes.results, null);
  assert.equal(normalizeWorkbenchPayload({ competitors: [{ domain: 'peer.example' }] }).status, 'running');
  assert.equal(workbenchResponseSchema.safeParse({ status: 4 }).success, false);
  assert.equal(workbenchResponseSchema.safeParse({ status: 'running', execution_id: 'run-1' }).success, true);
});

test('normalizeWorkbenchPayload extracts a base64 PDF from the SNS Workbench response envelope', () => {
  const pdfBytes = Buffer.from('%PDF-1.4\n% test PDF header');
  const normalized = normalizeWorkbenchPayload({
    items: [{ json: { _responseCode: 200, _responseData: {
      status: 'success', target_domain: 'example.com', company_name: 'Example Company',
      pdfData: pdfBytes.toString('base64'), xlsxData: null,
    } } }],
  });

  assert.equal(normalized.status, 'completed');
  assert.deepEqual(normalized.pdfReportData, pdfBytes);
  assert.equal(normalized.pdfReportUrl, null);
  assert.equal(normalized.excelReportUrl, null);
});

test('normalizeWorkbenchPayload rejects malformed base64 and non-PDF report data', () => {
  assert.throws(() => normalizeWorkbenchPayload({ status: 'success', pdfData: 'not-base64!' }), /invalid base64 PDF/i);
  assert.throws(() => normalizeWorkbenchPayload({ status: 'success', pdfData: Buffer.from('not a PDF').toString('base64') }), /invalid or oversized PDF/i);
});

test('JWT verification rejects forged and expired sessions', () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user-1', ver: 0, exp: Math.floor(Date.now() / 1000) + 60 })).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const signature = createHmac('sha256', env.auth.jwtSecret).update(unsigned).digest('base64url');
  assert.deepEqual(verifyToken(`${unsigned}.${signature}`), { userId: 'user-1', sessionVersion: 0 });
  const forgedSignature = `${signature[0] === 'a' ? 'b' : 'a'}${signature.slice(1)}`;
  assert.equal(verifyToken(`${unsigned}.${forgedSignature}`), null);

  const expiredPayload = Buffer.from(JSON.stringify({ sub: 'user-1', ver: 0, exp: 1 })).toString('base64url');
  const expiredUnsigned = `${header}.${expiredPayload}`;
  const expiredSignature = createHmac('sha256', env.auth.jwtSecret).update(expiredUnsigned).digest('base64url');
  assert.equal(verifyToken(`${expiredUnsigned}.${expiredSignature}`), null);
});

test('failed login attempts lock accounts after five failures for 15 minutes', () => {
  const now = Date.now();
  assert.deepEqual(nextFailedLoginState(0, now), { failedAttempts: 1, lockUntil: null });
  assert.deepEqual(nextFailedLoginState(3, now), { failedAttempts: 4, lockUntil: null });
  assert.deepEqual(nextFailedLoginState(4, now), { failedAttempts: 0, lockUntil: new Date(now + 15 * 60 * 1000) });
});

test('festival country options include safe display and alias fields', () => {
  const countries = getSupportedFestivalCountries();
  assert.ok(countries.length > 0);
  assert.ok(countries.every((country) => country.displayName === country.name));
  assert.ok(countries.every((country) => Array.isArray(country.aliases)));
});

test('RBAC denies a Developer access to administrator-only actions', () => {
  let error: unknown;
  allowRoles('super_admin', 'admin')(
    { authUser: { id: 'developer-1', email: 'developer@example.com', displayName: 'Developer', role: 'developer' } } as never,
    {} as never,
    (nextError?: unknown) => { error = nextError; },
  );
  assert.ok(error instanceof HttpError);
  assert.equal(error.statusCode, 403);
});

test('RBAC default role matrix preserves least privilege', () => {
  assert.equal(canCreateAnalysis('super_admin'), true);
  assert.equal(canCreateAnalysis('admin'), true);
  assert.equal(canCreateAnalysis('user'), true);
  assert.equal(canCreateAnalysis('developer'), false);

  assert.equal(isPlatformAdministrator('super_admin'), true);
  assert.equal(isPlatformAdministrator('admin'), false);
  assert.equal(isPlatformAdministrator('user'), false);
  assert.equal(isPlatformAdministrator('developer'), false);
  assert.equal(analysisDataScope('super_admin'), 'all');
  assert.equal(analysisDataScope('admin'), 'own');
  assert.equal(analysisDataScope('user'), 'own');
  assert.equal(analysisDataScope('developer'), 'own');

  assert.equal(canCreateAccount('super_admin', 'super_admin'), true);
  assert.equal(canCreateAccount('super_admin', 'admin'), true);
  assert.equal(canCreateAccount('admin', 'user'), true);
  assert.equal(canCreateAccount('admin', 'developer'), false);
  assert.equal(canCreateAccount('admin', 'admin'), false);
  assert.equal(canCreateAccount('admin', 'super_admin'), false);
  assert.equal(canCreateAccount('user', 'developer'), false);
  assert.equal(canCreateAccount('developer', 'user'), false);
  assert.equal(hasPermission('super_admin', 'account:deactivate'), true);
  assert.equal(hasPermission('admin', 'account:create'), true);
  assert.equal(hasPermission('admin', 'account:deactivate'), false);
  assert.equal(hasPermission('user', 'analysis:create'), true);
  assert.equal(hasPermission('developer', 'analysis:create'), false);
  assert.equal(hasPermission('super_admin', 'queue:monitor'), true);
  assert.equal(hasPermission('super_admin', 'queue:retry'), true);
  assert.equal(hasPermission('admin', 'queue:monitor'), false);
  assert.equal(hasPermission('admin', 'queue:retry'), false);

  assert.equal(migrateLegacyRole('analyst'), 'user');
  assert.equal(migrateLegacyRole('viewer'), 'developer');
  assert.equal(migrateLegacyRole('admin'), 'admin');
  assert.equal(migrateLegacyRole('unknown'), null);
});

test('analysis list query schema validates bounds and preserves the legacy limit alias', () => {
  assert.deepEqual(analysisListQuerySchema.parse({ page: '2', limit: '25', search: 'domain' }), {
    page: 2, pageSize: 25, status: 'all', search: 'domain', sortBy: 'createdAt', sortOrder: 'desc',
  });
  assert.equal(analysisListQuerySchema.safeParse({ page: '0' }).success, false);
  assert.equal(analysisListQuerySchema.safeParse({ pageSize: '101' }).success, false);
  assert.equal(analysisListQuerySchema.safeParse({ search: 'x'.repeat(101) }).success, false);
  assert.equal(analysisListQuerySchema.safeParse({ ignored: 'not allowed' }).success, false);
});

test('Workbench callback schema requires a supported status and validates nested competitor records', () => {
  assert.equal(workbenchCallbackSchema.safeParse({ status: 'Completed', execution_id: 'run-1' }).success, true);
  assert.equal(workbenchCallbackSchema.safeParse({ items: [{ json: { _responseData: { status: 'running' } } }] }).success, true);
  assert.equal(workbenchCallbackSchema.safeParse({ status: 'unrecognized' }).success, false);
  assert.equal(workbenchCallbackSchema.safeParse({ status: 'completed', competitors: Array.from({ length: 31 }, () => ({ domain: 'example.com' })) }).success, false);
  assert.equal(workbenchCallbackSchema.safeParse({ status: 'completed', competitors: [{ name: 'No URL' }] }).success, false);
  assert.equal(workbenchCallbackSchema.safeParse({ status: 4 }).success, false);
});

test('Workbench retry delay uses capped exponential backoff', () => {
  assert.equal(retryDelayForAttempt(1), 5_000);
  assert.equal(retryDelayForAttempt(2), 10_000);
  assert.equal(retryDelayForAttempt(3), 20_000);
  assert.equal(retryDelayForAttempt(20), 5 * 60_000);
});

test('account creation schema accepts the four current roles only', () => {
  const base = { email: 'person@example.com', displayName: 'Person', password: 'long-password-value1' };
  for (const role of ['super_admin', 'admin', 'user', 'developer']) {
    assert.equal(createUserSchema.safeParse({ ...base, role }).success, true);
  }
  for (const role of ['analyst', 'viewer']) {
    assert.equal(createUserSchema.safeParse({ ...base, role }).success, false);
  }
});

test('GET /api/v1/health is publicly accessible and returns 200', async () => {
  const app = createApp();
  const res = await request(app).get('/api/v1/health');

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
});

test('Unknown API route returns 404 JSON', async () => {
  const app = createApp();
  const res = await request(app).get('/api/v1/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.message, 'API endpoint not found.');
});

test('analysis APIs reject unauthenticated access before database operations', async () => {
  const app = createApp();
  const createRes = await request(app)
    .post('/api/v1/analyses')
    .send({ domain: 'example.com', competitor_limit: 5, keyword_limit: 50 });
  const listRes = await request(app).get('/api/v1/analyses');
  const queueRes = await request(app).get('/api/v1/queue');
  assert.equal(createRes.status, 401);
  assert.equal(listRes.status, 401);
  assert.equal(queueRes.status, 401);
});

test('authenticated requests fail closed while MongoDB is disconnected', async () => {
  const token = signAuthToken({ email: 'person@example.com', role: 'user' });
  const res = await request(createApp())
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'DATABASE_UNAVAILABLE');
});
