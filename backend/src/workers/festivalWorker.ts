import cron from 'node-cron';
import { isDatabaseConnected } from '../config/db';
import { getUpcomingFestivalsWithCounts } from '../services/festivalService';

export async function runFestivalIntelligenceCheck(): Promise<void> {
  if (!isDatabaseConnected()) return;
  try {
    const windowDays = Math.max(1, Number(process.env.FESTIVAL_AUTO_QUEUE_DAYS || 14));
    const upcoming = await getUpcomingFestivalsWithCounts(windowDays);
    if (upcoming.length > 0) {
      console.log(
        `[FestivalWorker] ${upcoming.length} upcoming approved festival(s) within ${windowDays} days.`
      );
      if (process.env.FESTIVAL_AUTO_QUEUE_ENABLED === 'true') {
        console.log(
          `[FestivalWorker] Auto-queue enabled: ${upcoming.length} festival(s) eligible for wish queuing.`
        );
      }
    }
  } catch (err) {
    console.error('[FestivalWorker] Check failed:', (err as Error).message);
  }
}

export function startFestivalWorker(): void {
  // Run daily at 06:00 UTC to audit upcoming approved festivals
  cron.schedule('0 6 * * *', () => {
    void runFestivalIntelligenceCheck();
  });
  console.log('[FestivalWorker] Daily festival intelligence worker scheduled.');
}
