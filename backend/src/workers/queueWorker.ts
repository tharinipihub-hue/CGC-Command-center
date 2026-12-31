import cron from 'node-cron';
import { isDatabaseConnected } from '../config/db';
import { CampaignJob } from '../models/CampaignJob';
import { Suppression } from '../models/Suppression';
import { Contact } from '../models/Contact';
import { sendViaBrevo } from '../services/brevoService';

let isRunning = false;

export async function processCampaignQueueOnce(): Promise<void> {
  if (!isDatabaseConnected() || isRunning) return;
  isRunning = true;

  try {
    // Process up to 10 due jobs per tick
    for (let i = 0; i < 10; i++) {
      const job = await CampaignJob.findOneAndUpdate(
        { status: { $in: ['QUEUED', 'SCHEDULED'] }, runAt: { $lte: new Date() } },
        { $set: { status: 'PROCESSING' } },
        { sort: { runAt: 1 }, new: true }
      );

      if (!job) break;

      const email = job.recipientEmail.toLowerCase();
      const suppressed = await Suppression.findOne({ email });
      const contact = await Contact.findOne({ email });

      if (suppressed || (contact && (contact.suppressed || !contact.optIn))) {
        job.status = 'BLOCKED_SUPPRESSED';
        job.error = 'Recipient is suppressed or opted out.';
        await job.save();
        continue;
      }

      const result = await sendViaBrevo({
        toEmail: email,
        toName: job.recipientName,
        subject: job.subject,
        templateId: job.templateId,
        params: job.params,
        htmlContent: job.htmlEmail,
        tag: job.campaignType,
      });

      if (result.accepted) {
        job.status = 'ACCEPTED';
        job.providerMessageId = result.messageId;
      } else if (result.unknown) {
        job.status = 'UNKNOWN';
        job.error = result.error;
      } else {
        job.status = 'FAILED';
        job.error = result.error;
      }

      await job.save();
    }
  } catch (err) {
    console.error('[QueueWorker] Error processing queue:', (err as Error).message);
  } finally {
    isRunning = false;
  }
}

export function startQueueWorker(): void {
  cron.schedule('* * * * *', () => {
    void processCampaignQueueOnce();
  });
  console.log('[QueueWorker] Durable queue cron worker scheduled (every 1 minute).');
}
