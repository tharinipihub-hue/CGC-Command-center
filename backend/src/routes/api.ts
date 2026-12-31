import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { isDatabaseConnected } from '../config/db';
import { Contact } from '../models/Contact';
import { Suppression } from '../models/Suppression';
import { CampaignJob } from '../models/CampaignJob';
import { generateViaWorkbench } from '../services/workbenchService';
import { listBrevoTemplates, verifyUnsubscribeToken } from '../services/brevoService';
import { searchTavily } from '../services/tavilyService';
import { processCampaignQueueOnce } from '../workers/queueWorker';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'sns-nurturing-backend',
    mongodbConnected: isDatabaseConnected(),
    timestamp: new Date().toISOString(),
  });
});

// --- Contacts ---
router.get('/contacts', async (_req: Request, res: Response) => {
  if (!isDatabaseConnected()) {
    res.json({ ok: true, contacts: [], note: 'MongoDB not connected' });
    return;
  }
  const contacts = await Contact.find().sort({ createdAt: -1 }).lean();
  res.json({ ok: true, contacts });
});

router.post('/contacts', async (req: Request, res: Response) => {
  if (!isDatabaseConnected()) {
    res.status(503).json({ ok: false, error: 'MongoDB is not connected.' });
    return;
  }
  try {
    const { name, email, company, sector, role, location } = req.body;
    if (!name || !email) {
      res.status(400).json({ ok: false, error: 'Name and email are required.' });
      return;
    }
    const contact = await Contact.findOneAndUpdate(
      { email: String(email).toLowerCase().trim() },
      { name, company, sector, role, location, optIn: true, suppressed: false },
      { upsert: true, new: true }
    );
    res.json({ ok: true, contact });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

// --- Web Intelligence (Tavily) ---
router.post('/intel/search', async (req: Request, res: Response) => {
  try {
    const { query, search_depth, time_range, include_domains } = req.body;
    if (!query) {
      res.status(400).json({ ok: false, error: 'Query is required.' });
      return;
    }
    const result = await searchTavily({ query, search_depth, time_range, include_domains });
    res.json({ ok: true, data: result });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

// --- AI Content Generation (SNS Workbench) ---
router.post('/campaigns/generate', async (req: Request, res: Response) => {
  try {
    const { campaign_type, brief, occasion_name, recipient_name, recipient_email, company, sector, designation, location } =
      req.body;
    if (!brief) {
      res.status(400).json({ ok: false, error: 'Campaign brief is required.' });
      return;
    }

    const generated = await generateViaWorkbench({
      campaign_type: campaign_type === 'occasion' ? 'occasion' : 'newsletter',
      brief,
      occasion_name,
      recipient_name,
      recipient_email,
      company,
      sector,
      designation,
      location,
    });

    res.json({ ok: true, data: generated });
  } catch (err) {
    res.status(502).json({ ok: false, error: (err as Error).message });
  }
});

// --- Brevo Templates ---
router.get('/brevo/templates', async (_req: Request, res: Response) => {
  try {
    const templates = await listBrevoTemplates();
    res.json({ ok: true, templates });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

// --- Durable Queue Dispatch ---
router.post('/campaigns/dispatch', async (req: Request, res: Response) => {
  if (!isDatabaseConnected()) {
    res.status(503).json({ ok: false, error: 'MongoDB is not connected.' });
    return;
  }

  try {
    const {
      campaignType,
      brief,
      recipients,
      templateId,
      subject,
      headline,
      hero_body_1,
      hero_body_2,
      pillars,
      htmlEmail,
    } = req.body;

    if (!Array.isArray(recipients) || recipients.length === 0) {
      res.status(400).json({ ok: false, error: 'At least one recipient is required.' });
      return;
    }

    const createdJobs = [];
    for (const r of recipients) {
      const email = String(r.email || '').toLowerCase().trim();
      if (!email) continue;

      const jobId = `sns-job-${crypto.randomUUID().slice(0, 8)}`;
      const job = await CampaignJob.create({
        jobId,
        campaignType: campaignType === 'occasion' ? 'occasion' : 'newsletter',
        brief: brief || '',
        recipientEmail: email,
        recipientName: r.name || 'Executive Leader',
        company: r.company || '',
        templateId: templateId ? Number(templateId) : undefined,
        params: {
          RECIPIENT_NAME: r.name || 'Executive Leader',
          COMPANY: r.company || '',
          HEADLINE: headline || '',
          HERO_BODY_1: hero_body_1 || '',
          HERO_BODY_2: hero_body_2 || '',
          PILLARS: Array.isArray(pillars) ? pillars : [],
          PILLAR_1: Array.isArray(pillars) ? pillars[0] || '' : '',
          PILLAR_2: Array.isArray(pillars) ? pillars[1] || '' : '',
          PILLAR_3: Array.isArray(pillars) ? pillars[2] || '' : '',
        },
        subject: subject || 'SNS Square Executive Briefing',
        htmlEmail: templateId ? undefined : htmlEmail,
        status: 'QUEUED',
        runAt: new Date(),
      });
      createdJobs.push(job);
    }

    // Trigger immediate worker pass
    void processCampaignQueueOnce();

    res.json({
      ok: true,
      queuedCount: createdJobs.length,
      jobs: createdJobs,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

router.get('/campaigns/queue', async (_req: Request, res: Response) => {
  if (!isDatabaseConnected()) {
    res.json({ ok: true, jobs: [] });
    return;
  }
  const jobs = await CampaignJob.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json({ ok: true, jobs });
});

// --- Unsubscribe / Suppression ---
router.get('/unsubscribe', async (req: Request, res: Response) => {
  const email = String(req.query.email || '').toLowerCase().trim();
  const token = String(req.query.token || '').trim();

  if (!email || !token || !verifyUnsubscribeToken(email, token)) {
    res.status(400).send('<h2>Invalid or expired unsubscribe link.</h2>');
    return;
  }

  if (isDatabaseConnected()) {
    await Suppression.findOneAndUpdate(
      { email },
      { email, status: 'OPTED_OUT', reason: 'One-click unsubscribe', source: 'email_footer_link' },
      { upsert: true }
    );
    await Contact.updateMany({ email }, { $set: { optIn: false, suppressed: true } });
  }

  res.send(`
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 60px auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px; text-align: center;">
      <h2 style="color: #0f172a;">You have been unsubscribed</h2>
      <p style="color: #475569;"><strong>${email}</strong> has been removed from SNS Square Executive Briefings.</p>
    </div>
  `);
});

export default router;
