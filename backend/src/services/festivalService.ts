import { Festival, IFestival } from '../models/Festival';
import { CampaignJob } from '../models/CampaignJob';
import { getEligibleContactsForFestival } from './segmentationService';
import hinduFestivals2027 from '../data/hinduFestivals2027.json';

const HINDU_FESTIVALS_COUNTRY = 'Hindu Festivals';

interface FestivalLibraryItem {
  _id: string;
  festivalName: string;
  description: string;
  country: string;
  region: string;
  category: string;
  languages: string[];
  startDate: string;
  endDate: string;
  year: number;
  isRecurring: boolean;
  calendarSource: string;
  status: 'DRAFT' | 'VERIFIED';
  approved: boolean;
}

function getHinduFestivalLibrary(year: number): FestivalLibraryItem[] {
  if (year !== 2027) return [];
  return hinduFestivals2027.map((festival) => ({
    _id: `lib-hindu-${festival.id}-${year}`,
    festivalName: festival.name,
    description: [
      festival.sanskrit ? `Sanskrit: ${festival.sanskrit}` : null,
      festival.hindu_month ? `Hindu month: ${festival.hindu_month}` : null,
      festival.paksha && festival.tithi ? `Tithi: ${festival.paksha} ${festival.tithi}` : null,
      festival.nakshatra ? `Nakshatra: ${festival.nakshatra}` : null,
      festival.observance_moment ? `Observance: ${festival.observance_moment}` : null,
      festival.regions ? `Regions: ${festival.regions}` : null,
      festival.canonical_url ? `Source: ${festival.canonical_url}` : null,
    ].filter(Boolean).join(' · '),
    country: HINDU_FESTIVALS_COUNTRY,
    region: festival.regions,
    category: festival.type === 'government' ? 'National' : festival.type === 'regional' ? 'Cultural' : 'Religious',
    languages: ['English', 'Sanskrit'],
    startDate: `${festival.date}T00:00:00.000Z`,
    endDate: `${festival.date}T23:59:59.000Z`,
    year,
    isRecurring: true,
    calendarSource: 'hindu-festivals-2027.csv',
    status: 'DRAFT' as const,
    approved: false,
  }));
}

export async function listFestivals(filters: { country?: string; approved?: boolean } = {}) {
  const query: Record<string, unknown> = {};
  if (filters.country) query.country = new RegExp(`^${filters.country}$`, 'i');
  if (typeof filters.approved === 'boolean') query.approved = filters.approved;
  return Festival.find(query).sort({ startDate: 1 }).lean();
}

export async function getUpcomingApprovedFestivals(daysAhead = 45) {
  const now = new Date();
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  return Festival.find({
    approved: true,
    status: { $ne: 'ARCHIVED' },
    endDate: { $gte: now },
    startDate: { $lte: future },
  })
    .sort({ startDate: 1 })
    .lean<IFestival[]>();
}

export async function getUpcomingFestivalsWithCounts(daysAhead = 45) {
  const now = new Date();
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const festivals = await getUpcomingApprovedFestivals(daysAhead);
  const dbResults = await Promise.all(
    festivals.map(async (f) => {
      const eligible = await getEligibleContactsForFestival(f);
      const existingJobs = await CampaignJob.countDocuments({
        festivalId: f._id,
        status: { $ne: 'CANCELLED' },
      });
      return {
        ...f,
        eligibleCount: eligible.length,
        campaignCount: existingJobs,
      };
    })
  );

  const years = Array.from(new Set([now.getFullYear(), future.getFullYear()]));
  const libFestivals = years.flatMap((yr) => getLibraryFestivalsForAllCountries(yr));
  const festivalKey = (festival: {
    festivalName: string;
    country: string;
    startDate: Date | string;
  }) =>
    `${festival.country.trim().toLocaleLowerCase()}|${festival.festivalName.trim().toLocaleLowerCase()}|${new Date(
      festival.startDate
    )
      .toISOString()
      .slice(0, 10)}`;
  const databaseFestivalKeys = new Set(dbResults.map(festivalKey));
  const upcomingLib = libFestivals
    .filter((f) => {
      const startDate = new Date(f.startDate);
      const endDate = new Date(f.endDate);
      return endDate >= now && startDate <= future && !databaseFestivalKeys.has(festivalKey(f));
    })
    .map((f) => ({
      ...f,
      eligibleCount: 0,
      campaignCount: 0,
    }));

  return [...dbResults, ...upcomingLib].sort(
    (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
  );
}

export function getSupportedFestivalCountryCount(): number {
  return getSupportedFestivalCountries().length;
}

export function getSupportedFestivalCountries(): Array<{
  code: string;
  name: string;
  displayName: string;
  aliases: string[];
}> {
  const Holidays = require('date-holidays');
  const countries = new Holidays().getCountries() as Record<string, string>;
  return Object.entries(countries)
    .map(([code, name]) => ({ code, name, displayName: name, aliases: [] as string[] }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getLibraryFestivalsForAllCountries(year: number): FestivalLibraryItem[] {
  return [
    ...getSupportedFestivalCountries().flatMap(({ code }) => getLibraryFestivals(code, year)),
    ...getHinduFestivalLibrary(year),
  ];
}

export async function syncCountryFestivals(countryCode: string, year: number) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Holidays = require('date-holidays');
  const code = countryCode.trim().toUpperCase();
  const hd = new Holidays(code);
  const countries = hd.getCountries() as Record<string, string>;
  const countryName = countries[code] || code;
  const rawHolidays = (hd.getHolidays(year) || []) as Array<{
    name: string;
    start: Date;
    end: Date;
    type: string;
  }>;

  let inserted = 0;
  let skipped = 0;

  for (const h of rawHolidays) {
    if (!h.name || !h.start) continue;
    const category =
      h.type === 'public' || h.type === 'bank'
        ? 'National'
        : h.type === 'optional'
          ? 'Religious'
          : 'Cultural';

    const res = await Festival.updateOne(
      { festivalName: h.name.trim(), country: countryName, year },
      {
        $setOnInsert: {
          festivalName: h.name.trim(),
          description: `${h.type || 'public'} holiday in ${countryName}`,
          country: countryName,
          region: countryName,
          category,
          languages: ['English'],
          startDate: new Date(h.start),
          endDate: new Date(h.end || h.start),
          year,
          isRecurring: true,
          calendarSource: 'date-holidays',
          status: 'VERIFIED',
          approved: true,
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) inserted++;
    else skipped++;
  }

  return { country: countryName, countryCode: code, year, totalFound: rawHolidays.length, inserted, skipped };
}

export function getLibraryFestivals(countryCode: string, year: number): FestivalLibraryItem[] {
  if (countryCode.trim().toUpperCase() === 'HINDU_FESTIVALS') {
    return getHinduFestivalLibrary(year);
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Holidays = require('date-holidays');
  const code = countryCode.trim().toUpperCase();
  const hd = new Holidays(code);
  const countries = hd.getCountries() as Record<string, string>;
  const countryName = countries[code] || code;
  const rawHolidays = (hd.getHolidays(year) || []) as Array<{
    name: string;
    start: Date;
    end: Date;
    type: string;
  }>;

  const baseList = rawHolidays
    .filter((h) => h.name && h.start)
    .map((h, idx) => {
      const category =
        h.type === 'public' || h.type === 'bank'
          ? 'National'
          : h.type === 'optional'
            ? 'Religious'
            : 'Cultural';
      return {
        _id: `lib-${code}-${year}-${idx}`,
        festivalName: h.name.trim(),
        description: `${h.type || 'public'} holiday in ${countryName}`,
        country: countryName,
        region: countryName,
        category,
        languages: ['English'],
        startDate: new Date(h.start).toISOString(),
        endDate: new Date(h.end || h.start).toISOString(),
        year,
        isRecurring: true,
        calendarSource: 'date-holidays',
        status: 'VERIFIED' as const,
        approved: true,
      };
    });

  if (code === 'IN') {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const indianFestivals = require('indian-festivals') as {
      allFestivals?: Array<{
        id?: string;
        name?: string;
        description?: string;
        category?: string;
        dates?: Record<string, string>;
      }>;
    };
    const seen = new Set(baseList.map((f) => `${f.festivalName.toLowerCase()}|${f.startDate.slice(0, 10)}`));
    const yrKey = String(year);
    for (const f of indianFestivals.allFestivals || []) {
      const dateStr = f.dates?.[yrKey];
      if (!f.name || !dateStr) continue;
      const key = `${f.name.trim().toLowerCase()}|${dateStr.slice(0, 10)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cat =
        f.category === 'National' || f.category === 'Religious' || f.category === 'Cultural'
          ? f.category
          : 'Cultural';
      baseList.push({
        _id: `lib-in-fest-${f.id || baseList.length}-${year}`,
        festivalName: f.name.trim(),
        description: f.description || `Indian festival in ${year}`,
        country: 'India',
        region: 'India',
        category: cat,
        languages: ['English'],
        startDate: `${dateStr.slice(0, 10)}T00:00:00.000Z`,
        endDate: `${dateStr.slice(0, 10)}T23:59:59.000Z`,
        year,
        isRecurring: true,
        calendarSource: 'indian-festivals',
        status: 'VERIFIED' as const,
        approved: true,
      });
    }
  }

  return baseList;
}
