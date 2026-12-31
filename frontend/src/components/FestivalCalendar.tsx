'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { FestivalCountry, FestivalLibraryRecord } from '../lib/api';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  List,
  Sparkles,
  CheckCircle2,
  Clock,
  Search,
  Globe2,
  MapPin,
  Users,
  PlusCircle,
} from 'lucide-react';

export interface FestivalRecord extends FestivalLibraryRecord {
  state?: string;
  city?: string;
  category?: string; // Global remains the stored value and is displayed as Internal.
  status?: string; // DRAFT | VERIFIED
  isApproved?: boolean;
}

interface FestivalCalendarProps {
  festivals: FestivalRecord[];
  contacts: Array<{ country?: string; state?: string; city?: string; location?: string }>;
  onGenerateWithWorkbench: (festival: FestivalRecord) => void;
  onRefresh?: () => Promise<void> | void;
  canWrite?: boolean;
  onToast?: (type: 'success' | 'error', text: string) => void;
  focusDateKey?: { date: string; ts: number } | null;
}

const CATEGORY_COLORS: Record<string, { bg: string; border: string; dot: string; text: string; pillBg: string }> = {
  Cultural: { bg: '#f5f3ff', border: '#c4b5fd', dot: '#7c3aed', text: '#5b21b6', pillBg: '#ede9fe' },
  National: { bg: '#eff6ff', border: '#93c5fd', dot: '#2563eb', text: '#1e40af', pillBg: '#dbeafe' },
  Religious: { bg: '#fff7ed', border: '#fdba74', dot: '#ea580c', text: '#9a3412', pillBg: '#ffedd5' },
  Global: { bg: '#ecfdf5', border: '#6ee7b7', dot: '#059669', text: '#065f46', pillBg: '#d1fae5' },
  Event: { bg: '#f0f9ff', border: '#7dd3fc', dot: '#0284c7', text: '#075985', pillBg: '#e0f2fe' },
};

const DEFAULT_CAT = CATEGORY_COLORS.Cultural;

function toDateKey(dateInput: string | Date): string {
  if (typeof dateInput === 'string') {
    const match = dateInput.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getFestivalStatus(f: FestivalRecord): 'VERIFIED' | 'DRAFT' {
  if (f.status === 'VERIFIED' || f.isApproved) return 'VERIFIED';
  return 'DRAFT';
}

function getCategoryStyle(category?: string) {
  if (!category) return DEFAULT_CAT;
  return CATEGORY_COLORS[category] || DEFAULT_CAT;
}

function getFestivalCountryLabel(country?: string): string {
  const normalized = country?.trim().toLocaleLowerCase();
  if (normalized === 'global') return 'Internal';
  if (normalized === 'united kingdom') return 'UK';
  if (normalized === 'united states' || normalized === 'united states of america') return 'USA';
  return country || '';
}

function getFestivalCategoryLabel(category?: string): string {
  if (category === 'Global') return 'Internal';
  return category || 'Cultural';
}

export default function FestivalCalendar({
  festivals,
  contacts,
  onGenerateWithWorkbench,
  onRefresh,
  canWrite = false,
  onToast,
  focusDateKey,
}: FestivalCalendarProps) {
  const now = new Date();
  const upcomingStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const currentCalendarYear = upcomingStart.getFullYear();
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [currentYear, setCurrentYear] = useState<number>(currentCalendarYear);
  const [currentMonth, setCurrentMonth] = useState<number>(upcomingStart.getMonth());
  const [selectedCountry, setSelectedCountry] = useState<string>('MY_CONTACTS');
  const [upcomingLimit, setUpcomingLimit] = useState<number>(12);
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    const d = focusDateKey?.date;
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const [y, m] = d.split('-').map(Number);
    setCurrentYear(y);
    setCurrentMonth(m - 1);
    setSelectedDateKey(d);
  }, [focusDateKey]);
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [customCountryOpen, setCustomCountryOpen] = useState(false);
  const [customCountrySearch, setCustomCountrySearch] = useState('');
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedFestival, setSelectedFestival] = useState<FestivalRecord | null>(null);
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);
  const [isSavingEvent, setIsSavingEvent] = useState<boolean>(false);
  const [eventError, setEventError] = useState<string>('');

  const [customName, setCustomName] = useState<string>('');
  const [editingFestivalId, setEditingFestivalId] = useState<string | null>(null);
  const [isDeletingEvent, setIsDeletingEvent] = useState<boolean>(false);
  const [customTime, setCustomTime] = useState<string>('');
  const [customVenue, setCustomVenue] = useState<string>('');
  const [customCountry, setCustomCountry] = useState<string>('');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [supportedCountries, setSupportedCountries] = useState<FestivalCountry[]>([]);
  const [countryLoadError, setCountryLoadError] = useState<string>('');
  const [libraryError, setLibraryError] = useState<string>('');
  const [isLibraryLoading, setIsLibraryLoading] = useState<boolean>(false);
  const [libraryFestivals, setLibraryFestivals] = useState<FestivalRecord[]>([]);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'VERIFIED' | 'DRAFT'>('ALL');
  const [eligibleCount, setEligibleCount] = useState<number | null>(null);
  const [eligibleLoading, setEligibleLoading] = useState(false);
  const [eligibleError, setEligibleError] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    setCountryLoadError('');
    api
      .getFestivalCountries()
      .then(({ countries: availableCountries }) => {
        if (active) {
          setSupportedCountries(availableCountries);
          setCountryLoadError('');
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCountryLoadError(
            error instanceof Error ? error.message : 'Unable to load supported countries.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [refreshTick]);

  const selectedCountryCode = useMemo(
    () => selectedCountry === 'Hindu Festivals'
      ? 'HINDU_FESTIVALS'
      : supportedCountries.find((country) => country.name === selectedCountry)?.code,
    [supportedCountries, selectedCountry]
  );

  useEffect(() => {
    let active = true;
    setLibraryError('');

    if (selectedCountry === 'MY_CONTACTS') {
      const contactNames = new Set(
        (contacts || [])
          .map((c: any) => (c.location || c.country || '').trim().toLowerCase())
          .filter((x: string) => x && x !== 'unknown')
      );
      const codes = Array.from(
        new Set(
          supportedCountries
            .filter((sc) => contactNames.has(sc.name.trim().toLowerCase()))
            .map((sc) => sc.code)
        )
      );
      const targetCodes = codes.length > 0 ? codes : ['IN'];
      setIsLibraryLoading(true);
      Promise.all(targetCodes.map((code) => api.getLibraryFestivals(code, currentYear)))
        .then((results) => {
          if (active) setLibraryFestivals(results.flatMap((r) => r.festivals || []));
        })
        .catch((error: unknown) => {
          if (!active) return;
          setLibraryFestivals([]);
          setLibraryError(
            error instanceof Error ? error.message : 'Unable to load festival library data.'
          );
        })
        .finally(() => {
          if (active) setIsLibraryLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const libraryCountry = selectedCountry === 'ALL' ? 'ALL' : selectedCountryCode;
    if (!libraryCountry) {
      setLibraryFestivals([]);
      setIsLibraryLoading(false);
      return () => {
        active = false;
      };
    }

    setIsLibraryLoading(true);
    api
      .getLibraryFestivals(libraryCountry, currentYear)
      .then(({ festivals: availableFestivals }) => {
        if (active) setLibraryFestivals(availableFestivals);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLibraryFestivals([]);
        setLibraryError(
          error instanceof Error ? error.message : 'Unable to load festival library data.'
        );
      })
      .finally(() => {
        if (active) setIsLibraryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedCountry, selectedCountryCode, currentYear, refreshTick, contacts, supportedCountries]);

  const mergedFestivals = useMemo(
    () => [...festivals, ...libraryFestivals],
    [festivals, libraryFestivals]
  );

  const countries = useMemo(() => {
    const names = new Map<string, string>();
    supportedCountries.forEach(({ name }) => {
      const trimmed = name.trim();
      if (trimmed) names.set(trimmed.toLocaleLowerCase(), trimmed);
    });
    names.set('hindu festivals', 'Hindu Festivals');
    mergedFestivals.forEach(({ country }) => {
      const trimmed = country?.trim();
      if (trimmed && !names.has(trimmed.toLocaleLowerCase())) {
        names.set(trimmed.toLocaleLowerCase(), trimmed);
      }
    });
    const preferredOrder = new Map<string, number>();
    preferredOrder.set('india', 0);
    preferredOrder.set('hindu festivals', 1);
    preferredOrder.set('united kingdom', 2);
    preferredOrder.set('united states', 3);
    preferredOrder.set('united states of america', 3);
    const sortedNames = Array.from(names.values()).sort((a, b) => {
      const aName = a.toLocaleLowerCase();
      const bName = b.toLocaleLowerCase();
      const aInternal = aName === 'global';
      const bInternal = bName === 'global';
      if (aInternal !== bInternal) return aInternal ? 1 : -1;
      const aOrder = preferredOrder.get(aName);
      const bOrder = preferredOrder.get(bName);
      if (aOrder !== undefined || bOrder !== undefined) {
        const orderDifference =
          (aOrder ?? Number.MAX_SAFE_INTEGER) - (bOrder ?? Number.MAX_SAFE_INTEGER);
        if (orderDifference !== 0) return orderDifference;
      }
      return a.localeCompare(b);
    });
    return ['ALL', ...sortedNames];
  }, [mergedFestivals, supportedCountries]);

  const years = useMemo(() => {
    const set = new Set(
      Array.from({ length: 10 }, (_, offset) => currentCalendarYear + offset)
    );
    mergedFestivals.forEach((f) => {
      if (f.startDate) {
        const y = Number(toDateKey(f.startDate).slice(0, 4));
        if (!Number.isNaN(y)) set.add(y);
      }
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [currentCalendarYear, mergedFestivals]);

  const filteredFestivals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedFestivals
      .filter((f) => {
        const contactCountrySet = new Set(
          (contacts || [])
            .map((c: any) => (c.location || c.country || '').trim().toLowerCase())
            .filter((x: string) => x && x !== 'unknown')
        );
        const countryOk =
          selectedCountry === 'ALL' ||
          (selectedCountry === 'MY_CONTACTS'
            ? contactCountrySet.size === 0 ||
            contactCountrySet.has((f.country || '').trim().toLowerCase()) ||
            ['internal', 'event'].includes((f.category || '').trim().toLowerCase()) ||
            (f.country || '').trim().toLowerCase() === 'global'
            : f.country === selectedCountry);
        const startYear = f.startDate ? Number(toDateKey(f.startDate).slice(0, 4)) : Number.NaN;
        const endYear = f.endDate ? Number(toDateKey(f.endDate).slice(0, 4)) : startYear;
        const yearOk = startYear <= currentYear && endYear >= currentYear;
        const statusOk = statusFilter === 'ALL' || getFestivalStatus(f) === statusFilter;
        const searchOk =
          !q ||
          f.festivalName.toLowerCase().includes(q) ||
          getFestivalCountryLabel(f.country).toLowerCase().includes(q) ||
          getFestivalCategoryLabel(f.category).toLowerCase().includes(q);
        return countryOk && yearOk && statusOk && searchOk;
      })
      .sort((a, b) => {
        const dateOrder = toDateKey(a.startDate).localeCompare(toDateKey(b.startDate));
        if (dateOrder !== 0) return dateOrder;
        const festivalOrder = a.festivalName.localeCompare(b.festivalName);
        return festivalOrder !== 0 ? festivalOrder : a.country.localeCompare(b.country);
      });
  }, [mergedFestivals, selectedCountry, searchQuery, currentYear, statusFilter, contacts]);

  useEffect(() => {
    let active = true;
    const id = selectedFestival?._id;
    setEligibleCount(null);
    setEligibleError('');
    if (!id || !/^[0-9a-fA-F]{24}$/.test(String(id))) return () => { active = false; };
    setEligibleLoading(true);
    api.getEligibleContacts(String(id))
      .then((result) => { if (active) setEligibleCount(result.count); })
      .catch((error: unknown) => { if (active) setEligibleError(error instanceof Error ? error.message : 'Unable to load eligible contact count.'); })
      .finally(() => { if (active) setEligibleLoading(false); });
    return () => { active = false; };
  }, [selectedFestival?._id]);

  const festivalsByDate = useMemo(() => {
    const map: Record<string, FestivalRecord[]> = {};
    for (const f of filteredFestivals) {
      if (!f.startDate) continue;
      const startKey = toDateKey(f.startDate);
      const endKey = toDateKey(f.endDate || f.startDate);

      const [sy, sm, sd] = startKey.split('-').map(Number);
      const [ey, em, ed] = endKey.split('-').map(Number);
      const cursor = new Date(sy, sm - 1, sd);
      const end = new Date(ey, em - 1, ed);

      let safety = 0;
      while (cursor <= end && safety < 60) {
        const key = toDateKey(cursor);
        if (!map[key]) map[key] = [];
        map[key].push(f);
        cursor.setDate(cursor.getDate() + 1);
        safety++;
      }
    }
    return map;
  }, [filteredFestivals]);

  const monthDays = useMemo(() => {
    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, dateKey: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(currentMonth + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      cells.push({ day: d, dateKey: `${currentYear}-${mStr}-${dStr}` });
    }
    return cells;
  }, [currentYear, currentMonth]);

  const monthLabel = new Date(currentYear, currentMonth, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const upcomingFestivals = useMemo(() => {
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const monthStart = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;
    const monthEnd = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(
      new Date(currentYear, currentMonth + 1, 0).getDate()
    ).padStart(2, '0')}`;
    const inMonth = filteredFestivals.filter((f) => {
      const startDate = toDateKey(f.startDate);
      const endDate = toDateKey(f.endDate || f.startDate);
      const effectiveStart = monthStart === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`
        ? todayKey
        : monthStart;
      return startDate <= monthEnd && endDate >= effectiveStart;
    });
    if (inMonth.length > 0) {
      return [...inMonth]
        .sort((a, b) => toDateKey(a.startDate).localeCompare(toDateKey(b.startDate)));
    }
    // Roll over to upcoming festivals in future months when current month has none left
    return filteredFestivals
      .filter((f) => toDateKey(f.startDate) >= todayKey)
      .sort((a, b) => toDateKey(a.startDate).localeCompare(toDateKey(b.startDate)));
  }, [filteredFestivals, currentYear, currentMonth]);

  const handlePrevMonth = () => {
    setSelectedDateKey(null);
    setSelectedFestival(null);
    setShowCustomForm(false);
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDateKey(null);
    setSelectedFestival(null);
    setShowCustomForm(false);
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const dateFestivals = selectedDateKey ? festivalsByDate[selectedDateKey] || [] : [];

  const daysUntil = (f: FestivalRecord) => {
    const start = new Date(`${toDateKey(f.startDate)}T00:00:00`);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.ceil((start.getTime() - today.getTime()) / 86400000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Studio Header Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: '20px 24px',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #0c4ae2 0%, #2563eb 100%)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CalendarIcon size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
                Festival Studio
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: 13, color: '#64748b' }}>
                Discover celebrations and create meaningful client connections.
              </p>
            </div>
          </div>
        </div>

        {/* Header Controls */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} color="#64748b" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search festivals..."
              style={{
                padding: '7px 10px 7px 38px',
                fontSize: 12.5,
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                width: 185,
              }}
            />
          </div>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setCountryDropdownOpen((v) => !v)}
              style={{
                padding: '7px 12px',
                fontSize: 12.5,
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontWeight: 500,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                minWidth: 190,
                justifyContent: 'space-between',
              }}
            >
              <span>
                {selectedCountry === 'MY_CONTACTS'
                  ? "My contacts' countries"
                  : selectedCountry === 'ALL'
                    ? 'All Countries'
                    : getFestivalCountryLabel(selectedCountry)}
              </span>
              <span style={{ fontSize: 10, color: '#64748b' }}>▾</span>
            </button>
            {countryDropdownOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  marginTop: 4,
                  width: 240,
                  background: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  boxShadow: '0 10px 25px rgba(15,23,42,0.12)',
                  zIndex: 40,
                  padding: 8,
                }}
              >
                <input
                  type="text"
                  autoFocus
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country..."
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '6px 8px',
                    fontSize: 12,
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    marginBottom: 6,
                  }}
                />
                <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {[
                    { value: 'MY_CONTACTS', label: "My contacts' countries" },
                    ...countries.map((c) => ({
                      value: c,
                      label: c === 'ALL' ? 'All Countries' : getFestivalCountryLabel(c),
                    })),
                  ]
                    .filter((opt) => {
                      const q = countrySearch.trim().toLowerCase();
                      if (!q) return true;
                      return opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q);
                    })
                    .map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSelectedCountry(opt.value);
                          if (opt.value === 'Hindu Festivals') setCurrentYear(2027);
                          setSelectedDateKey(null);
                          setSelectedFestival(null);
                          setUpcomingLimit(12);
                          setCountryDropdownOpen(false);
                          setCountrySearch('');
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '6px 8px',
                          fontSize: 12,
                          border: 'none',
                          borderRadius: 5,
                          cursor: 'pointer',
                          background: selectedCountry === opt.value ? '#eff6ff' : 'transparent',
                          color: selectedCountry === opt.value ? '#1d4ed8' : '#334155',
                          fontWeight: selectedCountry === opt.value ? 600 : 400,
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          <select aria-label="Filter festival status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} style={{ padding: '7px 10px', fontSize: 12.5, borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 500 }}>
            <option value="ALL">All statuses</option><option value="VERIFIED">Verified</option><option value="DRAFT">Draft</option>
          </select>

          <select
            value={currentYear}
            onChange={(e) => {
              setCurrentYear(Number(e.target.value));
              setSelectedDateKey(null);
              setSelectedFestival(null);
            }}
            style={{ padding: '7px 10px', fontSize: 12.5, borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 500 }}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <div style={{ display: 'flex', border: '1px solid #cbd5e1', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              style={{
                padding: '7px 12px',
                fontSize: 12,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: viewMode === 'calendar' ? '#0f172a' : '#fff',
                color: viewMode === 'calendar' ? '#fff' : '#475569',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <CalendarIcon size={13} /> Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              style={{
                padding: '7px 12px',
                fontSize: 12,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: viewMode === 'list' ? '#0f172a' : '#fff',
                color: viewMode === 'list' ? '#fff' : '#475569',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <List size={13} /> List
            </button>
          </div>
          {canWrite && selectedCountryCode && selectedCountry !== 'ALL' && (
            <button type="button" disabled={isSyncing} onClick={async () => {
              if (!window.confirm(`Sync festivals for ${selectedCountry} in ${currentYear}?`)) return;
              setIsSyncing(true);
              try { await api.syncFestivals(selectedCountryCode, currentYear); setRefreshTick((t) => t + 1); if (onRefresh) await onRefresh(); onToast?.('success', 'Festival sync completed.'); }
              catch (error) { onToast?.('error', error instanceof Error ? error.message : 'Festival sync failed.'); }
              finally { setIsSyncing(false); }
            }} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 12, fontWeight: 600 }}>
              {isSyncing ? 'Syncing…' : 'Sync country'}
            </button>)}
          {canWrite && <button
            disabled={!canWrite}
            type="button"
            onClick={() => {
              if (!selectedDateKey) {
                const now = new Date();
                setSelectedDateKey(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
              }
              setShowCustomForm(true);
            }}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: 'none',
              background: '#0c4ae2',
              color: '#fff',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            + Add Event
          </button>}
          <button
            type="button"
            disabled={isRefreshing}
            onClick={async () => {
              setIsRefreshing(true);
              try {
                setRefreshTick((t) => t + 1);
                if (onRefresh) await onRefresh();
              } finally {
                setIsRefreshing(false);
              }
            }}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#fff',
              color: '#334155',
              fontSize: 12,
              fontWeight: 600,
              cursor: isRefreshing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {(countryLoadError || libraryError || isLibraryLoading) && (
        <div
          role={countryLoadError || libraryError ? 'alert' : 'status'}
          aria-live="polite"
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            background: countryLoadError || libraryError ? '#fef2f2' : '#eff6ff',
            color: countryLoadError || libraryError ? '#b91c1c' : '#1d4ed8',
            fontSize: 12.5,
          }}
        >
          {countryLoadError && `Supported countries could not be loaded: ${countryLoadError} Use Refresh to retry.`}
          {!countryLoadError && libraryError && `Festival data could not be loaded: ${libraryError}`}
          {!countryLoadError && !libraryError && 'Loading festival data...'}
        </div>
      )}

      {/* Main Responsive Workspace: Calendar + Selected Date Panel */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, alignItems: 'start' }}>
        {/* Primary Calendar / List Card */}
        <div
          style={{
            gridColumn: 'span 2',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: 20,
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          {/* Legend */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, fontSize: 11.5, color: '#475569', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid #f1f5f9' }}>
            {Object.entries(CATEGORY_COLORS).map(([cat, style]) => (
              <span key={cat} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: style.dot, display: 'inline-block' }} />
                {getFestivalCategoryLabel(cat)}
              </span>
            ))}
            <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 12, fontSize: 11, color: '#64748b' }}>
              <span>Solid border = <strong>VERIFIED</strong></span>
              <span>Dashed border = <strong>DRAFT</strong></span>
            </span>
          </div>

          {viewMode === 'calendar' ? (
            <div>
              <style>{`
                .fc-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; }
                .fc-cell { width: 100%; min-height: 104px; padding: 10px; border-radius: 12px; transition: transform 0.15s ease, box-shadow 0.15s ease; }
                .fc-cell-festival:hover { transform: translateY(-2px); box-shadow: 0 6px 14px rgba(15, 23, 42, 0.08); }
                @media (max-width: 1024px) {
                  .fc-grid { gap: 7px; }
                  .fc-cell { min-height: 84px; padding: 8px; }
                }
                @media (max-width: 640px) {
                  .fc-grid { gap: 4px; }
                  .fc-cell { min-height: 64px; padding: 5px; border-radius: 8px; }
                  .fc-chip { font-size: 9px !important; padding: 1px 3px !important; }
                }
              `}</style>

              {/* Month Navigation */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}
                  >
                    <ChevronLeft size={15} /> Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const t = new Date();
                      setCurrentYear(t.getFullYear());
                      setCurrentMonth(t.getMonth());
                      setSelectedDateKey(toDateKey(t));
                      setSelectedFestival(null);
                    }}
                    style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#0f172a' }}
                  >
                    Today
                  </button>
                </div>

                <span style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>{monthLabel}</span>

                <button
                  type="button"
                  onClick={handleNextMonth}
                  style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="fc-grid" style={{ marginBottom: 8, textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} style={{ padding: '4px 0' }}>{d}</div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="fc-grid">
                {monthDays.map((cell, idx) => {
                  if (!cell.day || !cell.dateKey) {
                    return <div key={`empty-${idx}`} className="fc-cell" style={{ background: 'transparent' }} />;
                  }

                  const dayFestivals = festivalsByDate[cell.dateKey] || [];
                  const hasFestivals = dayFestivals.length > 0;
                  const primary = hasFestivals ? dayFestivals[0] : null;
                  const catStyle = primary ? getCategoryStyle(primary.category) : null;
                  const isVerified = primary ? primary.status === 'VERIFIED' : false;
                  const isApproved = primary ? Boolean(primary.isApproved) : false;
                  const isSelected = selectedDateKey === cell.dateKey;
                  const tooltipText = hasFestivals
                    ? dayFestivals.map((f) => `${f.festivalName} (${getFestivalCategoryLabel(f.category)})`).join(' • ')
                    : undefined;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      title={tooltipText}
                      className={`fc-cell ${hasFestivals ? 'fc-cell-festival' : ''}`}
                      onClick={() => {
                        setSelectedDateKey(cell.dateKey);
                        setSelectedFestival(hasFestivals ? dayFestivals[0] : null);
                        setShowCustomForm(!hasFestivals);
                        setCustomName('');
                      }}
                      style={{
                        textAlign: 'left',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        background: hasFestivals && catStyle ? catStyle.bg : '#ffffff',
                        border: hasFestivals && catStyle
                          ? `${isSelected ? '2px' : '1px'} ${isVerified ? 'solid' : 'dashed'} ${isSelected ? '#0f172a' : catStyle.border}`
                          : isSelected
                            ? '2px solid #0f172a'
                            : '1px solid #e2e8f0',
                        boxShadow: isSelected ? '0 0 0 3px rgba(15, 23, 42, 0.12)' : 'none',
                        cursor: 'pointer',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: 13.5, fontWeight: hasFestivals ? 800 : 600, color: hasFestivals && catStyle ? catStyle.text : '#334155' }}>
                          {cell.day}
                        </span>
                        {hasFestivals && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                            {isApproved && (
                              <span title="Approved" style={{ fontSize: 9, fontWeight: 800, color: '#059669', background: '#d1fae5', padding: '1px 4px', borderRadius: 4 }}>
                                ✓
                              </span>
                            )}
                            {dayFestivals.slice(0, 3).map((f, i) => (
                              <span
                                key={`dot-${i}`}
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: '50%',
                                  background: getCategoryStyle(f.category).dot,
                                }}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      {hasFestivals && (() => {
                        const uniqueMap = new Map<string, { item: typeof dayFestivals[0]; count: number }>();
                        dayFestivals.forEach((item) => {
                          const key = (item.festivalName || '').trim().toLowerCase();
                          const existing = uniqueMap.get(key);
                          if (existing) existing.count += 1;
                          else uniqueMap.set(key, { item, count: 1 });
                        });
                        const uniqueList = Array.from(uniqueMap.values());
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 6, width: '100%' }}>
                            {uniqueList.slice(0, 2).map(({ item: f, count }, i) => {
                              const cs = getCategoryStyle(f.category);
                              return (
                                <div
                                  key={`${f.festivalName}-${i}`}
                                  title={`${f.festivalName}${count > 1 ? ` (${count})` : ''}`}
                                  className="fc-chip"
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    color: cs.text,
                                    background: cs.pillBg,
                                    padding: '2px 6px',
                                    borderRadius: 5,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {f.festivalName}{count > 1 ? ` (${count})` : ''}
                                </div>
                              );
                            })}
                            {uniqueList.length > 2 && (
                              <span style={{ fontSize: 10, fontWeight: 700, color: '#475569' }}>
                                +{uniqueList.length - 2} more
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* List View */
            <div style={{ maxHeight: 460, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredFestivals.length === 0 ? (
                <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>No festivals found for the selected filters.</p>
              ) : (
                filteredFestivals.map((f, idx) => {
                  const catStyle = getCategoryStyle(f.category);
                  const status = getFestivalStatus(f);
                  return (
                    <div
                      key={`${f.festivalName}-${idx}`}
                      onClick={() => {
                        setSelectedDateKey(toDateKey(f.startDate));
                        setSelectedFestival(f);
                        setShowCustomForm(false);
                      }}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 10,
                        background: catStyle.bg,
                        border: `1px ${status === 'VERIFIED' ? 'solid' : 'dashed'} ${catStyle.border}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>{f.festivalName}</div>
                        <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                          {getFestivalCountryLabel(f.country)} • {toDateKey(f.startDate)}
                          {f.endDate && toDateKey(f.endDate) !== toDateKey(f.startDate) ? ` → ${toDateKey(f.endDate)}` : ''}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 700, color: catStyle.text }}>{status}</span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Secondary Panel: Selected Date Experience */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: 20,
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <h3 style={{ margin: '0 0 12px 0', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
            {selectedDateKey ? `Selected Date: ${selectedDateKey}` : 'Select a Date'}
          </h3>

          {!selectedDateKey ? (
            <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.5, margin: 0 }}>
              Click any highlighted festival date to inspect details and launch the SNS Workbench, or click any normal date to create a custom occasion.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {dateFestivals.length > 0 ? (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {dateFestivals.map((f, idx) => {
                      const active = selectedFestival?.festivalName === f.festivalName && selectedFestival?.country === f.country;
                      const cs = getCategoryStyle(f.category);
                      return (
                        <button
                          key={`${f.festivalName}-${idx}`}
                          type="button"
                          onClick={() => setSelectedFestival(f)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            background: active ? '#0f172a' : cs.bg,
                            color: active ? '#fff' : cs.text,
                            border: `1px solid ${active ? '#0f172a' : cs.border}`,
                          }}
                        >
                          {f.festivalName}
                        </button>
                      );
                    })}
                  </div>

                  {selectedFestival && (
                    <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{selectedFestival.festivalName}</span>
                        <span style={{ fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, color: getFestivalStatus(selectedFestival) === 'VERIFIED' ? '#059669' : '#d97706' }}>
                          {getFestivalStatus(selectedFestival) === 'VERIFIED' ? <CheckCircle2 size={13} /> : <Clock size={13} />}
                          {getFestivalStatus(selectedFestival)}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12, color: '#475569' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Globe2 size={13} /> {getFestivalCountryLabel(selectedFestival.country)}
                        </span>
                        {(selectedFestival.state || selectedFestival.city) && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <MapPin size={13} /> {[selectedFestival.city, selectedFestival.state].filter(Boolean).join(', ')}
                          </span>
                        )}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Users size={13} /> {eligibleLoading ? 'Loading eligible contacts…' : eligibleCount == null ? '— eligible contacts' : `${eligibleCount} eligible contacts`}
                        </span>
                        {eligibleError && <span role="alert" style={{ color: '#b91c1c' }}>{eligibleError}</span>}
                        <span>{daysUntil(selectedFestival) >= 0 ? `${daysUntil(selectedFestival)} days until` : `${Math.abs(daysUntil(selectedFestival))} days ago`}</span>
                      </div>

                      {selectedFestival.description && (
                        <p style={{ margin: 0, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                          {selectedFestival.description}
                        </p>
                      )}

                      {canWrite && <button
                        type="button"
                        onClick={() => onGenerateWithWorkbench(selectedFestival)}
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: 8,
                          border: 'none',
                          background: 'linear-gradient(135deg, #0c4ae2 0%, #2563eb 100%)',
                          color: '#fff',
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        }}
                      >
                        <Sparkles size={15} /> Generate with SNS Workbench
                      </button>}
                      {canWrite && selectedFestival._id && /^[0-9a-fA-F]{24}$/.test(String(selectedFestival._id)) && (
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                          <button
                            type="button"
                            disabled={isSavingEvent}
                            onClick={() => {
                              setEditingFestivalId(String(selectedFestival._id));
                              setCustomName(selectedFestival.festivalName || '');
                              setCustomCountry(selectedFestival.country || '');
                              setCustomCategory(selectedFestival.category || '');
                              if (selectedFestival.startDate) {
                                setSelectedDateKey(String(selectedFestival.startDate).slice(0, 10));
                              }
                              setCustomTime((selectedFestival as any).eventTime || '');
                              setCustomVenue((selectedFestival as any).venueOrLink || '');
                              setShowCustomForm(true);
                            }}
                            style={{
                              flex: 1,
                              padding: '8px 14px',
                              borderRadius: 8,
                              border: '1px solid #cbd5e1',
                              background: '#fff',
                              color: '#334155',
                              fontSize: 12.5,
                              fontWeight: 600,
                              cursor: isSavingEvent ? 'not-allowed' : 'pointer',
                            }}
                          >
                            Edit Event
                          </button>
                          <button
                            type="button"
                            disabled={isSavingEvent || isDeletingEvent}
                            onClick={async () => {
                              if (!window.confirm(`Delete ${selectedFestival.festivalName}?`)) return;
                              setIsDeletingEvent(true);
                              try {
                                if (selectedFestival._id) await api.deleteFestival(selectedFestival._id);
                                setSelectedFestival(null);
                                if (onRefresh) await onRefresh();
                                onToast?.('success', 'Festival deleted.');
                              } catch (err) {
                                onToast?.('error', err instanceof Error ? err.message : 'Failed to delete festival.');
                              } finally { setIsDeletingEvent(false); }
                            }}
                            style={{
                              flex: 1,
                              padding: '8px 14px',
                              borderRadius: 8,
                              border: '1px solid #fecaca',
                              background: '#fff',
                              color: '#dc2626',
                              fontSize: 12.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {isDeletingEvent ? 'Deleting…' : 'Delete Event'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px dashed #cbd5e1' }}>
                  <p style={{ margin: '0 0 10px 0', fontSize: 12.5, color: '#64748b' }}>
                    No festival scheduled on {selectedDateKey}.
                  </p>
                  {canWrite && !showCustomForm && (
                    <button
                      type="button"
                      onClick={() => setShowCustomForm(true)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: 8,
                        border: '1px solid #0f172a',
                        background: '#fff',
                        color: '#0f172a',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <PlusCircle size={14} /> Create Custom Occasion
                    </button>
                  )}
                </div>
              )}

              {canWrite && showCustomForm && (
                <div style={{ padding: 14, borderRadius: 10, background: '#fff', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
                    {editingFestivalId ? 'Edit Event' : `Custom Occasion (${selectedDateKey})`}
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                      Event / Occasion Name
                    </label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="e.g. Client Appreciation Day"
                      style={{ width: '100%', padding: '8px 10px', fontSize: 12.5, borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                        Date
                      </label>
                      <input
                        type="date"
                        aria-label="Event date"
                        value={selectedDateKey || ''}
                        onChange={(e) => setSelectedDateKey(e.target.value)}
                        onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch {} }}
                        style={{ width: '100%', padding: '8px 10px', fontSize: 12.5, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', boxSizing: 'border-box', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                        Time
                      </label>
                      <input
                        type="time"
                        aria-label="Event time"
                        value={customTime}
                        onChange={(e) => setCustomTime(e.target.value)}
                        onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch {} }}
                        style={{ width: '100%', padding: '8px 10px', fontSize: 12.5, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', boxSizing: 'border-box', cursor: 'pointer' }}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div style={{ position: 'relative' }}>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                        Country
                      </label>
                      <button
                        type="button"
                        onClick={() => setCustomCountryOpen((v) => !v)}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          fontSize: 12.5,
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          color: customCountry ? '#0f172a' : '#64748b',
                        }}
                      >
                        <span>{customCountry ? getFestivalCountryLabel(customCountry) : 'Select Country...'}</span>
                        <span style={{ fontSize: 10, color: '#64748b' }}>▾</span>
                      </button>
                      {customCountryOpen && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            marginTop: 4,
                            width: '100%',
                            minWidth: 220,
                            background: '#fff',
                            border: '1px solid #cbd5e1',
                            borderRadius: 8,
                            boxShadow: '0 10px 25px rgba(15,23,42,0.12)',
                            zIndex: 40,
                            padding: 8,
                          }}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={customCountrySearch}
                            onChange={(e) => setCustomCountrySearch(e.target.value)}
                            placeholder="Search country..."
                            style={{
                              width: '100%',
                              boxSizing: 'border-box',
                              padding: '6px 8px',
                              fontSize: 12,
                              border: '1px solid #cbd5e1',
                              borderRadius: 6,
                              marginBottom: 6,
                            }}
                          />
                          <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {countries
                              .filter((country) => country !== 'ALL')
                              .filter((country) => {
                                const q = customCountrySearch.trim().toLowerCase();
                                if (!q) return true;
                                return (
                                  getFestivalCountryLabel(country).toLowerCase().includes(q) ||
                                  country.toLowerCase().includes(q)
                                );
                              })
                              .map((country) => (
                                <button
                                  key={country}
                                  type="button"
                                  onClick={() => {
                                    setCustomCountry(country);
                                    setCustomCountryOpen(false);
                                    setCustomCountrySearch('');
                                  }}
                                  style={{
                                    textAlign: 'left',
                                    padding: '6px 8px',
                                    fontSize: 12,
                                    border: 'none',
                                    borderRadius: 5,
                                    cursor: 'pointer',
                                    background: customCountry === country ? '#eff6ff' : 'transparent',
                                    color: customCountry === country ? '#1d4ed8' : '#334155',
                                    fontWeight: customCountry === country ? 600 : 400,
                                  }}
                                >
                                  {getFestivalCountryLabel(country)}
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                        Category
                      </label>
                      <select
                        value={customCategory}
                        onChange={(e) => setCustomCategory(e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', fontSize: 12.5, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', boxSizing: 'border-box' }}
                      >
                        <option value="">Select Category...</option>
                        <option value="Cultural">Cultural</option>
                        <option value="National">National</option>
                        <option value="Religious">Religious</option>
                        <option value="Global">Internal</option>
                        <option value="Event">Event</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                      Venue or Meeting Link
                    </label>
                    <input
                      type="text"
                      aria-label="Venue or meeting link"
                      placeholder="e.g. Zoom / Google Meet link or Main Conference Hall"
                      value={customVenue}
                      onChange={(e) => setCustomVenue(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', fontSize: 12.5, borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      disabled={!customName.trim() || isSavingEvent}
                      onClick={async () => {
                        if (!customName.trim() || !selectedDateKey) return;
                        setIsSavingEvent(true);
                        setEventError('');
                        try {
                          const payload = {
                            festivalName: customName.trim(),
                            country: customCountry.trim() || 'Global',
                            category: customCategory,
                            startDate: selectedDateKey,
                            endDate: selectedDateKey,
                            year: Number(selectedDateKey.slice(0, 4)),
                            status: 'VERIFIED',
                          };
                          if (editingFestivalId) {
                            await api.updateFestival(editingFestivalId, payload);
                            setEditingFestivalId(null);
                            onToast?.('success', 'Festival event updated.');
                          } else {
                            await api.createFestival(payload);
                            onToast?.('success', 'Festival event saved.');
                          }
                          setCustomName('');
                          setCustomTime('');
                          setCustomVenue('');
                          setShowCustomForm(false);
                          if (onRefresh) await onRefresh();
                        } catch (err: any) {
                          setEventError(err?.message || 'Failed to save event.');
                          onToast?.('error', err?.message || 'Failed to save event.');
                        } finally {
                          setIsSavingEvent(false);
                        }
                      }}
                      style={{
                        flex: 1,
                        padding: '9px 12px',
                        borderRadius: 8,
                        border: 'none',
                        background: customName.trim() && !isSavingEvent ? '#0c4ae2' : '#94a3b8',
                        color: '#fff',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: customName.trim() && !isSavingEvent ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {isSavingEvent ? (editingFestivalId ? 'Updating...' : 'Saving...') : (editingFestivalId ? 'Update Event' : 'Save Event')}
                    </button>
                    <button
                      type="button"
                      disabled={!customName.trim()}
                      onClick={() => {
                        if (!customName.trim()) return;
                        onGenerateWithWorkbench({
                          festivalName: customName.trim(),
                          country: customCountry.trim() || 'Global',
                          category: customCategory,
                          startDate: selectedDateKey,
                          endDate: selectedDateKey,
                          status: 'DRAFT',
                          ...(customTime.trim() ? { eventTime: customTime.trim() } : {}),
                          ...(customVenue.trim() ? { venueOrLink: customVenue.trim() } : {}),
                        } as FestivalRecord);
                      }}
                      style={{
                        flex: 1,
                        padding: '9px 12px',
                        borderRadius: 8,
                        border: 'none',
                        background: customName.trim() ? '#0f172a' : '#94a3b8',
                        color: '#fff',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: customName.trim() ? 'pointer' : 'not-allowed',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <Sparkles size={14} /> Generate Wishes
                    </button>
                  </div>
                  {eventError && (
                    <div style={{ color: '#dc2626', fontSize: 12, marginTop: 6 }}>{eventError}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Festivals Cards Section */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: 20,
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
            Upcoming Festivals
          </h3>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            {monthLabel} · {upcomingFestivals.length} {upcomingFestivals.length === 1 ? 'festival' : 'festivals'}
          </span>
        </div>

        {upcomingFestivals.length === 0 ? (
          <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
            <span>No festivals match the current filters for this month.</span>
            <button
              type="button"
              onClick={() => {
                if (currentMonth === 11) {
                  setCurrentMonth(0);
                  setCurrentYear((y) => y + 1);
                } else {
                  setCurrentMonth((m) => m + 1);
                }
              }}
              style={{
                marginLeft: 10,
                background: 'none',
                border: 'none',
                color: '#2563eb',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              View next month →
            </button>
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14, maxHeight: 560, overflowY: 'auto', paddingRight: 4 }}>
            {upcomingFestivals.slice(0, upcomingLimit).map((f, idx) => {
              const cs = getCategoryStyle(f.category);
              const status = getFestivalStatus(f);
              return (
                <div
                  key={`${f.festivalName}-${idx}`}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: '#fff',
                    border: `1px ${status === 'VERIFIED' ? 'solid' : 'dashed'} ${cs.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: cs.pillBg, color: cs.text }}>
                        {getFestivalCategoryLabel(f.category)}
                      </span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: status === 'VERIFIED' ? '#059669' : '#d97706' }}>
                        {status}
                      </span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{f.festivalName}</div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                      {toDateKey(f.startDate)} • {getFestivalCountryLabel(f.country)}
                    </div>
                    <div style={{ display: 'inline-flex', marginTop: 7, padding: '3px 8px', borderRadius: 999, background: daysUntil(f) >= 0 ? '#eff6ff' : '#f1f5f9', color: '#1d4ed8', fontSize: 11, fontWeight: 700 }}>{daysUntil(f) >= 0 ? `${daysUntil(f)} days until` : `${Math.abs(daysUntil(f))} days ago`}</div>
                    <div style={{ fontSize: 11.5, color: '#475569', marginTop: 4 }}>
                      Select this festival to load its eligible contact count.
                    </div>
                  </div>

                  {canWrite && <button
                    type="button"
                    onClick={() => onGenerateWithWorkbench(f)}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 7,
                      border: 'none',
                      background: '#0f172a',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <Sparkles size={13} /> Generate with SNS Workbench
                  </button>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
