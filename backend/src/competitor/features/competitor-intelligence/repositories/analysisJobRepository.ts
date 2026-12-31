import { AnalysisJobModel, IAnalysisJob } from '../models/AnalysisJob';

export class AnalysisJobRepository {
  deleteByAnalysisId(analysisId: string) {
    return AnalysisJobModel.deleteOne({ analysisId }).exec();
  }

  enqueue(analysisId: string) {
    return AnalysisJobModel.findOneAndUpdate(
      { analysisId },
      { $setOnInsert: { analysisId, status: 'queued', attempts: 0, runAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
  }

  queueSavedResearchRecovery(analysisId: string) {
    const now = new Date();
    return AnalysisJobModel.findOneAndUpdate(
      { analysisId },
      { $set: { status: 'queued', attempts: 0, runAt: now, lastError: null, leaseUntil: null, retrySafe: false }, $setOnInsert: { analysisId } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
  }

  claim(now: Date, leaseUntil: Date): Promise<IAnalysisJob | null> {
    return AnalysisJobModel.findOneAndUpdate(
      { status: { $in: ['queued', 'retry_wait'] }, runAt: { $lte: now } },
      { $set: { status: 'processing', leaseUntil, lastAttemptAt: now }, $inc: { attempts: 1 } },
      { new: true, sort: { runAt: 1, createdAt: 1 } },
    ).exec();
  }

  complete(job: IAnalysisJob, status: 'completed' | 'failed', error: string | null = null, retrySafe = false) {
    job.status = status;
    job.lastError = error;
    job.retrySafe = retrySafe;
    job.leaseUntil = null;
    return job.save();
  }

  awaitCallback(analysisId: string) {
    return AnalysisJobModel.updateOne(
      { analysisId, status: { $ne: 'completed' } },
      { $set: { status: 'awaiting_callback', leaseUntil: null, lastError: null } },
    ).exec();
  }

  completeByAnalysisId(analysisId: string, status: 'completed' | 'failed', error: string | null = null) {
    return AnalysisJobModel.updateOne(
      { analysisId, status: { $ne: 'completed' } },
      { $set: { status, lastError: error, leaseUntil: null, retrySafe: false } },
    ).exec();
  }

  async failTimedOutCallbacks(cutoff: Date): Promise<string[]> {
    const expired = await AnalysisJobModel.find({ status: 'awaiting_callback', lastAttemptAt: { $lte: cutoff } })
      .select({ analysisId: 1 }).lean().exec();
    if (!expired.length) return [];
    await AnalysisJobModel.updateMany(
      { _id: { $in: expired.map((job) => job._id) }, status: 'awaiting_callback', lastAttemptAt: { $lte: cutoff } },
      { $set: { status: 'failed', lastError: 'SNS Workbench did not return a final result with verified PDF and Excel reports within 30 minutes.', leaseUntil: null } },
    ).exec();
    return expired.map((job) => job.analysisId);
  }

  retry(job: IAnalysisJob, runAt: Date, error: string) {
    job.status = 'retry_wait';
    job.runAt = runAt;
    job.lastError = error;
    job.leaseUntil = null;
    return job.save();
  }

  async failExpiredLeases(now: Date): Promise<string[]> {
    const expired = await AnalysisJobModel.find({ status: 'processing', leaseUntil: { $lte: now } }).select({ analysisId: 1 }).lean().exec();
    if (!expired.length) return [];
    await AnalysisJobModel.updateMany(
      { _id: { $in: expired.map((job) => job._id) }, status: 'processing', leaseUntil: { $lte: now } },
      { $set: { status: 'interrupted', leaseUntil: null, lastError: 'Worker stopped while the Workbench request was in flight. It was not retried to avoid duplicate execution.' } },
    ).exec();
    return expired.map((job) => job.analysisId);
  }

  async getMetrics() {
    const [counts, oldestQueued, attempts, manualRecoveryCount] = await Promise.all([
      AnalysisJobModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).exec(),
      AnalysisJobModel.findOne({ status: { $in: ['queued', 'retry_wait'] } }).sort({ runAt: 1 }).select({ status: 1, runAt: 1, attempts: 1 }).exec(),
      AnalysisJobModel.aggregate<{ average: number; maximum: number }>([
        { $group: { _id: null, average: { $avg: '$attempts' }, maximum: { $max: '$attempts' } } },
      ]).exec(),
      AnalysisJobModel.countDocuments({ status: 'failed', retrySafe: true }).exec(),
    ]);
    return {
      counts: Object.fromEntries(counts.map(({ _id, count }) => [_id, count])),
      oldestRunnableJob: oldestQueued ? { status: oldestQueued.status, runAt: oldestQueued.runAt, attempts: oldestQueued.attempts } : null,
      attempts: { average: attempts[0]?.average ?? 0, maximum: attempts[0]?.maximum ?? 0 },
      manualRecoveryCount,
    };
  }

  retryKnownSafeFailure(analysisId: string) {
    return AnalysisJobModel.findOneAndUpdate(
      { analysisId, status: 'failed', retrySafe: true },
      { $set: { status: 'queued', attempts: 0, runAt: new Date(), lastError: null, leaseUntil: null, retrySafe: false } },
      { new: true },
    ).exec();
  }
}

export const analysisJobRepository = new AnalysisJobRepository();
