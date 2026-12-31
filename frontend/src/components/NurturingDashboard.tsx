'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import {
  api,
  BrevoTemplate,
  ContactRecord,
  GeneratedCopy,
  QueueJob,
  Role,
  setAuthToken,
} from '@/lib/api';
import SignInPage from './SignInPage';
import SidebarNav, { PageKey } from './SidebarNav';
import FestivalCalendar from './FestivalCalendar';
import CommandCentreDashboard from './CommandCentreDashboard';
import CampaignsPage from './CampaignsPage';
import TemplatesPage from './TemplatesPage';
import { downloadCSV, Pagination } from './uiStates';
import SettingsAdministration from './SettingsAdministration';
import CompetitorIntelligenceWorkspace, { SciTab } from './CompetitorIntelligenceWorkspace';
import { Menu, User } from 'lucide-react';

type EmailImagePlacement =
  | 'before_greeting'
  | 'after_intro'
  | 'after_body2'
  | 'after_body3'
  | 'before_headline'
  | 'before_pillars'
  | 'after_pillars'
  | 'before_cta'
  | 'after_cta_body'
  | 'after_cta_button'
  | 'before_closing'
  | 'after_closing';

interface EmailImageItem {
  id: string;
  url: string;
  placement: EmailImagePlacement;
  widthPct?: number;
  align?: 'left' | 'center' | 'right';
}

const IMAGE_PLACEMENT_OPTIONS: Array<{ value: EmailImagePlacement; label: string }> = [
  { value: 'before_greeting', label: 'Section 1 — Top (Before Greeting)' },
  { value: 'after_intro', label: 'Section 1 — After Paragraph 1' },
  { value: 'after_body2', label: 'Section 1 — After Paragraph 2' },
  { value: 'after_body3', label: 'Section 1 — After Paragraph 3 (Before Signature)' },
  { value: 'before_headline', label: 'Section 2 — Top (Before Heading)' },
  { value: 'before_pillars', label: 'Section 2 — Before Strategic Pillars' },
  { value: 'after_pillars', label: 'Section 2 — After Strategic Pillars' },
  { value: 'before_cta', label: 'Section 3 — Top (Before Whitepaper Section)' },
  { value: 'after_cta_body', label: 'Section 3 — Between Whitepaper Text & Button' },
  { value: 'after_cta_button', label: 'Section 3 — After Whitepaper Button' },
  { value: 'before_closing', label: 'Section 4 — Before Fourth Section Text' },
  { value: 'after_closing', label: 'Section 4 — After Fourth Section Tagline' },
];

const PAGE_TITLES: Record<PageKey, string> = {
  dashboard: 'Campaign Dashboard',
  studio: 'Newsletter',
  campaigns: 'Campaigns',
  templates: 'Drafts',
  approvals: 'Email Analytics',
  calendar: 'Festival Calendar',
  occasion: 'Festival Wishes',
  audience: 'Contacts',
  'campaign-detail': 'Campaign Reports & Analytics',
  unsubscribe: 'Unsubscribe Management & Global Suppression',
  'saved-templates': 'Templates',
  settings: 'Settings, Profile & User Management',
  'sci-dashboard': 'Competitor Intelligence — Dashboard',
  'sci-analyses': 'Competitor Intelligence — Analyses',
  'sci-reports': 'Competitor Intelligence — Reports',
  'sci-settings': 'Competitor Intelligence — Settings',
};

function getClickedLinks(job: QueueJob): string[] {
  return Array.from(
    new Set(
      (job.events || [])
        .filter((event) => (event.type === 'click' || event.type === 'unique_clicked') && event.link)
        .map((event) => event.link!.trim())
        .filter(Boolean)
    )
  );
}

export default function NurturingDashboard({ kpiPreview = false }: { kpiPreview?: boolean } = {}) {
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<{ ok: boolean; mongo: boolean } | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // RBAC Auth State
  const [user, setUser] = useState<{ email: string; role: Role; name?: string } | null>(null);

  // Studio / Occasion State
  const [brief, setBrief] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [company, setCompany] = useState('');
  const [designation, setDesignation] = useState('');
  const [templates, setTemplates] = useState<BrevoTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [alternateSubject, setAlternateSubject] = useState('');
  const [dispatchPreflightMode, setDispatchPreflightMode] = useState<'newsletter' | 'occasion' | null>(null);
  const [generated, setGenerated] = useState<GeneratedCopy | null>({
    header_title: '',
    header_subtitle: '',
    subject: '',
    headline: '',
    hero_body_1: '',
    hero_body_2: '',
    pillars: [],
    content_source: 'user_draft',
  });
  const [telemetryTab, setTelemetryTab] = useState<'json' | 'html'>('json');
  const [recipientMode, setRecipientMode] = useState<'single' | 'multiple'>('single');
  const [selectedBatchEmails, setSelectedBatchEmails] = useState<string[]>([]);
  const [batchSearch, setBatchSearch] = useState('');
  const [batchCountryFilter, setBatchCountryFilter] = useState('');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [images, setImages] = useState<EmailImageItem[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newImagePlacement, setNewImagePlacement] = useState<EmailImagePlacement>('after_intro');
  const [scheduledAt, setScheduledAt] = useState('');
  const [ctaText, setCtaText] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [greeting, setGreeting] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);

  // Intel State
  const [intelQuery, setIntelQuery] = useState('');
  const [intelDepth, setIntelDepth] = useState<'basic' | 'advanced'>('basic');
  const [intelRange, setIntelRange] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [intelResult, setIntelResult] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);

  // Contacts & Queue State
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [newContact, setNewContact] = useState({ name: '', email: '', company: '', role: '', location: '', sector: '', phone: '', city: '', state: '', country: '', website: '', status: 'Opted In' });
  const [editingContact, setEditingContact] = useState<{ name: string; email: string; company: string; role: string; location: string; sector: string; phone: string; city: string; state: string; country: string; website: string; status: string } | null>(null);
  const [showAddContactModal, setShowAddContactModal] = useState(false);
  const [showSheetsSyncModal, setShowSheetsSyncModal] = useState(false);
  const [sheetUrl, setSheetUrl] = useState(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem('sns_sheet_url') || '' : ''
  );
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (sheetUrl) window.localStorage.setItem('sns_sheet_url', sheetUrl);
      else window.localStorage.removeItem('sns_sheet_url');
    }
  }, [sheetUrl]);
  useEffect(() => {
    const trimmed = sheetUrl.trim();
    if (!trimmed) return;
    const id = window.setInterval(async () => {
      try {
        await api.syncSheets(trimmed);
        await loadProtectedData();
      } catch {
        // Silent background auto-sync; manual Re-sync Sheets surfaces errors
      }
    }, 60 * 1000);
    return () => window.clearInterval(id);
  }, [sheetUrl]);
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleName, setScheduleName] = useState('');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const [scheduleTimezone, setScheduleTimezone] = useState(() =>
    typeof window !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC'
  );
  const [scheduleError, setScheduleError] = useState('');
  const [isScheduling, setIsScheduling] = useState(false);
  const [testDispatching, setTestDispatching] = useState(false);
  const [queueJobs, setQueueJobs] = useState<QueueJob[]>([]);
  const [queueLoaded, setQueueLoaded] = useState(false);
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [newUserForm, setNewUserForm] = useState<{ name: string; email: string; password: string; role: Role }>({
    name: '',
    email: '',
    password: '',
    role: 'user',
  });
  const [overview, setOverview] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [analyticsDays, setAnalyticsDays] = useState<number>(30);
  const [festivals, setFestivals] = useState<any[]>([]);
  const [selectedFestivalId, setSelectedFestivalId] = useState<string>('');
  const [festivalLanguage, setFestivalLanguage] = useState<string>('English');
  const [eligibleContacts, setEligibleContacts] = useState<ContactRecord[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [contactFilter, setContactFilter] = useState<'all' | 'active' | 'suppressed' | 'not-opted-in'>('all');
  const [contactSort, setContactSort] = useState<'name' | 'company' | 'email'>('name');
  const [contactPage, setContactPage] = useState(1);
  const [unmaskedContactIds, setUnmaskedContactIds] = useState<Record<string, boolean>>({});
  const [showImportExportMenu, setShowImportExportMenu] = useState(false);
  const [openContactMenuId, setOpenContactMenuId] = useState<string | null>(null);
  const [selectedContactEmails, setSelectedContactEmails] = useState<string[]>([]);
  const [hoveredContactRow, setHoveredContactRow] = useState<string | null>(null);
  const [selectedContact, setSelectedContact] = useState<ContactRecord | null>(null);
  const [deletingContactEmail, setDeletingContactEmail] = useState<string | null>(null);
  const [unsubscribeSearch, setUnsubscribeSearch] = useState('');
  const [unsubscribePage, setUnsubscribePage] = useState(1);
  const suppressedContacts = contacts.filter((c) => c.suppressed || !c.optIn);

  const filteredContacts = React.useMemo(() => {
    const query = contactSearch.trim().toLowerCase();
    const duplicateCounts = contacts.reduce<Record<string, number>>((counts, contact) => {
      const email = contact.email.toLowerCase(); counts[email] = (counts[email] || 0) + 1; return counts;
    }, {});
    return contacts.filter((contact) => {
      const matchesQuery = !query || [contact.name, contact.email, contact.company, contact.sector, contact.location].some((value) => (value || '').toLowerCase().includes(query));
      const matchesFilter = contactFilter === 'all' || (contactFilter === 'active' && !contact.suppressed && contact.optIn !== false) || (contactFilter === 'suppressed' && contact.suppressed) || (contactFilter === 'not-opted-in' && contact.optIn === false);
      return matchesQuery && matchesFilter;
    }).map((contact) => ({ ...contact, __duplicate: duplicateCounts[contact.email.toLowerCase()] > 1 }))
      .sort((a, b) => String(a[contactSort] || '').localeCompare(String(b[contactSort] || '')));
  }, [contacts, contactSearch, contactFilter, contactSort]);
  const safeContactPage = Math.min(contactPage, Math.max(1, Math.ceil(filteredContacts.length / 25)));
  const visibleContacts = filteredContacts.slice((safeContactPage - 1) * 25, safeContactPage * 25);
  const filteredUnsubscribes = suppressedContacts.filter((contact) => !unsubscribeSearch.trim() || [contact.name, contact.email, contact.company].some((value) => (value || '').toLowerCase().includes(unsubscribeSearch.trim().toLowerCase())));
  const safeUnsubscribePage = Math.min(unsubscribePage, Math.max(1, Math.ceil(filteredUnsubscribes.length / 25)));
  const visibleUnsubscribes = filteredUnsubscribes.slice((safeUnsubscribePage - 1) * 25, safeUnsubscribePage * 25);

  const canWrite = user?.role === 'super_admin' || user?.role === 'admin' || user?.role === 'user';

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const selectedPreflightRecipients = recipientMode === 'multiple'
    ? contacts.filter((contact) => selectedBatchEmails.includes(contact.email))
    : contacts.filter((contact) => contact.email.toLowerCase() === recipientEmail.trim().toLowerCase());
  const localPreflightChecks = [
    { label: 'At least one recipient is selected', pass: selectedPreflightRecipients.length > 0 && (recipientMode !== 'single' || Boolean(recipientEmail.trim())) },
    { label: 'All selected recipients are opted in and not suppressed', pass: selectedPreflightRecipients.length > 0 && selectedPreflightRecipients.every((contact) => contact.optIn !== false && !contact.suppressed) },
    { label: 'Email subject is not empty', pass: Boolean((alternateSubject.trim() || generated?.subject || '').trim()) },
    { label: 'CTA URL uses HTTPS when provided', pass: !ctaUrl.trim() || (() => { try { return new URL(ctaUrl).protocol === 'https:'; } catch { return false; } })() },
    { label: 'Image URLs use HTTPS or data URLs', pass: images.every((image) => !image.url || image.url.startsWith('data:') || (() => { try { return new URL(image.url).protocol === 'https:'; } catch { return false; } })()) },
  ];
  const plannedScheduleDate = scheduleDate && scheduleTime ? new Date(`${scheduleDate}T${scheduleTime}:00`) : null;
  const schedulePreflightChecks = [
    ...localPreflightChecks.map((check) => check.label === 'Email subject is not empty' ? { ...check, pass: Boolean((scheduleName.trim() || alternateSubject.trim() || generated?.subject || '').trim()) } : check),
    { label: 'Schedule time is in the future', pass: Boolean(plannedScheduleDate && !Number.isNaN(plannedScheduleDate.getTime()) && plannedScheduleDate.getTime() > Date.now()) },
  ];
  const copyForWarnings = [brief, generated?.headline, generated?.hero_body_1, generated?.hero_body_2, ...(generated?.pillars || [])].filter(Boolean).join(' ');
  const generatedNumbersNotInBrief = Array.from(new Set(copyForWarnings.match(/\b\d+(?:\.\d+)?%?\b/g) || [])).filter((number) => !brief.includes(number));
  const clientWarnings = [
    generated?.subject && generated.subject.length > 78 ? 'Subject line is longer than 78 characters.' : '',
    /\b(guarantee|100%|always)\b/i.test(copyForWarnings) ? 'Copy contains an absolute claim; verify it before sending.' : '',
    generatedNumbersNotInBrief.length > 0 ? `Generated copy includes number(s) absent from the brief: ${generatedNumbersNotInBrief.join(', ')}.` : '',
  ].filter(Boolean);

  const loadDashboardMetrics = React.useCallback(async () => {
    const [overviewResult, analyticsResult] = await Promise.allSettled([
      api.getDashboardOverview(),
      api.getDashboardAnalytics(analyticsDays),
    ]);
    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value);
    if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value);
  }, [analyticsDays]);

  const loadProtectedData = async () => {
    try {
      const t = await api.getBrevoTemplates();
      setTemplates(t.templates || []);
    } catch {
      // Brevo key may not be configured
    }
    try {
      const c = await api.getContacts();
      setContacts(c.contacts || []);
    } catch {
      // Ignore if DB not connected
    }
    try {
      const q = await api.getQueue();
      setQueueJobs(q.jobs || []);
      setQueueLoaded(true);
    } catch {
      // Ignore if DB not connected
    }
    await loadDashboardMetrics();
    try {
      const f = await api.getFestivals();
      setFestivals(f.festivals || []);
    } catch {
      // Ignore if DB not connected
    }
  };

  const prevModeRef = React.useRef<'newsletter' | 'occasion'>('newsletter');
  const draftsRef = React.useRef<
    Record<
      'newsletter' | 'occasion',
      {
        brief: string;
        generated: GeneratedCopy | null;
        images: typeof images;
        greeting: string;
        ctaText: string;
        ctaUrl: string;
        recipientName: string;
        recipientEmail: string;
        company: string;
        designation: string;
      }
    >
  >({
    newsletter: {
      brief: '',
      generated: { header_title: '', header_subtitle: '', subject: '', headline: '', hero_body_1: '', hero_body_2: '', pillars: [], content_source: 'user_draft' },
      images: [],
      greeting: '',
      ctaText: '',
      ctaUrl: '',
      recipientName: '',
      recipientEmail: '',
      company: '',
      designation: '',
    },
    occasion: {
      brief: '',
      generated: { header_title: '', header_subtitle: '', subject: '', headline: '', hero_body_1: '', hero_body_2: '', pillars: [], content_source: 'user_draft' },
      images: [],
      greeting: '',
      ctaText: '',
      ctaUrl: '',
      recipientName: '',
      recipientEmail: '',
      company: '',
      designation: '',
    },
  });

  const prevActivePageRef = React.useRef<string>(activePage);
  const latestDraftRef = React.useRef({
    brief,
    generated,
    images,
    greeting,
    ctaText,
    ctaUrl,
    recipientName,
    recipientEmail,
    company,
    designation,
  });
  latestDraftRef.current = {
    brief,
    generated,
    images,
    greeting,
    ctaText,
    ctaUrl,
    recipientName,
    recipientEmail,
    company,
    designation,
  };

  useEffect(() => {
    const prevPage = prevActivePageRef.current;
    prevActivePageRef.current = activePage;
    if (activePage !== 'studio' && activePage !== 'occasion') return;
    const nextMode: 'newsletter' | 'occasion' = activePage === 'occasion' ? 'occasion' : 'newsletter';
    if (prevModeRef.current !== nextMode) {
      if (prevPage === 'studio' || prevPage === 'occasion') {
        draftsRef.current[prevModeRef.current] = { ...latestDraftRef.current };
      }
      const restored = draftsRef.current[nextMode];
      setBrief(restored.brief);
      setGenerated(restored.generated);
      setImages(restored.images);
      setGreeting(restored.greeting);
      setCtaText(restored.ctaText);
      setCtaUrl(restored.ctaUrl);
      setRecipientName(restored.recipientName);
      setRecipientEmail(restored.recipientEmail);
      setCompany(restored.company);
      setDesignation(restored.designation);
      prevModeRef.current = nextMode;
    }
  }, [activePage]);

  const editingDraftIdRef = React.useRef<string | null>(null);
  const loadedDraftSnapshotRef = React.useRef<string | null>(null);
  const autoSavePageRef = React.useRef<string>(activePage);
  const buildHtmlEmailRef = React.useRef<((g: typeof generated) => string) | null>(null);
  useEffect(() => {
    const prev = autoSavePageRef.current;
    autoSavePageRef.current = activePage;
    if ((prev === 'studio' || prev === 'occasion') && prev !== activePage) {
      const leavingMode: 'newsletter' | 'occasion' = prev === 'occasion' ? 'occasion' : 'newsletter';
      const d = latestDraftRef.current;
      if (d.generated?.subject && d.generated?.headline) {
        const gen = d.generated;
        const currentSnap = JSON.stringify({ subject: gen.subject, headline: gen.headline, brief: d.brief || '' });
        if (editingDraftIdRef.current && loadedDraftSnapshotRef.current === currentSnap) {
          return;
        }
        const prevDraftId = editingDraftIdRef.current;
        void (async () => {
          if (prevDraftId) {
            await api.deleteCampaignDraft(prevDraftId).catch(() => {});
            editingDraftIdRef.current = null;
          }
          await api.saveDraft({
            campaignType: leavingMode,
            brief: d.brief || '',
            recipientEmail: d.recipientEmail.trim() || undefined,
            recipientName: d.recipientName.trim() || undefined,
            company: d.company.trim() || undefined,
            subject: gen.subject,
            headline: gen.headline,
            hero_body_1: gen.hero_body_1,
            hero_body_2: gen.hero_body_2,
            pillars: gen.pillars,
            generatedContent: gen as any,
            greeting: d.greeting,
            ctaText: d.ctaText,
            ctaUrl: d.ctaUrl,
            images: d.images,
            htmlEmail: buildHtmlEmailRef.current ? buildHtmlEmailRef.current(gen) : '',
          });
        showToast('success', 'Draft saved automatically.');
        void api.getQueue().then((q) => setQueueJobs(q.jobs || [])).catch(() => { });
        })().catch(() => {});
        draftsRef.current[leavingMode] = {
          brief: '',
          generated: { header_title: '', header_subtitle: '', subject: '', headline: '', hero_body_1: '', hero_body_2: '', pillars: [], content_source: 'user_draft' },
          images: [],
          greeting: '',
          ctaText: '',
          ctaUrl: '',
          recipientName: '',
          recipientEmail: '',
          company: '',
          designation: '',
        };
        setBrief('');
        setGenerated({ header_title: '', header_subtitle: '', subject: '', headline: '', hero_body_1: '', hero_body_2: '', pillars: [], content_source: 'user_draft' });
        setImages([]);
        setGreeting('');
        setCtaText('');
        setCtaUrl('');
        setRecipientName('');
        setRecipientEmail('');
        setCompany('');
        setDesignation('');
      }
    }
  }, [activePage]);

  const loadProtectedDataRef = React.useRef<() => Promise<void>>(async () => { });
  loadProtectedDataRef.current = loadProtectedData;

  useEffect(() => {
    api
      .health()
      .then((h) => setBackendStatus({ ok: true, mongo: h.mongodbConnected }))
      .catch(() => setBackendStatus({ ok: false, mongo: false }));

    const savedToken =
      typeof window !== 'undefined'
        ? localStorage.getItem('sns_auth_token') || sessionStorage.getItem('sns_auth_token')
        : null;

    if (savedToken) {
      setAuthToken(savedToken);
      api
        .me()
        .then((res) => {
          setUser(res.user);
          void loadProtectedDataRef.current();
        })
        .catch(() => {
          setAuthToken(null);
          localStorage.removeItem('sns_auth_token');
          sessionStorage.removeItem('sns_auth_token');
        });
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadDashboardMetrics();
    const timer = window.setInterval(() => void loadDashboardMetrics(), 60_000);
    return () => window.clearInterval(timer);
  }, [user, loadDashboardMetrics]);

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('sns_auth_token');
      sessionStorage.removeItem('sns_auth_token');
    }
  };

  const handleGenerate = async (mode: 'newsletter' | 'occasion') => {
    if (!user || !canWrite) {
      showToast('error', 'Operator or Admin role is required to generate campaigns.');
      return;
    }
    if (brief.trim().length < 3) {
      showToast('error', 'Campaign brief must be at least 3 characters.');
      return;
    }
    setIsGenerating(true);
    try {
      const designationLower = designation.toLowerCase();
      const toneDirective = /\b(ceo|cto|cio)\b/.test(designationLower)
        ? ' Add a concise strategic directive suitable for an executive leader.'
        : /\b(vp|vice president|director)\b/.test(designationLower)
          ? ' Add a practical operational directive suitable for a senior director.'
          : '';
      const res = await api.generateCampaign({
        campaign_type: mode,
        brief: `${brief.trim()}${toneDirective}`,
        occasion_name: mode === 'occasion' ? brief.trim() : undefined,
        recipient_name: recipientName.trim() || undefined,
        recipient_email: recipientEmail.trim() || undefined,
        company: company.trim() || undefined,
      });
      setGenerated(res);
      showToast('success', 'AI copy generated via SNS Workbench.');
    } catch (err) {
      showToast('error', (err as Error).message);
    } finally {
      setIsGenerating(false);
    }
  };

  const buildHtmlEmail = (
    source: GeneratedCopy | null,
    overrides?: {
      images?: EmailImageItem[];
      greeting?: string;
      ctaText?: string;
      ctaUrl?: string;
      recipientName?: string;
      recipientEmail?: string;
      recipientMode?: 'single' | 'multiple';
    }
  ) => {
    const activeImages = overrides?.images ?? images;
    const activeGreeting = overrides?.greeting ?? greeting;
    const activeCtaText = overrides?.ctaText ?? ctaText;
    const activeCtaUrl = overrides?.ctaUrl ?? ctaUrl;
    const activeRecipientName = overrides?.recipientName ?? recipientName;
    const activeRecipientEmail = overrides?.recipientEmail ?? recipientEmail;
    const activeRecipientMode = overrides?.recipientMode ?? recipientMode;

    const renderImgs = (pos: EmailImagePlacement) =>
      activeImages
        .filter((i) => i.placement === pos)
        .map((i) => {
          const width = i.widthPct && i.widthPct > 0 && i.widthPct <= 100 ? i.widthPct : 100;
          const align = i.align || 'center';
          const marginStyle =
            width < 100
              ? align === 'left'
                ? '0 auto 14px 0'
                : align === 'right'
                  ? '0 0 14px auto'
                  : '0 auto 14px auto'
              : '0 0 14px 0';
          return `<img src="${i.url}" alt="Visual" style="width:${width}%;max-width:100%;border-radius:8px;margin:${marginStyle};display:block;border:0;" />`;
        })
        .join('');
    const hasImgs = (positions: EmailImagePlacement[]) =>
      activeImages.some((i) => positions.includes(i.placement));
    const cleanPillar = (p: string) =>
      p.replace(/^(?:<strong>)?\s*Bold\s+[^:<]*?Title\s*\d*\s*:?\s*(?:<\/strong>)?\s*/i, '');
    const greetingText =
      activeRecipientMode === 'multiple'
        ? 'Hello {{RECIPIENT_NAME}},'
        : activeGreeting.trim() && activeGreeting.trim() !== 'Hello Readers,'
          ? activeGreeting.trim()
          : `Hello ${activeRecipientName.trim() || 'there'},`;
    const unsubEmail =
      activeRecipientMode === 'multiple'
        ? '{{UNSUBSCRIBE_EMAIL}}'
        : encodeURIComponent(activeRecipientEmail.trim());
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
    const squareLogoUrl =
      process.env.NEXT_PUBLIC_SQUARE_LOGO_URL ||
      'https://res.cloudinary.com/dvbdszqaq/image/upload/c_crop,x_0,y_0,w_96,h_99/v1774519203/Square_Logo_signature_cjlxbi.png';
    const publicAssetBase = (
      process.env.NEXT_PUBLIC_FRONTEND_URL ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    ).replace(/\/$/, '');
    const hasSection2 = Boolean(
      source?.headline ||
      source?.section2_intro ||
      source?.pillars?.length ||
      hasImgs(['before_headline', 'before_pillars', 'after_pillars'])
    );
    const hasSection3 = Boolean(
      source?.cta_heading ||
      source?.cta_body ||
      (activeCtaUrl.trim() && activeCtaText.trim()) ||
      hasImgs(['before_cta', 'after_cta_body', 'after_cta_button'])
    );
    const hasSection4 = Boolean(
      source?.closing_body ||
      source?.closing_tagline ||
      hasImgs(['before_closing', 'after_closing'])
    );
    const socialIcons = [
      {
        href: 'https://snssquare.com/',
        label: 'Website',
        icon: 'https://img.icons8.com/ios-filled/32/ffffff/globe--v1.png',
      },
      {
        href: 'https://in.linkedin.com/company/snssquare',
        label: 'LinkedIn',
        icon: 'https://img.icons8.com/ios-filled/32/ffffff/linkedin.png',
      },
      {
        href: 'https://www.youtube.com/@snssquare',
        label: 'YouTube',
        icon: 'https://img.icons8.com/ios-filled/32/ffffff/youtube-play.png',
      },
      {
        href: 'https://www.instagram.com/squaresns/',
        label: 'Instagram',
        icon: 'https://img.icons8.com/ios-filled/32/ffffff/instagram-new.png',
      },
      {
        href: 'https://x.com/snssquare',
        label: 'X',
        icon: 'https://img.icons8.com/ios-filled/32/ffffff/twitterx--v2.png',
      },
    ];
    return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f6f9;font-family:Arial,Helvetica,sans-serif;color:#3b3f44;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f6f9;padding:16px 0;">
  <tr>
    <td align="center">
      <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
        <tr>
          <td style="background:#0c4ae2 url('https://res.cloudinary.com/qielattw/image/upload/f_auto,q_auto/ijqglj') center/cover no-repeat;background-image:url('https://res.cloudinary.com/qielattw/image/upload/f_auto,q_auto/ijqglj');background-size:cover;background-position:center;padding:24px 28px;border-top-left-radius:16px;border-top-right-radius:16px;">
            <a href="https://snssquare.com/" target="_blank" style="text-decoration:none;color:#ffffff;display:block;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="width:90px;">
                    <img src="https://res.cloudinary.com/dvbdszqaq/image/upload/v1774518725/SQ_White_1_w0x6vf.png" alt="SNS Square" width="80" style="width:80px;height:auto;display:block;border:0;" />
                  </td>
                  <td align="right" valign="middle" style="color:#ffffff;text-align:right;">
                    <div style="font-size:22px;font-weight:600;line-height:1.25;color:#ffffff;">${source?.header_title || ''}</div>
                    <div style="font-size:13px;color:#dbeafe;margin-top:4px;font-weight:500;">${source?.header_subtitle || ''}</div>
                  </td>
                </tr>
              </table>
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 28px;">
            ${renderImgs('before_greeting')}
            <h1 style="font-size:22px;font-weight:700;color:#1F2D3D;margin:0 0 14px 0;">${greetingText}</h1>
            <p style="font-size:15px;line-height:1.6;margin:0 0 14px 0;color:#3b3f44;">${source?.hero_body_1 || ''}</p>
            ${renderImgs('after_intro')}
            ${source?.hero_body_2 ? `<p style="font-size:15px;line-height:1.6;margin:0 0 14px 0;color:#3b3f44;">${source.hero_body_2}</p>` : ''}
            ${renderImgs('after_body2')}
            ${source?.hero_body_3 ? `<p style="font-size:15px;line-height:1.6;margin:0 0 14px 0;color:#3b3f44;">${source.hero_body_3}</p>` : ''}
            ${source?.hero_body_4 ? `<p style="font-size:15px;line-height:1.6;margin:0 0 16px 0;color:#3b3f44;">${source.hero_body_4}</p>` : ''}
            ${renderImgs('after_body3')}
            <img src="https://res.cloudinary.com/dvbdszqaq/image/upload/v1774519203/Square_Logo_signature_cjlxbi.png" alt="SNS Square Signature" width="180" style="width:180px;display:block;margin-top:12px;border:0;" />
          </td>
        </tr>
        ${hasSection2 ? `<tr><td style="height:12px;background:#f3f6f9;font-size:1px;line-height:1px;">&nbsp;</td></tr>
        <tr>
          <td style="padding:24px 28px;background:#ffffff;">
            ${renderImgs('before_headline')}
            ${source?.headline ? `<h2 style="font-size:20px;font-weight:700;color:#064EE3;margin:0 0 12px 0;">${source.headline}</h2>` : ''}
            ${source?.section2_intro ? `<p style="font-size:15px;line-height:1.6;margin:0 0 14px 0;color:#3b3f44;">${source.section2_intro}</p>` : ''}
            ${renderImgs('before_pillars')}
            ${source?.pillars?.length ? `<ul style="padding-left:20px;margin:0 0 14px 0;font-size:14.5px;line-height:1.65;color:#3b3f44;">${source.pillars.map((p) => `<li style="margin-bottom:8px;">${cleanPillar(p)}</li>`).join('')}</ul>` : ''}
            ${renderImgs('after_pillars')}
          </td>
        </tr>` : ''}
        ${(hasSection3 || hasSection4) ? `<tr><td style="height:12px;background:#f3f6f9;font-size:1px;line-height:1px;">&nbsp;</td></tr>
        <tr>
          <td style="padding:24px 28px;background:#ffffff;">
            ${renderImgs('before_cta')}
            ${source?.cta_heading ? `<h2 style="font-size:20px;font-weight:700;color:#064EE3;margin:0 0 10px 0;">${source.cta_heading}</h2>` : ''}
            ${source?.cta_body ? `<p style="font-size:15px;line-height:1.6;margin:0 0 16px 0;color:#3b3f44;">${source.cta_body}</p>` : ''}
            ${renderImgs('after_cta_body')}
            ${activeCtaUrl.trim() && activeCtaText.trim() ? `<div style="margin:0 0 18px 0;"><a href="${activeCtaUrl.trim()}" target="_blank" style="display:block;width:100%;text-align:center;background:#0f172a;color:#ffffff;font-weight:700;font-size:14px;padding:12px 18px;border-radius:6px;text-decoration:none;box-sizing:border-box;">${activeCtaText.trim()}</a></div>` : ''}
            ${renderImgs('after_cta_button')}
            ${hasSection4 ? `${renderImgs('before_closing')}<img src="${squareLogoUrl}" alt="SNS Square" width="28" height="28" style="width:28px;height:28px;display:block;margin:0 0 16px 0;border:0;" />${source?.closing_body ? `<p style="font-size:15px;line-height:1.6;margin:0 0 16px 0;color:#3b3f44;">${source.closing_body}</p>` : ''}${source?.closing_tagline ? `<p style="font-size:14.5px;font-weight:700;color:#1e293b;margin:0;">${source.closing_tagline}</p>` : ''}${renderImgs('after_closing')}` : ''}
          </td>
        </tr>` : ''}
        <tr><td style="height:14px;background-color:#f1faff;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr>
          <td>
            <a href="https://snssquare.com/gcc" target="_blank" style="display:block;">
              <img src="https://img.mailinblue.com/10439792/images/content_library/original/6a44e5577b2c32176dd0cc12.png" alt="SNS Square GCC" width="600" style="width:100%;height:auto;display:block;border:0;" />
            </a>
          </td>
        </tr>
        <tr>
          <td style="background:#020617;color:#ffffff;padding:28px 24px 32px 24px;text-align:center;font-size:13.5px;border-bottom-left-radius:16px;border-bottom-right-radius:16px;">
            <table cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 18px auto;border-collapse:separate;">
              <tr>
                ${socialIcons
        .map(
          (s, idx) =>
            `${idx > 0 ? '<td width="12" style="width:12px;font-size:1px;line-height:1px;">&nbsp;</td>' : ''}<td width="32" height="32" align="center" valign="middle" style="width:32px;min-width:32px;max-width:32px;height:32px;min-height:32px;max-height:32px;padding:0;text-align:center;vertical-align:middle;font-size:0;line-height:0;"><a href="${s.href}" target="_blank" rel="noopener noreferrer" aria-label="${s.label}" style="display:block;width:32px;height:32px;padding:0;font-size:0;line-height:0;text-decoration:none;"><img src="${s.icon}" alt="${s.label}" width="32" height="32" style="width:32px;height:32px;display:block;margin:0;padding:0;border:0;" /></a></td>`
        )
        .join('')}
              </tr>
            </table>
            <p style="margin:0 0 6px 0;color:#cbd5e1;">You have received this email as a registered user of SNS Square</p>
            <p style="margin:0 0 20px 0;color:#cbd5e1;">You can unsubscribe from these emails <a href="${apiBase}/unsubscribe?email=${unsubEmail}" style="color:#ffffff;text-decoration:underline;">here</a></p>
            <a href="https://snssquare.com/" target="_blank" style="display:inline-block;margin-bottom:18px;">
              <img src="https://res.cloudinary.com/dvbdszqaq/image/upload/v1774518725/SQ_White_1_w0x6vf.png" alt="SNS Square" width="120" style="width:120px;margin:0 auto;display:block;border:0;" />
            </a>
            <div style="color:#f8fafc;font-size:13px;font-weight:600;margin-bottom:4px;">BLOCK-L, Embassy TechVillage</div>
            <a href="https://maps.google.com/?q=BLOCK-L+Embassy+TechVillage+Bengaluru+560103" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;font-size:12.5px;line-height:1.5;text-decoration:underline;display:inline-block;">
              <span style="color:#60a5fa;text-decoration:underline;">Outer Ring Road, Devarabisanahalli, Bellandur<br />
              Bengaluru, Karnataka 560103, India</span>
            </a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body></html>`;
  };

  const renderPreviewImgs = (pos: EmailImagePlacement) =>
    images
      .filter((i) => i.placement === pos)
      .map((i) => {
        const widthPct = i.widthPct && i.widthPct > 0 && i.widthPct <= 100 ? i.widthPct : 100;
        const align = i.align || 'center';
        const margin =
          widthPct < 100
            ? align === 'left'
              ? '0 auto 14px 0'
              : align === 'right'
                ? '0 0 14px auto'
                : '0 auto 14px auto'
            : '0 0 14px 0';
        return (
          <img
            key={i.id}
            src={i.url}
            alt="Visual"
            referrerPolicy="no-referrer"
            style={{
              width: `${widthPct}%`,
              maxWidth: '100%',
              borderRadius: 8,
              margin,
              display: 'block',
              border: '1px solid #e2e8f0',
            }}
          />
        );
      });

  const extractJobState = (job: any) => {
    const p = (job?.params || {}) as Record<string, any>;
    const gc = (p.generatedContent && typeof p.generatedContent === 'object' ? p.generatedContent : {}) as Record<string, any>;
    const copy: GeneratedCopy = {
      header_title: String(gc.header_title || p.header_title || ''),
      header_subtitle: String(gc.header_subtitle || p.header_subtitle || ''),
      subject: String(job?.subject || gc.subject || p.subject || ''),
      headline: String(gc.headline || p.headline || p.HEADLINE || ''),
      hero_body_1: String(gc.hero_body_1 || p.hero_body_1 || p.HERO_BODY_1 || ''),
      hero_body_2: String(gc.hero_body_2 || p.hero_body_2 || p.HERO_BODY_2 || ''),
      hero_body_3: String(gc.hero_body_3 || p.hero_body_3 || ''),
      hero_body_4: String(gc.hero_body_4 || p.hero_body_4 || ''),
      section2_intro: String(gc.section2_intro || p.section2_intro || ''),
      cta_heading: String(gc.cta_heading || p.cta_heading || ''),
      cta_body: String(gc.cta_body || p.cta_body || ''),
      cta_button_text: String(gc.cta_button_text || p.cta_button_text || ''),
      closing_body: String(gc.closing_body || p.closing_body || ''),
      closing_tagline: String(gc.closing_tagline || p.closing_tagline || ''),
      pillars: Array.isArray(gc.pillars)
        ? gc.pillars.map(String)
        : Array.isArray(p.pillars)
          ? p.pillars.map(String)
          : Array.isArray(p.PILLARS)
            ? p.PILLARS.map(String)
            : [],
      content_source: String(gc.content_source || 'draft'),
    };
    if (!copy.hero_body_1 && typeof job?.htmlEmail === 'string' && job.htmlEmail.trim()) {
      const pMatches = Array.from(String(job.htmlEmail).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
        .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 25 && !/unsubscribe|registered user|embassy techvillage|bengaluru/i.test(t));
      if (pMatches[0]) copy.hero_body_1 = pMatches[0];
      if (pMatches[1]) copy.hero_body_2 = pMatches[1];
    }
    const jobImages: EmailImageItem[] = Array.isArray(p.images)
      ? p.images
        .filter((img: any) => img && typeof img.url === 'string')
        .map((img: any, idx: number) => ({
          id: String(img.id || `job-img-${idx}`),
          url: String(img.url),
          placement: (img.placement || 'after_intro') as EmailImagePlacement,
          widthPct: typeof img.widthPct === 'number' ? img.widthPct : 100,
          align: (img.align || 'center') as 'left' | 'center' | 'right',
        }))
      : [];
    return {
      brief: String(job?.brief || p.brief || ''),
      copy,
      greeting: /^hello\s+draft[,]?$/i.test(String(p.greeting || '').trim()) ? '' : String(p.greeting || ''),
      ctaText: String(p.ctaText || ''),
      ctaUrl: String(p.ctaUrl || ''),
      images: jobImages,
    };
  };

  const loadJobIntoStudio = (job: any) => {
    const targetMode: 'newsletter' | 'occasion' = job?.campaignType === 'occasion' ? 'occasion' : 'newsletter';
    const targetPage: PageKey = targetMode === 'occasion' ? 'occasion' : 'studio';
    const extracted = extractJobState(job);
    editingDraftIdRef.current = job?.status === 'DRAFT' ? (job.jobId || job._id || null) : null;
    loadedDraftSnapshotRef.current = job?.status === 'DRAFT'
      ? JSON.stringify({ subject: extracted.copy?.subject, headline: extracted.copy?.headline, brief: extracted.brief || '' })
      : null;
    // The API uses "Draft" as a storage placeholder when no recipient name was supplied.
    const loadedRecipientName = String(job?.recipientName || '').trim();
    const recipientNameForPreview = /^draft$/i.test(loadedRecipientName) ? '' : loadedRecipientName;

    draftsRef.current[targetMode] = {
      brief: extracted.brief,
      generated: extracted.copy,
      images: extracted.images,
      greeting: extracted.greeting,
      ctaText: extracted.ctaText,
      ctaUrl: extracted.ctaUrl,
      recipientName: recipientNameForPreview,
      recipientEmail:
        job?.recipientEmail && job.recipientEmail !== 'draft@snssquare.com'
          ? job.recipientEmail
          : '',
      company: job?.company || '',
      designation: '',
    };
    prevModeRef.current = targetMode;

    setBrief(extracted.brief);
    setGenerated(extracted.copy);
    setImages(extracted.images);
    setGreeting(extracted.greeting);
    setCtaText(extracted.ctaText);
    setCtaUrl(extracted.ctaUrl);
    if (job?.recipientEmail && job.recipientEmail !== 'draft@snssquare.com') {
      setRecipientEmail(job.recipientEmail);
    } else {
      setRecipientEmail('');
    }
    setRecipientName(recipientNameForPreview);
    setCompany(job?.company || '');
    setDesignation('');

    setSelectedJob(null);
    setActivePage(targetPage);
    showToast('success', 'Loaded campaign into Studio.');
  };

  const handleDispatch = async (mode: 'newsletter' | 'occasion') => {
    if (!user || !canWrite) {
      showToast('error', 'Operator or Admin role is required to dispatch campaigns.');
      return;
    }
    if (!generated) {
      showToast('error', 'Generate AI preview before dispatching.');
      return;
    }
    if (!(alternateSubject.trim() || generated.subject?.trim())) {
      showToast('error', 'Please generate or enter an email subject line before sending.');
      return;
    }
    if (scheduledAt) {
      const schedMs = new Date(scheduledAt).getTime();
      if (Number.isNaN(schedMs) || schedMs <= Date.now()) {
        showToast('error', 'Schedule delivery date and time must be in the future.');
        return;
      }
    }
    const batchRecipients =
      recipientMode === 'multiple'
        ? contacts
          .filter((c) => !c.suppressed && c.optIn !== false && selectedBatchEmails.includes(c.email))
          .slice(0, 500)
          .map((c) => ({ name: c.name || 'Executive Leader', email: c.email, company: c.company || '' }))
        : [
          {
            name: recipientName.trim() || 'Executive Leader',
            email: recipientEmail.trim(),
            company: company.trim(),
          },
        ];

    if (recipientMode === 'multiple' && batchRecipients.length === 0) {
      showToast('error', 'Select at least one opted-in recipient for batch dispatch.');
      return;
    }
    if (recipientMode === 'single' && (!recipientEmail.trim() || !recipientEmail.includes('@'))) {
      showToast('error', 'A valid recipient email is required.');
      return;
    }

    setIsDispatching(true);
    try {
      const res = await api.dispatchCampaign({
        campaignType: mode,
        brief: brief.trim(),
        recipients: batchRecipients,
        templateId: selectedTemplateId ? Number(selectedTemplateId) : undefined,
        subject: alternateSubject.trim() || generated.subject,
        headline: generated.headline,
        hero_body_1: generated.hero_body_1,
        hero_body_2: generated.hero_body_2,
        pillars: generated.pillars,
        generatedContent: generated,
        greeting,
        ctaText,
        ctaUrl,
        images,
        htmlEmail: buildHtmlEmail(generated),
      });

      showToast('success', `Queued ${res.queuedCount} job(s) in MongoDB Durable Queue.`);
      setDispatchPreflightMode(null);
      const q = await api.getQueue();
      setQueueJobs(q.jobs || []);
      setQueueLoaded(true);
      setActivePage('campaign-detail');
    } catch (err) {
      showToast('error', (err as Error).message);
    } finally {
      setIsDispatching(false);
    }
  };

  const handleSendTestCopy = async () => {
    if (!user?.email || !canWrite || !generated) return;
    if (!window.confirm(`Send a real test email to your signed-in address (${user.email})?`)) return;
    setTestDispatching(true);
    try {
      const result = await api.dispatchCampaign({
        campaignType: studioMode,
        brief: brief.trim(),
        recipients: [{ name: user.name || user.email, email: user.email, company: company.trim() }],
        templateId: selectedTemplateId ? Number(selectedTemplateId) : undefined,
        subject: `[TEST] ${alternateSubject.trim() || generated.subject}`,
        headline: generated.headline,
        hero_body_1: generated.hero_body_1,
        hero_body_2: generated.hero_body_2,
        pillars: generated.pillars,
        generatedContent: generated,
        greeting,
        ctaText,
        ctaUrl,
        images,
        htmlEmail: buildHtmlEmail(generated),
      });
      const queue = await api.getQueue();
      setQueueJobs(queue.jobs || []);
      setQueueLoaded(true);
      showToast('success', `Queued ${result.queuedCount} test email to ${user.email}.`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Test email failed.');
    } finally {
      setTestDispatching(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canWrite) {
      showToast('error', 'Operator or Admin role is required to add contacts.');
      return;
    }
    if (!newContact.name.trim() || !newContact.email.includes('@')) {
      showToast('error', 'Valid name and email are required.');
      return;
    }
    try {
      await api.addContact(newContact);
      setNewContact({ name: '', email: '', company: '', role: '', location: '', sector: '', phone: '', city: '', state: '', country: '', website: '', status: 'Opted In' });
      const c = await api.getContacts();
      setContacts(c.contacts || []);
      showToast('success', 'Contact saved to MongoDB Atlas.');
    } catch (err) {
      showToast('error', (err as Error).message);
    }
  };

  if (!user) {
    return (
      <SignInPage
        onSuccess={(loggedInUser, token, remember) => {
          if (typeof window !== 'undefined') {
            if (remember) {
              localStorage.setItem('sns_auth_token', token);
            } else {
              sessionStorage.setItem('sns_auth_token', token);
            }
          }
          setUser(loggedInUser);
          void loadProtectedData();
        }}
      />
    );
  }

  const isStudioOrOccasion = activePage === 'studio' || activePage === 'occasion';
  const studioMode: 'newsletter' | 'occasion' = activePage === 'occasion' ? 'occasion' : 'newsletter';

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', width: '100%', background: '#f3f6f9' }}>
      <SidebarNav
        activePage={activePage}
        onSelectPage={setActivePage}
        contactsCount={contacts.length}
        queueCount={queueJobs.length}
        failedCount={queueLoaded ? queueJobs.filter((job) => ['FAILED', 'BOUNCED'].includes(job.status)).length : undefined}
        pendingApprovalCount={queueLoaded ? queueJobs.filter((job) => job.status === 'PENDING_APPROVAL').length : undefined}
        suppressedCount={suppressedContacts.length}
        backendOk={Boolean(backendStatus?.ok)}
        mongoConnected={Boolean(backendStatus?.mongo)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        userRole={user?.role}
        agentPermissions={(user as any)?.agentPermissions}
      />

      {/* Main Content */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, height: '100vh', overflow: 'hidden', background: '#f3f6f9' }}>
        <header className="top-header" style={{ flexShrink: 0, background: '#fff', borderBottom: '1px solid #e5e7eb', padding: '12px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="header-breadcrumb" style={{ fontSize: 13, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => setActivePage(activePage.startsWith('sci-') ? 'sci-dashboard' : 'dashboard')}
                style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', fontWeight: 600, color: '#0176d3', fontSize: 13 }}
              >
                {activePage.startsWith('sci-') ? 'Competitor Intelligence' : 'Nurturing'}
              </button>
              <span>&gt;</span>
              <span style={{ fontWeight: 600, color: '#0f172a' }}>{PAGE_TITLES[activePage]}</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              aria-label="Open profile"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#032d60', background: '#eef4ff', border: '1px solid #dbeafe', padding: '4px 12px', borderRadius: 999, cursor: 'pointer' }}
            >
              <User size={14} /> Profile
            </button>
            <button
              type="button"
              onClick={handleLogout}
              style={{ fontSize: 12, fontWeight: 600, color: '#475569', background: '#fff', border: '1px solid #cbd5e1', padding: '4px 10px', borderRadius: 6, cursor: 'pointer' }}
            >
              Sign Out
            </button>
          </div>
        </header>

        {toast && (
          <div
            style={{
              position: 'fixed',
              bottom: 20,
              right: 20,
              zIndex: 9999,
              padding: '10px 16px',
              borderRadius: 8,
              color: '#fff',
              fontSize: 13,
              fontWeight: 600,
              background: toast.type === 'success' ? '#16a34a' : '#dc2626',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            }}
          >
            {toast.text}
          </div>
        )}

        <main style={{ padding: 24, flex: 1, overflowY: 'auto' }}>
          {activePage.startsWith('sci-') && (
            (user?.role === 'super_admin' || user?.role === 'admin' || (user as any)?.agentPermissions?.competitorIntelligence === true) ? (
              <CompetitorIntelligenceWorkspace
                activeTab={activePage.replace('sci-', '') as SciTab}
                onSelectTab={(tab) => setActivePage(`sci-${tab}` as PageKey)}
              />
            ) : (
              <div style={{ padding: 24, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, color: '#b91c1c', fontSize: 13 }}>
                You do not have permission to access SEO Competitor Intelligence.
              </div>
            )
          )}

          {activePage === 'dashboard' && (
            <CommandCentreDashboard
              kpiPreview={kpiPreview}
              userName={user?.name}
              userEmail={user?.email}
              userRole={user?.role}
              agentPermissions={(user as any)?.agentPermissions}
              overview={overview}
              analytics={analytics}
              analyticsDays={analyticsDays}
              onChangeAnalyticsDays={(days) => setAnalyticsDays(days)}
              contacts={contacts}
              festivals={festivals}
              queueJobs={queueJobs}
              onNavigate={(page) => setActivePage(page)}
            />
          )}

          {(activePage === 'campaigns' || activePage === 'campaign-detail' || activePage === 'templates' || activePage === 'approvals') && (
            <CampaignsPage
              jobs={queueJobs}
              onNavigate={setActivePage}
              canWrite={canWrite}
              canApprove={user.role === 'admin'}
              onRefresh={loadProtectedData}
              onToast={showToast}
              onLoadIntoStudio={loadJobIntoStudio}
              mode={activePage === 'campaign-detail' ? 'reports' : activePage === 'templates' ? 'templates' : activePage === 'approvals' ? 'approvals' : 'campaigns'}
            />
          )}

          {activePage === 'calendar' && (
            <FestivalCalendar
              festivals={festivals}
              contacts={contacts}
              canWrite={canWrite}
              onToast={showToast}
              onRefresh={loadProtectedData}
              onGenerateWithWorkbench={(f: any) => {
                const details: string[] = [];
                if (f.startDate) details.push(`on ${String(f.startDate).slice(0, 10)}`);
                if (f.eventTime) details.push(`at ${f.eventTime}`);
                if (f.venueOrLink) details.push(`at ${f.venueOrLink}`);
                const festivalBrief = details.length > 0
                  ? `${f.festivalName} ${details.join(' ')}.`
                  : `${f.festivalName} greetings`;
                draftsRef.current.occasion = {
                  brief: festivalBrief,
                  generated: {
                    header_title: '',
                    header_subtitle: '',
                    subject: '',
                    headline: '',
                    hero_body_1: '',
                    hero_body_2: '',
                    pillars: [],
                    content_source: 'user_draft',
                  },
                  images: [],
                  greeting: '',
                  ctaText: '',
                  ctaUrl: '',
                  recipientName: '',
                  recipientEmail: '',
                  company: '',
                  designation: '',
                };
                prevModeRef.current = 'occasion';
                setBrief(festivalBrief);
                setGenerated(draftsRef.current.occasion.generated);
                setImages([]);
                setGreeting('');
                setCtaText('');
                setCtaUrl('');
                setRecipientName('');
                setRecipientEmail('');
                setCompany('');
                setDesignation('');
                setActivePage('occasion');
                showToast('success', `Selected ${f.festivalName} (${f.country}) — click Generate Wishes to create copy.`);
              }}
            />
          )}

          {isStudioOrOccasion && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(380px, 460px) 1fr', gap: 20, height: 'calc(100vh - 105px)', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', paddingRight: 6 }}>
                {/* Step 1: Target Client Recipient */}
                <div className="card" style={{ padding: 20, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Target Client Recipient</h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {(recipientName || recipientEmail || company || designation) && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecipientName('');
                            setRecipientEmail('');
                            setCompany('');
                            setDesignation('');
                          }}
                          style={{ fontSize: 11.5, color: '#0176d3', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                        >
                          Clear
                        </button>
                      )}
                      <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Step 1 of Campaign</span>
                    </div>
                  </div>

                  {/* Single / Multiple (Batch) Toggle */}
                  <div style={{ display: 'flex', gap: 6, marginBottom: 12, background: '#f1f5f9', padding: 4, borderRadius: 8 }}>
                    <button
                      type="button"
                      onClick={() => setRecipientMode('single')}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: 6,
                        border: 'none',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: recipientMode === 'single' ? '#fff' : 'transparent',
                        color: recipientMode === 'single' ? '#0f172a' : '#64748b',
                        boxShadow: recipientMode === 'single' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                      }}
                    >
                      Single Recipient
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecipientMode('multiple')}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: 6,
                        border: 'none',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: recipientMode === 'multiple' ? '#fff' : 'transparent',
                        color: recipientMode === 'multiple' ? '#0f172a' : '#64748b',
                        boxShadow: recipientMode === 'multiple' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                      }}
                    >
                      Multiple (Batch)
                    </button>
                  </div>

                  {recipientMode === 'single' ? (
                    <>
                      <div style={{ marginBottom: 12 }}>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Auto-fill from Contacts</label>
                        <select
                          value={
                            contacts.some(
                              (c) => !c.suppressed && c.optIn !== false && c.email === recipientEmail
                            )
                              ? recipientEmail
                              : ''
                          }
                          onChange={(e) => {
                            if (!e.target.value) {
                              setRecipientName('');
                              setRecipientEmail('');
                              setCompany('');
                              setDesignation('');
                              return;
                            }
                            const c = contacts.find((x) => x.email === e.target.value);
                            if (c) {
                              setRecipientName(c.name);
                              setRecipientEmail(c.email);
                              setCompany(c.company);
                              setDesignation(c.role);
                            }
                          }}
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, background: '#fff' }}
                        >
                          <option value="">-- Choose one person ({contacts.filter((c) => !c.suppressed && c.optIn !== false).length} opted-in) --</option>
                          {contacts
                            .filter((c) => !c.suppressed && c.optIn !== false)
                            .map((c) => (
                              <option key={c._id || c.email} value={c.email}>
                                {c.name} ({c.email})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Contact Name</label>
                          <input type="text" name="studio_recipient_name" autoComplete="off" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="e.g. Arjun Mehta" style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Company</label>
                          <input type="text" name="studio_recipient_company" autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. BrightEdge Solutions" style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Recipient Email *</label>
                          <input type="email" name="studio_recipient_email" autoComplete="off" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} placeholder="name@company.com" style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Designation</label>
                          <input type="text" name="studio_recipient_role" autoComplete="off" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Marketing Manager" style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                    </>
                  ) : (
                    (() => {
                      const optedInContacts = contacts.filter((c) => !c.suppressed && c.optIn !== false && c.email);
                      const countries = Array.from(new Set(optedInContacts.map((c) => (c as any).country).filter(Boolean))) as string[];
                      const q = batchSearch.trim().toLowerCase();
                      const filteredContacts = optedInContacts.filter((c) => {
                        if (batchCountryFilter && (c as any).country !== batchCountryFilter) return false;
                        if (!q) return true;
                        return (
                          (c.name || '').toLowerCase().includes(q) ||
                          (c.email || '').toLowerCase().includes(q) ||
                          (c.company || '').toLowerCase().includes(q)
                        );
                      });
                      const suppressedCount = contacts.length - optedInContacts.length;
                      return (
                        <div>
                          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                            <input
                              type="text"
                              value={batchSearch}
                              onChange={(e) => setBatchSearch(e.target.value)}
                              placeholder="Search name, email, company..."
                              style={{ flex: 1, padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
                            />
                            <select
                              value={batchCountryFilter}
                              onChange={(e) => setBatchCountryFilter(e.target.value)}
                              style={{ padding: '7px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, background: '#fff', maxWidth: 130 }}
                            >
                              <option value="">All Countries</option>
                              {countries.map((country) => (
                                <option key={country} value={country}>{country}</option>
                              ))}
                            </select>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 12 }}>
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = Array.from(new Set([...selectedBatchEmails, ...filteredContacts.map((c) => c.email)])).slice(0, 500);
                                  setSelectedBatchEmails(next);
                                }}
                                style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                              >
                                Select All (max 500)
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedBatchEmails([])}
                                style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #cbd5e1', background: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer', color: '#64748b' }}
                              >
                                Clear
                              </button>
                            </div>
                            <span style={{ padding: '2px 8px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: 11 }}>
                              Selected: {selectedBatchEmails.length} / 500
                            </span>
                          </div>

                          <div style={{ maxHeight: 190, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 6, background: '#f8fafc' }}>
                            {filteredContacts.length === 0 ? (
                              <div style={{ padding: 14, textAlign: 'center', fontSize: 12, color: '#64748b' }}>
                                No opted-in contacts match your filter.
                              </div>
                            ) : (
                              filteredContacts.map((c) => {
                                const checked = selectedBatchEmails.includes(c.email);
                                return (
                                  <label
                                    key={c._id || c.email}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 8,
                                      padding: '7px 10px',
                                      borderBottom: '1px solid #e2e8f0',
                                      cursor: 'pointer',
                                      background: checked ? '#eff6ff' : '#fff',
                                      fontSize: 12,
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        if (checked) {
                                          setSelectedBatchEmails((prev) => prev.filter((e) => e !== c.email));
                                        } else if (selectedBatchEmails.length < 500) {
                                          setSelectedBatchEmails((prev) => [...prev, c.email]);
                                        }
                                      }}
                                    />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {c.name} <span style={{ fontWeight: 400, color: '#64748b' }}>({c.email})</span>
                                      </div>
                                      <div style={{ fontSize: 11, color: '#64748b' }}>
                                        {[c.company, (c as any).country].filter(Boolean).join(' • ') || 'Opted-in'}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })
                            )}
                          </div>
                          {suppressedCount > 0 && (
                            <div style={{ marginTop: 6, fontSize: 11, color: '#64748b' }}>
                              {suppressedCount} unsubscribed/suppressed contact{suppressedCount === 1 ? '' : 's'} automatically excluded.
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>

                {/* Step 2: Campaign Brief / AI Directive */}
                <div className="card" style={{ padding: 20, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>
                      {studioMode === 'occasion' ? 'Occasion / Festival Brief' : 'Campaign Brief / AI Directive'}
                    </h2>
                    <button type="button" onClick={() => { setBrief(''); setGenerated(null); }} style={{ fontSize: 12, color: '#0176d3', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
                      Clear
                    </button>
                  </div>

                  {studioMode === 'newsletter' && (
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', boxSizing: 'border-box', fontSize: 13.5, color: '#ffffff', background: 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%)', border: 'none', borderRadius: 8, padding: '10px 14px', marginBottom: 10, cursor: 'pointer', fontWeight: 700, boxShadow: '0 2px 8px rgba(37,99,235,0.28)' }}>
                      📄 Upload Whitepaper (PDF / DOCX / TXT)
                      <input
                        type="file"
                        accept=".pdf,.docx,.txt,.md"
                        style={{ display: 'none' }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const extracted = await api.extractWhitepaper(file);
                            setBrief(extracted.brief);
                            setGenerated(null);
                            showToast('success', `Extracted ${extracted.characters.toLocaleString()} characters from ${extracted.filename}.`);
                          } catch (err: any) {
                            showToast('error', err?.message || 'Failed to extract whitepaper.');
                          }
                        }}
                      />
                    </label>
                  )}

                  <textarea
                    rows={4}
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder={
                      studioMode === 'occasion'
                        ? 'e.g., Diwali greetings or Founder Birthday celebration'
                        : 'Type your custom strategic brief or directive here... (e.g., Autonomous multi-agent cloud migration, Zero-trust banking architecture)'
                    }
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 10 }}
                  />
                  {studioMode === 'occasion' && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b', marginBottom: 6 }}>
                        Add event type to brief (for Internal &amp; Event occasions):
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {['event', 'webinar', 'summit', 'workshop', 'conference', 'meetup', 'roundtable', 'hackathon', 'launch', 'seminar', 'session', 'hosted', 'hosting', 'conducting'].map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              const phrase = ['hosted', 'hosting', 'conducting'].includes(tag)
                                ? `SNS Square ${tag} this event.`
                                : `SNS Square hosted ${tag}.`;
                              setBrief((prev) => (prev.trim() ? `${prev.trim()} ${phrase}` : phrase));
                            }}
                            style={{ padding: '3px 9px', borderRadius: 999, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', fontSize: 11.5, fontWeight: 500, cursor: 'pointer' }}
                          >
                            + {tag}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {designation && <p style={{ margin: '-5px 0 10px', fontSize: 11.5, color: '#64748b' }}>Generation tone is adjusted from the designation field ({designation}).</p>}

                  {studioMode === 'newsletter' && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 6 }}>Industry presets:</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {['FinTech', 'HealthTech', 'Retail AI', 'SaaS', 'Logistics'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setBrief(`${preset} — Enterprise AI & Autonomous Operations`)}
                            style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 999, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer' }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                      Brevo Template (from your Brevo account)
                    </label>
                    <select
                      value={selectedTemplateId}
                      onChange={(e) => setSelectedTemplateId(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, background: '#fff' }}
                    >
                      <option value="">Default SNS Square Template (Brevo-Style)</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          #{t.id} — {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <button
                      className="btn btn-primary"
                      onClick={() => handleGenerate(studioMode)}
                      disabled={isGenerating || !canWrite}
                      style={{ flex: 1 }}
                    >
                      {isGenerating ? 'Generating via SNS Workbench...' : studioMode === 'occasion' ? 'Generate Wishes' : 'Generate Newsletter'}
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => setDispatchPreflightMode(studioMode)}
                      disabled={isDispatching || !generated || !canWrite}
                    >
                      {isDispatching ? 'Sending...' : 'Send Mail'}
                    </button>
                    {user?.email && <button type="button" className="btn btn-secondary" disabled={!generated || !canWrite || testDispatching} onClick={() => void handleSendTestCopy()}>{testDispatching ? 'Sending test…' : 'Send test copy to me'}</button>}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ borderColor: '#2563eb', color: '#1d4ed8', background: '#eff6ff' }}
                      disabled={!generated || !canWrite}
                      onClick={() => {
                        setScheduleName(alternateSubject.trim() || generated?.subject || brief || 'Scheduled Campaign');
                        setScheduleError('');
                        setScheduleModalOpen(true);
                      }}
                    >
                      Schedule Campaign
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!generated}
                      onClick={async () => {
                        if (!generated) return;
                        try {
                          await api.saveCampaignDraft({
                            campaignType: studioMode,
                            brief,
                            recipientEmail,
                            recipientName,
                            company,
                            subject: generated.subject || 'Untitled Draft',
                            headline: generated.headline,
                            hero_body_1: generated.hero_body_1,
                            hero_body_2: generated.hero_body_2,
                            pillars: generated.pillars,
                            status: 'DRAFT',
                          });
                          await loadProtectedData();
                          showToast('success', 'Campaign draft saved to MongoDB.');
                          setActivePage('campaign-detail');
                        } catch (err: any) {
                          showToast('error', err.message || 'Failed to save draft.');
                        }
                      }}
                    >
                      Save Draft
                    </button>
                  </div>
                </div>

                {dispatchPreflightMode && (
                  <div role="presentation" onClick={() => setDispatchPreflightMode(null)} style={{ position: 'fixed', inset: 0, zIndex: 1200, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.48)' }}>
                    <section role="dialog" aria-modal="true" aria-labelledby="dispatch-preflight-title" onClick={(event) => event.stopPropagation()} style={{ width: 'min(100%, 520px)', padding: 22, borderRadius: 14, background: '#fff', boxShadow: '0 24px 60px rgba(15,23,42,.25)' }}>
                      <h3 id="dispatch-preflight-title" style={{ margin: 0, color: '#0f172a', fontSize: 18 }}>Review before dispatch</h3>
                      <p style={{ margin: '7px 0 14px', color: '#64748b', fontSize: 12.5 }}>Local pre-flight check based on the contacts and content currently loaded in this browser. This does not validate server-side campaign rules.</p>
                      <div style={{ display: 'grid', gap: 8 }}>{localPreflightChecks.map((check) => <div key={check.label} style={{ padding: '8px 10px', borderRadius: 8, background: check.pass ? '#ecfdf5' : '#fef2f2', color: check.pass ? '#047857' : '#b91c1c', fontSize: 12.5 }}>{check.pass ? '✓' : '×'} {check.label}</div>)}</div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                        <button type="button" className="btn btn-secondary" onClick={() => setDispatchPreflightMode(null)}>Cancel</button>
                        <button type="button" className="btn btn-primary" disabled={isDispatching || localPreflightChecks.some((check) => !check.pass)} onClick={() => { if (dispatchPreflightMode) void handleDispatch(dispatchPreflightMode); }}>{isDispatching ? 'Sending…' : 'Confirm and send'}</button>
                      </div>
                    </section>
                  </div>
                )}

                {scheduleModalOpen && (
                  <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
                    <div style={{ background: '#fff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 440, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)' }}>
                      <h3 style={{ margin: '0 0 12px 0', fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Schedule Campaign</h3>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Campaign Name</label>
                      <input value={scheduleName} onChange={(e) => setScheduleName(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 10 }} />

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Schedule Date</label>
                          <input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Schedule Time</label>
                          <input type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>

                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Timezone</label>
                      <select value={scheduleTimezone} onChange={(e) => setScheduleTimezone(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 12, background: '#fff' }}>
                        {[scheduleTimezone, 'UTC', 'Asia/Kolkata', 'America/New_York', 'Europe/London', 'Australia/Sydney', 'Asia/Singapore']
                          .filter((v, i, a) => a.indexOf(v) === i)
                          .map((tz) => (
                            <option key={tz} value={tz}>{tz}</option>
                          ))}
                      </select>

                      {scheduleDate && scheduleTime && (
                        <div style={{ padding: 10, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12, color: '#334155', marginBottom: 12 }}>
                          Scheduled for: <strong>{scheduleDate} {scheduleTime}</strong> ({scheduleTimezone})
                        </div>
                      )}
                      <div style={{ padding: 10, marginBottom: 12, borderRadius: 8, border: '1px solid #dbeafe', background: '#eff6ff' }}><div style={{ marginBottom: 6, fontSize: 11.5, fontWeight: 700, color: '#1e3a8a' }}>Local pre-flight check</div>{schedulePreflightChecks.map((check) => <div key={check.label} style={{ fontSize: 11.5, marginTop: 4, color: check.pass ? '#047857' : '#b91c1c' }}>{check.pass ? '✓' : '•'} {check.label}</div>)}</div>
                      {scheduleError && (
                        <div style={{ padding: 8, borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: 12, marginBottom: 12 }}>
                          {scheduleError}
                        </div>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button type="button" className="btn btn-secondary" onClick={() => setScheduleModalOpen(false)}>Cancel</button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={isScheduling || schedulePreflightChecks.some((check) => !check.pass)}
                          onClick={async () => {
                            const batchRecipients =
                              recipientMode === 'multiple'
                                ? contacts
                                  .filter((c) => selectedBatchEmails.includes(c.email) && !c.suppressed && c.optIn !== false)
                                  .slice(0, 500)
                                  .map((c) => ({ name: c.name || 'Reader', email: c.email, company: c.company || '' }))
                                : [{ name: recipientName || 'Reader', email: recipientEmail, company: company || '' }];

                            if (recipientMode === 'multiple' && batchRecipients.length === 0) {
                              setScheduleError('Please select at least one opted-in recipient in Step 1 before scheduling.');
                              return;
                            }
                            if (recipientMode === 'single' && (!recipientEmail || !recipientEmail.includes('@'))) {
                              setScheduleError('Please select or enter a valid Recipient Email in Step 1 before scheduling.');
                              return;
                            }
                            if (!scheduleDate || !scheduleTime) {
                              setScheduleError('Please select both a schedule date and time.');
                              return;
                            }
                            const runAtDate = new Date(`${scheduleDate}T${scheduleTime}:00`);
                            if (Number.isNaN(runAtDate.getTime()) || runAtDate.getTime() <= Date.now()) {
                              setScheduleError('Schedule date and time must be in the future.');
                              return;
                            }
                            setIsScheduling(true);
                            setScheduleError('');
                            try {
                              await api.dispatchCampaign({
                                campaignType: studioMode,
                                brief: brief.trim() || scheduleName,
                                recipients: batchRecipients,
                                subject: scheduleName.trim() || generated?.subject || 'Scheduled Campaign',
                                headline: generated?.headline || '',
                                hero_body_1: generated?.hero_body_1 || '',
                                hero_body_2: generated?.hero_body_2 || '',
                                pillars: generated?.pillars || [],
                                generatedContent: generated || undefined,
                                greeting,
                                ctaText,
                                ctaUrl,
                                images,
                                htmlEmail: buildHtmlEmail(generated),
                                runAt: runAtDate.toISOString(),
                                scheduledTimezone: scheduleTimezone,
                              });
                              setScheduleModalOpen(false);
                              await loadProtectedData();
                              showToast('success', `Campaign scheduled for ${scheduleDate} ${scheduleTime} (${scheduleTimezone}).`);
                              setActivePage('campaign-detail');
                            } catch (err: any) {
                              setScheduleError(err.message || 'Failed to schedule campaign.');
                            } finally {
                              setIsScheduling(false);
                            }
                          }}
                        >
                          {isScheduling ? 'Scheduling...' : 'Confirm Schedule'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 3: Editable Generated Briefing Content */}
                {generated && (
                  <div className="card" style={{ padding: 20, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Generated Briefing Content (Editable)</h2>
                      <button
                        type="button"
                        onClick={() => {
                          setGenerated({
                            header_title: '',
                            header_subtitle: '',
                            subject: '',
                            headline: '',
                            hero_body_1: '',
                            hero_body_2: '',
                            pillars: [],
                            content_source: 'user_draft',
                          });
                          setImages([]);
                          setGreeting('');
                          setCtaText('');
                          setCtaUrl('');
                          showToast('success', 'Generated content cleared.');
                        }}
                        style={{ fontSize: 12, color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                      >
                        Clear Generated
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Header Title</label>
                        <input
                          type="text"
                          value={generated.header_title}
                          onChange={(e) => setGenerated({ ...generated, header_title: e.target.value })}
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Header Subtitle</label>
                        <input
                          type="text"
                          value={generated.header_subtitle}
                          onChange={(e) => setGenerated({ ...generated, header_subtitle: e.target.value })}
                          placeholder="e.g. Executive Briefing"
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                        />
                      </div>
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Email Greeting</label>
                      <input
                        type="text"
                        value={greeting}
                        onChange={(e) => setGreeting(e.target.value)}
                        placeholder="e.g. Hello Arjun,"
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                      />
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Email Subject Line</label>
                      <input
                        type="text"
                        value={generated.subject}
                        onChange={(e) => setGenerated({ ...generated, subject: e.target.value })}
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                      />
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Alternate subject (manual pick)</label>
                      <input type="text" value={alternateSubject} onChange={(event) => setAlternateSubject(event.target.value)} placeholder="Optional subject to use instead" style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                      <div style={{ marginTop: 4, fontSize: 11, color: '#64748b' }}>The alternate is used for the next dispatch or schedule. No A/B testing is performed.</div>
                    </div>
                    {clientWarnings.length > 0 && <div role="status" style={{ marginBottom: 10, padding: 9, border: '1px solid #fde68a', borderRadius: 7, background: '#fffbeb', color: '#92400e', fontSize: 11.5 }}><strong>Copy review warnings</strong>{clientWarnings.map((warning) => <div key={warning} style={{ marginTop: 3 }}>{warning}</div>)}</div>}

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Main Article Headline</label>
                      <input
                        type="text"
                        value={generated.headline}
                        onChange={(e) => setGenerated({ ...generated, headline: e.target.value })}
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                      />
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Executive Summary (Paragraph 1)</label>
                      <textarea
                        rows={3}
                        value={generated.hero_body_1}
                        onChange={(e) => setGenerated({ ...generated, hero_body_1: e.target.value })}
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                      />
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Insight Body (Paragraph 2)</label>
                      <textarea
                        rows={2}
                        value={generated.hero_body_2}
                        onChange={(e) => setGenerated({ ...generated, hero_body_2: e.target.value })}
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 10 }}
                      />
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Body Paragraph 3 (Optional)</label>
                      <textarea
                        rows={2}
                        value={(generated as any).hero_body_3 || ''}
                        onChange={(e) => setGenerated({ ...generated, hero_body_3: e.target.value } as any)}
                        placeholder="Leave empty to hide..."
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 10 }}
                      />
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Body Paragraph 4 (Optional)</label>
                      <textarea
                        rows={2}
                        value={(generated as any).hero_body_4 || ''}
                        onChange={(e) => setGenerated({ ...generated, hero_body_4: e.target.value } as any)}
                        placeholder="Leave empty to hide..."
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                      />
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <label style={{ fontSize: 12, fontWeight: 600 }}>Strategic Foundation Pillars</label>
                        <button
                          type="button"
                          onClick={() => setGenerated({ ...generated, pillars: [...generated.pillars, 'New Strategic Pillar: Add details here.'] })}
                          style={{ fontSize: 11.5, color: '#0176d3', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                        >
                          + Add Strategic Pillar
                        </button>
                      </div>
                      {generated.pillars.map((p, idx) => (
                        <div key={idx} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                          <input
                            type="text"
                            value={p}
                            onChange={(e) => {
                              const next = [...generated.pillars];
                              next[idx] = e.target.value;
                              setGenerated({ ...generated, pillars: next });
                            }}
                            style={{ flex: 1, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5 }}
                          />
                          <button
                            type="button"
                            onClick={() => setGenerated({ ...generated, pillars: generated.pillars.filter((_, i) => i !== idx) })}
                            style={{ padding: '0 8px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', color: '#dc2626', cursor: 'pointer', fontSize: 12 }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <label style={{ fontSize: 12, fontWeight: 600 }}>Email Images ({images.length})</label>
                        {images.length > 0 && (
                          <button type="button" onClick={() => setImages([])} style={{ fontSize: 11.5, color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
                            Clear All
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={newImageUrl}
                          onChange={(e) => setNewImageUrl(e.target.value)}
                          placeholder="Paste image URL (https://...)"
                          style={{ flex: '1 1 180px', padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5 }}
                        />
                        <select
                          value={newImagePlacement}
                          onChange={(e) => setNewImagePlacement(e.target.value as EmailImagePlacement)}
                          title="Choose where to insert the image"
                          style={{ flex: '1 1 180px', padding: '7px 8px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }}
                        >
                          {IMAGE_PLACEMENT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (!newImageUrl.trim()) return;
                            setImages((prev) => [
                              ...prev,
                              { id: String(Date.now()), url: newImageUrl.trim(), placement: newImagePlacement, widthPct: 100, align: 'center' },
                            ]);
                            setNewImageUrl('');
                          }}
                          style={{ padding: '7px 12px', fontSize: 12, fontWeight: 600, background: '#0176d3', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}
                        >
                          Add
                        </button>
                      </div>

                      <label style={{ display: 'inline-block', padding: '6px 12px', fontSize: 12, fontWeight: 600, background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 6, cursor: 'pointer', marginBottom: 10 }}>
                        + Upload Image(s) (PNG, JPG, WebP)
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const files = Array.from(e.target.files || []);
                            e.target.value = '';
                            for (const file of files) {
                              if (file.size > 5 * 1024 * 1024) {
                                showToast('error', `${file.name} exceeds 5 MB.`);
                                continue;
                              }
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === 'string') {
                                  setImages((prev) => [
                                    ...prev,
                                    { id: `${Date.now()}-${Math.random()}`, url: reader.result as string, placement: newImagePlacement, widthPct: 100, align: 'center' },
                                  ]);
                                }
                              };
                              reader.onerror = () => showToast('error', `Failed to read ${file.name}`);
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>

                      {images.map((img, idx) => (
                        <div key={img.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, marginBottom: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <img src={img.url} alt={`Image ${idx + 1}`} style={{ width: 42, height: 32, objectFit: 'cover', borderRadius: 4, border: '1px solid #cbd5e1' }} />
                            <select
                              value={img.placement}
                              onChange={(e) => {
                                const val = e.target.value as EmailImagePlacement;
                                setImages((prev) => prev.map((item) => (item.id === img.id ? { ...item, placement: val } : item)));
                              }}
                              style={{ flex: 1, padding: '5px 8px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff' }}
                            >
                              {IMAGE_PLACEMENT_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              title="Move up"
                              disabled={idx === 0}
                              onClick={() => {
                                if (idx === 0) return;
                                setImages((prev) => {
                                  const next = [...prev];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  return next;
                                });
                              }}
                              style={{ padding: '2px 7px', border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', color: '#334155', cursor: idx === 0 ? 'not-allowed' : 'pointer', fontSize: 12 }}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              title="Move down"
                              disabled={idx === images.length - 1}
                              onClick={() => {
                                if (idx === images.length - 1) return;
                                setImages((prev) => {
                                  const next = [...prev];
                                  [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                  return next;
                                });
                              }}
                              style={{ padding: '2px 7px', border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', color: '#334155', cursor: idx === images.length - 1 ? 'not-allowed' : 'pointer', fontSize: 12 }}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              title="Remove image"
                              onClick={() => setImages((prev) => prev.filter((item) => item.id !== img.id))}
                              style={{ padding: '2px 7px', border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', color: '#dc2626', cursor: 'pointer', fontSize: 12 }}
                            >
                              ×
                            </button>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <select
                              value={img.widthPct || 100}
                              onChange={(e) => {
                                const widthPct = Number(e.target.value);
                                setImages((prev) => prev.map((item) => (item.id === img.id ? { ...item, widthPct } : item)));
                              }}
                              title="Image width"
                              style={{ padding: '4px 6px', fontSize: 11.5, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff' }}
                            >
                              <option value={100}>Width: 100%</option>
                              <option value={75}>Width: 75%</option>
                              <option value={50}>Width: 50%</option>
                            </select>
                            <select
                              value={img.align || 'center'}
                              onChange={(e) => {
                                const align = e.target.value as 'left' | 'center' | 'right';
                                setImages((prev) => prev.map((item) => (item.id === img.id ? { ...item, align } : item)));
                              }}
                              title="Image alignment"
                              style={{ padding: '4px 6px', fontSize: 11.5, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff' }}
                            >
                              <option value="center">Align: Center</option>
                              <option value="left">Align: Left</option>
                              <option value="right">Align: Right</option>
                            </select>
                            <input
                              type="text"
                              value={img.url.startsWith('data:') ? '' : img.url}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) return;
                                setImages((prev) => prev.map((item) => (item.id === img.id ? { ...item, url: val } : item)));
                              }}
                              placeholder={img.url.startsWith('data:') ? 'Uploaded file (paste URL or Replace)' : 'Image URL'}
                              style={{ flex: 1, minWidth: 120, padding: '4px 6px', fontSize: 11.5, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff' }}
                            />
                            <label style={{ padding: '4px 8px', fontSize: 11.5, fontWeight: 600, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 4, cursor: 'pointer', color: '#0176d3' }}>
                              Replace
                              <input
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!file) return;
                                  if (file.size > 5 * 1024 * 1024) {
                                    showToast('error', `${file.name} exceeds 5 MB.`);
                                    return;
                                  }
                                  const reader = new FileReader();
                                  reader.onload = () => {
                                    if (typeof reader.result === 'string') {
                                      setImages((prev) =>
                                        prev.map((item) => (item.id === img.id ? { ...item, url: reader.result as string } : item))
                                      );
                                    }
                                  };
                                  reader.readAsDataURL(file);
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      ))}

                      {studioMode === 'newsletter' && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12, padding: 12, background: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: 8 }}>
                          <div>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                              Whitepaper Button Text
                            </label>
                            <input
                              type="text"
                              name="whitepaper_button_text_field"
                              autoComplete="off"
                              value={ctaText}
                              onChange={(e) => setCtaText(e.target.value)}
                              placeholder="Enter whitepaper button text"
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5 }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                              Whitepaper Link (URL)
                            </label>
                            <input
                              type="url"
                              name="whitepaper_link_url_field"
                              autoComplete="off"
                              value={ctaUrl}
                              onChange={(e) => setCtaUrl(e.target.value)}
                              placeholder="https://..."
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5 }}
                            />
                          </div>
                        </div>
                      )}

                      {generated && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12, marginBottom: 14, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
                          {studioMode === 'newsletter' && (
                            <>
                              <div>
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                                  Whitepaper Section Heading
                                </label>
                                <input
                                  type="text"
                                  value={(generated as any).cta_heading || ''}
                                  onChange={(e) => setGenerated((prev) => (prev ? { ...prev, cta_heading: e.target.value } as any : prev))}
                                  placeholder="e.g. Get the Complete Whitepaper"
                                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5 }}
                                />
                              </div>
                              <div>
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                                  Whitepaper Section Body
                                </label>
                                <textarea
                                  rows={3}
                                  value={(generated as any).cta_body || ''}
                                  onChange={(e) => setGenerated((prev) => (prev ? { ...prev, cta_body: e.target.value } as any : prev))}
                                  placeholder="Closing description..."
                                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, resize: 'vertical' }}
                                />
                              </div>
                            </>
                          )}
                          <div>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                              {studioMode === 'occasion' ? 'Fourth Section Content (Festive Closing)' : 'Fourth Section Content (Whitepaper Closing)'}
                            </label>
                            <textarea
                              rows={3}
                              value={generated.closing_body || ''}
                              onChange={(e) => setGenerated((prev) => (prev ? { ...prev, closing_body: e.target.value } : prev))}
                              placeholder={studioMode === 'occasion' ? 'Warm festive closing message...' : 'Whitepaper-based closing perspective...'}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, resize: 'vertical' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                              Closing Tagline
                            </label>
                            <input
                              type="text"
                              value={generated.closing_tagline || ''}
                              onChange={(e) => setGenerated((prev) => (prev ? { ...prev, closing_tagline: e.target.value } : prev))}
                              placeholder={studioMode === 'occasion' ? 'e.g. Warmth in every home. Peace in every heart. Joy in every step.' : 'e.g. Secure the data. Control the agent. Preserve enterprise trust.'}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5 }}
                            />
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => setDispatchPreflightMode(studioMode)}
                          disabled={isDispatching || !generated || !canWrite}
                          className="btn btn-primary"
                          style={{ flex: 1, padding: '10px 14px', fontSize: 13, fontWeight: 700 }}
                        >
                          {isDispatching ? 'Sending Mail...' : 'Send Mail'}
                        </button>
                        <button
                          type="button"
                          disabled={!generated}
                          className="btn btn-secondary"
                          style={{ padding: '10px 14px', fontSize: 13, fontWeight: 600 }}
                          onClick={async () => {
                            if (!generated) return;
                            try {
                              await api.saveCampaignDraft({
                                campaignType: studioMode,
                                brief,
                                recipientEmail,
                                recipientName,
                                company,
                                subject: generated.subject || 'Untitled Draft',
                                headline: generated.headline,
                                hero_body_1: generated.hero_body_1,
                                hero_body_2: generated.hero_body_2,
                                pillars: generated.pillars,
                                generatedContent: generated,
                                greeting,
                                ctaText,
                                ctaUrl,
                                images,
                                htmlEmail: buildHtmlEmail(generated),
                                status: 'DRAFT',
                              });
                              await loadProtectedData();
                              showToast('success', 'Campaign draft saved to MongoDB.');
                              setActivePage('campaign-detail');
                            } catch (err: any) {
                              showToast('error', err.message || 'Failed to save draft.');
                            }
                          }}
                        >
                          Save Draft
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              </div>

              <div className="card" style={{ padding: 20, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0', overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Live Email Template Preview (Brevo + SNS Workbench)</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ display: 'flex', border: '1px solid #cbd5e1', borderRadius: 6, overflow: 'hidden' }}>
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('desktop')}
                        style={{ padding: '4px 10px', fontSize: 11.5, fontWeight: 600, border: 'none', cursor: 'pointer', background: previewDevice === 'desktop' ? '#0176d3' : '#fff', color: previewDevice === 'desktop' ? '#fff' : '#334155' }}
                      >
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('mobile')}
                        style={{ padding: '4px 10px', fontSize: 11.5, fontWeight: 600, border: 'none', cursor: 'pointer', background: previewDevice === 'mobile' ? '#0176d3' : '#fff', color: previewDevice === 'mobile' ? '#fff' : '#334155' }}
                      >
                        Mobile
                      </button>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 999, background: generated ? '#dcfce7' : '#f1f5f9', color: generated ? '#166534' : '#475569' }}>
                      {generated ? 'AI Populated' : 'Template Ready'}
                    </span>
                  </div>
                </div>

                <div style={{ background: '#f1faff', padding: 16, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ padding: '8px 12px', background: '#fff', borderRadius: 6, border: '1px solid #e2e8f0', marginBottom: 12, fontSize: 12 }}>
                    <span style={{ color: '#64748b' }}>Subject: </span>
                    <strong>{generated?.subject || 'Enter subject or generate from brief...'}</strong>
                  </div>

                  <div style={{ maxWidth: previewDevice === 'mobile' ? 375 : 600, margin: '0 auto', background: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif', color: '#3b3f44', borderRadius: 16, overflow: 'hidden', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(15,23,42,0.06)', transition: 'max-width 0.2s ease' }}>
                    {/* Dynamic Editable Header Banner */}
                    <a
                      href="https://snssquare.com/"
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        backgroundColor: '#0c4ae2',
                        backgroundImage: 'url(/assets/ijqglj.png)',
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        padding: previewDevice === 'mobile' ? '14px 16px' : '24px 32px 24px 24px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: previewDevice === 'mobile' ? 10 : 16,
                        textDecoration: 'none',
                      }}
                    >
                      <img
                        src="/assets/coeq7l.png"
                        alt="SNS Square"
                        style={{ width: previewDevice === 'mobile' ? 54 : 80, height: 'auto', display: 'block', flexShrink: 0 }}
                      />
                      <div style={{ textAlign: 'right', color: '#ffffff' }}>
                        <div style={{ fontSize: previewDevice === 'mobile' ? 16 : 22, fontWeight: 600, lineHeight: 1.25 }}>
                          {generated?.header_title || 'Email Preview'}
                        </div>
                        <div style={{ fontSize: previewDevice === 'mobile' ? 11 : 13, color: '#dbeafe', marginTop: 4, fontWeight: 500 }}>
                          {generated?.header_subtitle || 'Generate content via SNS Workbench'}
                        </div>
                      </div>
                    </a>

                    <div style={{ padding: '20px 28px 24px 28px', background: '#ffffff' }}>
                      {renderPreviewImgs('before_greeting')}
                      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1F2D3D', margin: '0 0 14px 0' }}>
                        {greeting || (recipientName ? `Hello ${recipientName},` : '')}
                      </h1>
                      <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 14px 0', color: generated?.hero_body_1 ? '#3b3f44' : '#94a3b8' }}>
                        {generated?.hero_body_1 || 'Your opening paragraph will appear here after you type or generate from your brief.'}
                      </p>
                      {renderPreviewImgs('after_intro')}
                      {generated?.hero_body_2 && (
                        <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 16px 0' }}>
                          {generated.hero_body_2}
                        </p>
                      )}
                      {renderPreviewImgs('after_body2')}
                      {generated?.hero_body_3 && (
                        <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 16px 0' }}>
                          {generated.hero_body_3}
                        </p>
                      )}
                      {generated?.hero_body_4 && (
                        <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 16px 0' }}>
                          {generated.hero_body_4}
                        </p>
                      )}
                      {renderPreviewImgs('after_body3')}
                      <img
                        src="https://res.cloudinary.com/dvbdszqaq/image/upload/v1774519203/Square_Logo_signature_cjlxbi.png"
                        alt="SNS Square Signature"
                        style={{ width: 180, display: 'block', marginTop: 12 }}
                      />
                    </div>
                    <div style={{ height: 14, background: '#f1faff' }} />

                    {(generated?.headline || generated?.section2_intro || (generated?.pillars && generated.pillars.length > 0) || images.some((i) => ['before_headline', 'before_pillars', 'after_pillars'].includes(i.placement))) && (
                      <div style={{ padding: '12px 28px 20px 28px', background: '#ffffff' }}>
                        {renderPreviewImgs('before_headline')}
                        {generated?.headline && (
                          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#064EE3', margin: '0 0 12px 0' }}>
                            {generated.headline}
                          </h2>
                        )}
                        {generated?.section2_intro && (
                          <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 14px 0', color: '#3b3f44' }}>
                            {generated.section2_intro}
                          </p>
                        )}
                        {renderPreviewImgs('before_pillars')}
                        {generated?.pillars && generated.pillars.length > 0 && (
                          <ul style={{ listStyleType: 'square', paddingLeft: 20, margin: '0 0 16px 0', fontSize: 14.5, lineHeight: 1.65 }}>
                            {generated.pillars.map((p, idx) => (
                              <li
                                key={idx}
                                style={{ marginBottom: 6 }}
                                dangerouslySetInnerHTML={{
                                  __html: p.replace(/^(?:<strong>)?\s*Bold\s+[^:<]*?Title\s*\d*\s*:?\s*(?:<\/strong>)?\s*/i, ''),
                                }}
                              />
                            ))}
                          </ul>
                        )}
                        {renderPreviewImgs('after_pillars')}
                        <hr style={{ border: 0, borderTop: '1px solid #c0c0c0', margin: '16px 0' }} />
                      </div>
                    )}
                    {(generated?.cta_heading || generated?.cta_body || generated?.closing_body || generated?.closing_tagline || images.some((i) => ['before_cta', 'after_cta_body', 'after_cta_button', 'before_closing', 'after_closing'].includes(i.placement))) && (
                      <>
                        <div style={{ height: 14, background: '#f1faff' }} />
                        <div style={{ padding: '20px 28px', background: '#ffffff' }}>
                          {renderPreviewImgs('before_cta')}
                          {generated?.cta_heading && (
                            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#064EE3', margin: '0 0 10px 0' }}>
                              {generated.cta_heading}
                            </h2>
                          )}
                          {generated?.cta_body && (
                            <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 16px 0', color: '#3b3f44' }}>
                              {generated.cta_body}
                            </p>
                          )}
                          {renderPreviewImgs('after_cta_body')}
                          {ctaUrl.trim() && ctaText.trim() && (
                            <div style={{ margin: '0 0 18px 0' }}>
                              <a
                                href={ctaUrl.trim()}
                                target="_blank"
                                rel="noreferrer"
                                style={{ display: 'inline-block', width: '100%', textAlign: 'center', background: '#0f172a', color: '#ffffff', fontWeight: 700, fontSize: 14, padding: '12px 18px', borderRadius: 6, boxSizing: 'border-box', textDecoration: 'none' }}
                              >
                                {ctaText.trim()}
                              </a>
                            </div>
                          )}
                          {renderPreviewImgs('after_cta_button')}
                          {(generated?.closing_body || generated?.closing_tagline || images.some((i) => ['before_closing', 'after_closing'].includes(i.placement))) && (
                            <>
                              {renderPreviewImgs('before_closing')}
                              <img
                                src="/assets/square-logo.png"
                                alt="SNS Square"
                                onError={(e) => {
                                  e.currentTarget.src =
                                    'https://res.cloudinary.com/dvbdszqaq/image/upload/c_crop,x_0,y_0,w_96,h_99/v1774519203/Square_Logo_signature_cjlxbi.png';
                                }}
                                style={{ width: 28, height: 28, display: 'block', marginBottom: 16 }}
                              />
                              {generated?.closing_body && (
                                <p style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 16px 0', color: '#3b3f44' }}>
                                  {generated.closing_body}
                                </p>
                              )}
                              {generated?.closing_tagline && (
                                <p style={{ fontSize: 14.5, fontWeight: 700, color: '#1e293b', margin: 0 }}>
                                  {generated.closing_tagline}
                                </p>
                              )}
                              {renderPreviewImgs('after_closing')}
                            </>
                          )}
                        </div>
                      </>
                    )}

                    {previewDevice === 'mobile' ? (
                      <a href="https://snssquare.com/gcc" target="_blank" rel="noreferrer" style={{ display: 'block' }}>
                        <img
                          src="/assets/mobile-footer.png"
                          alt="SNS Square Mobile Footer"
                          style={{ width: '100%', display: 'block' }}
                        />
                      </a>
                    ) : (
                      <>
                        <a href="https://snssquare.com/gcc" target="_blank" rel="noreferrer">
                          <img
                            src="https://img.mailinblue.com/10439792/images/content_library/original/6a44e5577b2c32176dd0cc12.png"
                            alt="SNS Square GCC"
                            style={{ width: '100%', display: 'block' }}
                          />
                        </a>

                        <div style={{ background: '#020617', color: '#ffffff', padding: '28px 24px 32px 24px', textAlign: 'center', fontSize: 13.5 }}>
                          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginBottom: 18 }}>
                            <a href="https://snssquare.com/" target="_blank" rel="noreferrer" aria-label="Website" style={{ width: 32, height: 32, borderRadius: '50%', background: '#ffffff', color: '#020617', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
                            </a>
                            <a href="https://in.linkedin.com/company/snssquare" target="_blank" rel="noreferrer" aria-label="LinkedIn" style={{ width: 32, height: 32, borderRadius: '50%', background: '#ffffff', color: '#020617', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" /></svg>
                            </a>
                            <a href="https://www.youtube.com/@snssquare" target="_blank" rel="noreferrer" aria-label="YouTube" style={{ width: 32, height: 32, borderRadius: '50%', background: '#ffffff', color: '#020617', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.94C17.93 4.8 12 4.8 12 4.8s-5.93 0-7.64.45a2.75 2.75 0 0 0-1.94 1.94A28.7 28.7 0 0 0 2 12a28.7 28.7 0 0 0 .42 4.81 2.75 2.75 0 0 0 1.94 1.94c1.71.45 7.64.45 7.64.45s5.93 0 7.64-.45a2.75 2.75 0 0 0 1.94-1.94A28.7 28.7 0 0 0 22 12a28.7 28.7 0 0 0-.42-4.81zM10 15.2V8.8l5.2 3.2-5.2 3.2z" /></svg>
                            </a>
                            <a href="https://www.instagram.com/squaresns/" target="_blank" rel="noreferrer" aria-label="Instagram" style={{ width: 32, height: 32, borderRadius: '50%', background: '#ffffff', color: '#020617', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" y1="6.5" x2="17.51" y2="6.5" /></svg>
                            </a>
                            <a href="https://x.com/snssquare" target="_blank" rel="noreferrer" aria-label="X" style={{ width: 32, height: 32, borderRadius: '50%', background: '#ffffff', color: '#020617', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
                            </a>
                          </div>
                          <p style={{ margin: '0 0 6px 0', color: '#cbd5e1' }}>
                            You have received this email as a registered user of SNS Square
                          </p>
                          <p style={{ margin: '0 0 20px 0', color: '#cbd5e1' }}>
                            You can unsubscribe from these emails <span style={{ color: '#ffffff', textDecoration: 'underline' }}>here</span>
                          </p>
                          <a href="https://snssquare.com/" target="_blank" rel="noreferrer" style={{ display: 'inline-block', marginBottom: 18 }}>
                            <img
                              src="https://res.cloudinary.com/dvbdszqaq/image/upload/v1774518725/SQ_White_1_w0x6vf.png"
                              alt="SNS Square"
                              style={{ width: 120, margin: '0 auto', display: 'block' }}
                            />
                          </a>
                          <div style={{ color: '#f8fafc', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                            BLOCK-L, Embassy TechVillage
                          </div>
                          <a
                            href="https://maps.google.com/?q=BLOCK-L+Embassy+TechVillage+Bengaluru+560103"
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#60a5fa', fontSize: 12.5, lineHeight: 1.5, textDecoration: 'underline' }}
                          >
                            Outer Ring Road, Devarabisanahalli, Bellandur<br />
                            Bengaluru, Karnataka 560103, India
                          </a>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activePage === 'audience' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
              <div className="card" style={{ minWidth: 0, padding: 20, background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Contacts</h2>
                    <span style={{ color: '#64748b', fontSize: 12.5 }}>{contacts.length} total · {filteredContacts.length} shown</span>
                  </div>
                  <div style={{ display: 'flex', flex: '1 1 auto', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <input aria-label="Search contacts" placeholder="Search name, email, company" value={contactSearch} onChange={(event) => { setContactSearch(event.target.value); setContactPage(1); }} style={{ flex: '1 1 200px', maxWidth: 360, height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, boxSizing: 'border-box' }} />
                    <select aria-label="Filter contacts" value={contactFilter} onChange={(event) => { setContactFilter(event.target.value as typeof contactFilter); setContactPage(1); }} style={{ height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, background: '#fff' }}><option value="all">All status</option><option value="active">Active</option><option value="suppressed">Suppressed</option><option value="not-opted-in">Not opted in</option></select>
                    <select aria-label="Sort contacts" value={contactSort} onChange={(event) => { setContactSort(event.target.value as typeof contactSort); setContactPage(1); }} style={{ height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, background: '#fff' }}><option value="name">Sort: Name</option><option value="company">Sort: Company</option><option value="email">Sort: Email</option></select>
                    <div style={{ position: 'relative' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 36, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        onClick={() => setShowImportExportMenu((v) => !v)}
                      >
                        Import / Export <span style={{ fontSize: 10 }}>▾</span>
                      </button>
                      {showImportExportMenu && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '100%',
                            right: 0,
                            marginTop: 4,
                            minWidth: 185,
                            background: '#fff',
                            border: '1px solid #cbd5e1',
                            borderRadius: 8,
                            boxShadow: '0 10px 25px rgba(15,23,42,0.12)',
                            zIndex: 30,
                            padding: 6,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setShowImportExportMenu(false);
                              const headers = ['Name', 'Email', 'Phone', 'Company', 'Role', 'Sector', 'City', 'State', 'Country', 'Location', 'Website', 'Status'];
                              const rows = filteredContacts.map((c: any) => [
                                c.name || '',
                                c.email || '',
                                c.phone || '',
                                c.company || '',
                                c.role || '',
                                c.sector || '',
                                c.city || '',
                                c.state || '',
                                c.country || '',
                                c.location || '',
                                c.website || '',
                                c.suppressed ? 'Opted Out' : 'Opted In',
                              ]);
                              const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
                              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `contacts-${new Date().toISOString().slice(0, 10)}.csv`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a' }}
                          >
                            Export CSV
                          </button>
                          <button
                            type="button"
                            onClick={() => { setShowImportExportMenu(false); setShowSheetsSyncModal(true); }}
                            style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a' }}
                          >
                            Import from Sheets
                          </button>
                          <button
                            type="button"
                            disabled={isSyncingSheets}
                            onClick={async () => {
                              setShowImportExportMenu(false);
                              if (!sheetUrl.trim()) {
                                setShowSheetsSyncModal(true);
                                return;
                              }
                              setIsSyncingSheets(true);
                              try {
                                const res = await api.syncSheets(sheetUrl.trim());
                                await loadProtectedData();
                                showToast('success', `Re-synced ${res.imported ?? 0} contact(s) from Google Sheets.`);
                              } catch (err: any) {
                                showToast('error', err?.message || 'Failed to re-sync Google Sheets.');
                              } finally {
                                setIsSyncingSheets(false);
                              }
                            }}
                            style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a' }}
                          >
                            {isSyncingSheets ? 'Syncing…' : 'Re-sync Sheets'}
                          </button>
                          <label style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, borderRadius: 6, cursor: isSyncingSheets || !canWrite ? 'not-allowed' : 'pointer', color: '#0f172a', opacity: isSyncingSheets || !canWrite ? 0.5 : 1 }}>
                            Import CSV
                            <input
                              type="file"
                              accept=".csv,text/csv"
                              disabled={isSyncingSheets || !canWrite}
                              style={{ display: 'none' }}
                              onChange={async (e) => {
                                setShowImportExportMenu(false);
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setIsSyncingSheets(true);
                                try {
                                  const text = await file.text();
                                  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                                  if (lines.length < 2) {
                                    showToast('error', 'CSV must include a header row and at least one contact.');
                                    return;
                                  }
                                  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
                                  const idx = (name: string) => headers.findIndex((h) => h === name || h.includes(name));
                                  const nameIdx = idx('name');
                                  const emailIdx = idx('email');
                                  if (emailIdx === -1) {
                                    showToast('error', 'CSV must include an email column.');
                                    return;
                                  }
                                  const companyIdx = idx('company');
                                  const roleIdx = idx('role') >= 0 ? idx('role') : idx('designation');
                                  const sectorIdx = idx('sector') >= 0 ? idx('sector') : idx('industry');
                                  const locationIdx = idx('location');
                                  const phoneIdx = idx('phone') >= 0 ? idx('phone') : idx('mobile');
                                  const cityIdx = idx('city');
                                  const stateIdx = idx('state');
                                  const countryIdx = idx('country');
                                  const websiteIdx = idx('website');
                                  let imported = 0;
                                  for (const line of lines.slice(1)) {
                                    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
                                    const email = cols[emailIdx];
                                    if (!email) continue;
                                    await api.addContact({
                                      name: (nameIdx >= 0 ? cols[nameIdx] : '') || email.split('@')[0],
                                      email,
                                      company: companyIdx >= 0 ? cols[companyIdx] || '' : '',
                                      role: roleIdx >= 0 ? cols[roleIdx] || '' : '',
                                      sector: sectorIdx >= 0 ? cols[sectorIdx] || '' : '',
                                      location: (locationIdx >= 0 ? cols[locationIdx] : '') || (countryIdx >= 0 ? cols[countryIdx] : '') || '',
                                      phone: phoneIdx >= 0 ? cols[phoneIdx] || '' : '',
                                      city: cityIdx >= 0 ? cols[cityIdx] || '' : '',
                                      state: stateIdx >= 0 ? cols[stateIdx] || '' : '',
                                      country: countryIdx >= 0 ? cols[countryIdx] || '' : '',
                                      website: websiteIdx >= 0 ? cols[websiteIdx] || '' : '',
                                    } as any);
                                    imported += 1;
                                  }
                                  const c = await api.getContacts();
                                  setContacts(c.contacts || []);
                                  showToast('success', `Imported ${imported} contact(s) from CSV.`);
                                } catch (err) {
                                  showToast('error', (err as Error).message);
                                } finally {
                                  setIsSyncingSheets(false);
                                  e.target.value = '';
                                }
                              }}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      title={Object.values(unmaskedContactIds).some(Boolean) ? 'Mask all sensitive fields' : 'Unmask all sensitive fields'}
                      aria-label={Object.values(unmaskedContactIds).some(Boolean) ? 'Mask All' : 'Unmask All'}
                      style={{ height: 36, width: 36, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      onClick={() => {
                        const allKeys: Record<string, boolean> = {};
                        const anyUnmasked = Object.values(unmaskedContactIds).some(Boolean);
                        if (!anyUnmasked) {
                          visibleContacts.forEach((c: any) => {
                            const rk = String(c._id || c.email);
                            allKeys[`${rk}:email`] = true;
                            allKeys[`${rk}:phone`] = true;
                            allKeys[`${rk}:location`] = true;
                          });
                        }
                        setUnmaskedContactIds(anyUnmasked ? {} : allKeys);
                      }}
                    >
                      {Object.values(unmaskedContactIds).some(Boolean) ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                    <button type="button" className="btn btn-primary" style={{ height: 36, display: 'inline-flex', alignItems: 'center' }} disabled={!canWrite} onClick={() => setShowAddContactModal(true)}>Add Contact</button>
                  </div>
                </div>
                {/* Audience Segments */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12, alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b', marginRight: 4 }}>Segments:</span>
                  <button
                    type="button"
                    onClick={() => { setContactFilter('all'); setContactSearch(''); setContactPage(1); }}
                    style={{ padding: '4px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, border: '1px solid #cbd5e1', cursor: 'pointer', background: contactFilter === 'all' && !contactSearch ? '#2563eb' : '#fff', color: contactFilter === 'all' && !contactSearch ? '#fff' : '#334155' }}
                  >
                    All ({contacts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => { setContactFilter('active'); setContactSearch(''); setContactPage(1); }}
                    style={{ padding: '4px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, border: '1px solid #cbd5e1', cursor: 'pointer', background: contactFilter === 'active' && !contactSearch ? '#059669' : '#fff', color: contactFilter === 'active' && !contactSearch ? '#fff' : '#334155' }}
                  >
                    Opted In ({contacts.filter((c) => c.optIn && !c.suppressed).length})
                  </button>
                  {Array.from(new Set(contacts.map((c) => c.location).filter(Boolean))).sort().map((loc) => {
                    const count = contacts.filter((c) => c.location === loc).length;
                    const active = contactSearch.toLowerCase() === String(loc).toLowerCase();
                    return (
                      <button
                        key={String(loc)}
                        type="button"
                        onClick={() => { setContactFilter('all'); setContactSearch(String(loc)); setContactPage(1); }}
                        style={{ padding: '4px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, border: '1px solid #cbd5e1', cursor: 'pointer', background: active ? '#2563eb' : '#f8fafc', color: active ? '#fff' : '#334155' }}
                      >
                        {loc} ({count})
                      </button>
                    );
                  })}
                </div>
                {selectedContactEmails.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '10px 14px', marginBottom: 12, borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#1e3a8a' }}>
                      {selectedContactEmails.length} contact(s) selected
                    </span>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: '5px 11px', fontSize: 12 }}
                        onClick={() => {
                          setRecipientMode('multiple');
                          setSelectedBatchEmails(selectedContactEmails);
                          setActivePage('studio');
                        }}
                      >
                        Send Newsletter
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 11px', fontSize: 12 }}
                        onClick={() => {
                          setRecipientMode('multiple');
                          setSelectedBatchEmails(selectedContactEmails);
                          setActivePage('occasion');
                        }}
                      >
                        Send Festival Wish
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 11px', fontSize: 12, color: '#b91c1c', borderColor: '#fecaca' }}
                        disabled={!canWrite}
                        onClick={async () => {
                          if (!window.confirm(`Unsubscribe ${selectedContactEmails.length} selected contact(s)?`)) return;
                          try {
                            for (const em of selectedContactEmails) {
                              const found = contacts.find((x: any) => x.email === em);
                              if (found) await api.addContact({ ...found, optIn: false, suppressed: true } as any);
                            }
                            setSelectedContactEmails([]);
                            await loadProtectedData();
                            showToast('success', 'Selected contacts unsubscribed.');
                          } catch (err: any) {
                            showToast('error', err?.message || 'Failed to unsubscribe selected contacts.');
                          }
                        }}
                      >
                        Unsubscribe
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() => setSelectedContactEmails([])}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
                <div style={{ overflowX: 'auto' }}>
                  <table className="contacts-table" style={{ width: '100%', minWidth: 780, fontSize: 12.5, borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                        <th style={{ padding: '10px 8px 10px 0', width: 28 }}>
                          <input
                            type="checkbox"
                            aria-label="Select all visible contacts"
                            checked={visibleContacts.length > 0 && visibleContacts.every((c: any) => selectedContactEmails.includes(c.email))}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedContactEmails(Array.from(new Set([...selectedContactEmails, ...visibleContacts.map((c: any) => c.email)])));
                              } else {
                                const visSet = new Set(visibleContacts.map((c: any) => c.email));
                                setSelectedContactEmails((prev) => prev.filter((em) => !visSet.has(em)));
                              }
                            }}
                          />
                        </th>
                        {(['email', 'phone'] as const).map((col) => {
                          const label = col === 'email' ? 'Contact' : 'Phone';
                          const allOpen = visibleContacts.length > 0 && visibleContacts.every((c: any) => unmaskedContactIds[`${String(c._id || c.email)}:${col}`]);
                          const toggleCol = () => setUnmaskedContactIds((prev) => {
                            const next = { ...prev };
                            visibleContacts.forEach((c: any) => { next[`${String(c._id || c.email)}:${col}`] = !allOpen; });
                            return next;
                          });
                          return (
                            <th key={col} style={{ padding: '10px' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <span>{label}</span>
                                <button type="button" aria-label={allOpen ? `Mask all ${label}` : `Reveal all ${label}`} onClick={toggleCol} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center' }}>
                                  {allOpen ? <EyeOff size={12} /> : <Eye size={12} />}
                                </button>
                              </span>
                            </th>
                          );
                        })}
                        <th style={{ padding: '10px' }}>Company</th>
                        <th style={{ padding: '10px' }}>Role</th>
                        <th style={{ padding: '10px' }}>Industry</th>
                        {(['location'] as const).map((col) => {
                          const label = 'Location';
                          const allOpen = visibleContacts.length > 0 && visibleContacts.every((c: any) => unmaskedContactIds[`${String(c._id || c.email)}:${col}`]);
                          const toggleCol = () => setUnmaskedContactIds((prev) => {
                            const next = { ...prev };
                            visibleContacts.forEach((c: any) => { next[`${String(c._id || c.email)}:${col}`] = !allOpen; });
                            return next;
                          });
                          return (
                            <th key={col} style={{ padding: '10px' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <span>{label}</span>
                                <button type="button" aria-label={allOpen ? `Mask all ${label}` : `Reveal all ${label}`} onClick={toggleCol} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center' }}>
                                  {allOpen ? <EyeOff size={12} /> : <Eye size={12} />}
                                </button>
                              </span>
                            </th>
                          );
                        })}
                        <th style={{ padding: '10px' }}>Status</th>
                        <th style={{ padding: '10px 0 10px 10px', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleContacts.map((c: any) => {
                        const rowKey = String(c._id || c.email);
                        const emailOpen = Boolean(unmaskedContactIds[`${rowKey}:email`]);
                        const phoneOpen = Boolean(unmaskedContactIds[`${rowKey}:phone`]);
                        const cityOpen = Boolean(unmaskedContactIds[`${rowKey}:city`]);
                        const stateOpen = Boolean(unmaskedContactIds[`${rowKey}:state`]);
                        const locOpen = Boolean(unmaskedContactIds[`${rowKey}:location`]);
                        const toggleField = (field: 'email' | 'phone' | 'city' | 'state' | 'location') =>
                          setUnmaskedContactIds((prev) => ({ ...prev, [`${rowKey}:${field}`]: !prev[`${rowKey}:${field}`] }));
                        const rawEmail = String(c.email || '');
                        const [eUser, eDom] = rawEmail.split('@');
                        const maskedEmail = eDom ? `${(eUser || '').slice(0, 2)}••••@${eDom}` : '••••••';
                        const rawPhone = String(c.phone || '');
                        const maskedPhone = rawPhone ? `${rawPhone.slice(0, 3)} ••••• ${rawPhone.slice(-3)}` : '';
                        const rawLoc =
                          [c.city, c.state, c.country && c.country !== 'UNKNOWN' ? c.country : (c.location && c.location !== 'UNKNOWN' ? c.location : '')]
                            .filter((x) => x && x !== 'UNKNOWN')
                            .filter((v, i, a) => a.indexOf(v) === i)
                            .join(', ') || 'UNKNOWN';
                        return (
                        <tr
                          key={rowKey}
                          onMouseEnter={() => setHoveredContactRow(rowKey)}
                          onMouseLeave={() => setHoveredContactRow((prev) => (prev === rowKey ? null : prev))}
                          style={{ borderBottom: '1px solid #f1f5f9' }}
                        >
                          <td style={{ padding: '12px 8px 12px 0' }}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${c.name || c.email}`}
                              checked={selectedContactEmails.includes(c.email)}
                              onChange={(e) => {
                                setSelectedContactEmails((prev) =>
                                  e.target.checked ? [...prev, c.email] : prev.filter((em) => em !== c.email)
                                );
                              }}
                            />
                          </td>
                          <td data-label="Contact" style={{ padding: '12px 10px', fontWeight: 600 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: '50%',
                                  background: '#e0e7ff',
                                  color: '#3730a3',
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {String(c.name || c.email || '?').trim().split(/\s+/).slice(0, 2).map((p: string) => p[0]?.toUpperCase() || '').join('') || '?'}
                              </span>
                              <div>
                                <button type="button" onClick={() => setSelectedContact(c)} style={{ border: 0, background: 'transparent', color: '#0176d3', font: 'inherit', fontWeight: 650, cursor: 'pointer', padding: 0, textAlign: 'left' }}>{c.name || '—'}</button>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#64748b', fontSize: 11.5, fontWeight: 400, marginTop: 2 }}>
                                  <span>{emailOpen ? rawEmail : maskedEmail}</span>
                                  <button type="button" aria-label={emailOpen ? 'Mask email' : 'Reveal email'} onClick={() => toggleField('email')} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center', opacity: hoveredContactRow === rowKey || emailOpen ? 1 : 0, transition: 'opacity 150ms ease' }}>
                                    {emailOpen ? <EyeOff size={12} /> : <Eye size={12} />}
                                  </button>
                                </div>
                              </div>
                            </div>
                            {c.__duplicate && <span style={{ display: 'inline-block', marginTop: 3, padding: '2px 6px', borderRadius: 999, background: '#fef2f2', color: '#b91c1c', fontSize: 9.5, fontWeight: 700 }}>DUPLICATE EMAIL</span>}
                          </td>
                          <td data-label="Phone" style={{ padding: '12px 10px', color: '#475569', whiteSpace: 'nowrap' }}>
                            {rawPhone ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <span>{phoneOpen ? rawPhone : maskedPhone}</span>
                                <button type="button" aria-label={phoneOpen ? 'Mask phone' : 'Reveal phone'} onClick={() => toggleField('phone')} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center', opacity: hoveredContactRow === rowKey || phoneOpen ? 1 : 0, transition: 'opacity 150ms ease' }}>
                                  {phoneOpen ? <EyeOff size={12} /> : <Eye size={12} />}
                                </button>
                              </span>
                            ) : '—'}
                          </td>
                          <td data-label="Company" style={{ padding: '12px 10px', color: '#475569' }}>
                            {c.company || '—'}
                            {c.website && (
                              <div style={{ marginTop: 2, fontSize: 11.5 }}>
                                <a href={/^https?:\/\//i.test(c.website) ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'none' }}>
                                  {c.website}
                                </a>
                              </div>
                            )}
                          </td>
                          <td data-label="Role" style={{ padding: '12px 10px', color: '#475569' }}>{c.role || '—'}</td>
                          <td data-label="Industry" style={{ padding: '12px 10px', color: '#475569' }}>{c.sector && c.sector !== 'None' ? c.sector : '—'}</td>
                          <td data-label="Location" style={{ padding: '12px 10px', color: '#475569' }}>
                            {rawLoc === 'UNKNOWN' ? 'UNKNOWN' : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <span>{locOpen ? rawLoc : '••••••'}</span>
                                <button type="button" aria-label={locOpen ? 'Mask location' : 'Reveal location'} onClick={() => toggleField('location')} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center', opacity: hoveredContactRow === rowKey || locOpen ? 1 : 0, transition: 'opacity 150ms ease' }}>
                                  {locOpen ? <EyeOff size={12} /> : <Eye size={12} />}
                                </button>
                              </span>
                            )}
                          </td>
                          <td data-label="Status" style={{ padding: '12px 10px' }}>
                            <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: c.suppressed ? '#fef2f2' : '#ecfdf5', color: c.suppressed ? '#b91c1c' : '#065f46' }}>
                              {c.suppressed ? 'Opted Out' : 'Opted In'}
                            </span>
                          </td>
                          <td data-label="Actions" style={{ padding: '12px 0 12px 10px', textAlign: 'right', whiteSpace: 'nowrap', position: 'relative' }}>
                            <button
                              type="button"
                              aria-label="Contact actions"
                              onClick={() => setOpenContactMenuId((prev) => (prev === rowKey ? null : rowKey))}
                              style={{ padding: '4px 10px', fontSize: 15, fontWeight: 700, border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', color: '#475569', cursor: 'pointer', lineHeight: 1 }}
                            >
                              ⋯
                            </button>
                            {openContactMenuId === rowKey && (
                              <div
                                style={{
                                  position: 'absolute',
                                  right: 0,
                                  top: '100%',
                                  marginTop: 2,
                                  minWidth: 120,
                                  background: '#fff',
                                  border: '1px solid #cbd5e1',
                                  borderRadius: 8,
                                  boxShadow: '0 10px 25px rgba(15,23,42,0.12)',
                                  zIndex: 30,
                                  padding: 4,
                                  display: 'flex',
                                  flexDirection: 'column',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenContactMenuId(null);
                                    setEditingContact({
                                      name: c.name || '',
                                      email: c.email || '',
                                      company: c.company || '',
                                      role: c.role || '',
                                      location: c.location && c.location !== 'UNKNOWN' ? c.location : '',
                                      sector: c.sector || '',
                                      phone: c.phone || '',
                                      city: c.city && c.city !== 'UNKNOWN' ? c.city : '',
                                      state: c.state && c.state !== 'UNKNOWN' ? c.state : '',
                                      country: c.country && c.country !== 'UNKNOWN' ? c.country : (c.location && c.location !== 'UNKNOWN' ? c.location : ''),
                                      website: c.website || '',
                                      status: c.suppressed ? 'Opted Out' : 'Opted In',
                                    });
                                  }}
                                  style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a' }}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={!canWrite}
                                  onClick={async () => {
                                    setOpenContactMenuId(null);
                                    if (!window.confirm(`Delete ${c.email} from contacts?`)) return;
                                    setDeletingContactEmail(c.email);
                                    try {
                                      await api.deleteContact(c.email);
                                      await loadProtectedData();
                                      showToast('success', `Deleted ${c.name} from contacts.`);
                                    } catch (err: any) {
                                      showToast('error', err.message || 'Failed to delete contact.');
                                    } finally {
                                      setDeletingContactEmail(null);
                                    }
                                  }}
                                  style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: canWrite ? 'pointer' : 'not-allowed', color: '#dc2626' }}
                                >
                                  {deletingContactEmail === c.email ? 'Deleting…' : 'Delete'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination page={safeContactPage} total={filteredContacts.length} onPageChange={setContactPage} />
              </div>

              {showSheetsSyncModal && (
                <div role="presentation" onClick={() => setShowSheetsSyncModal(false)} onKeyDown={(e) => { if (e.key === 'Escape') setShowSheetsSyncModal(false); }} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
                  <div role="dialog" aria-modal="true" aria-labelledby="sheets-sync-title" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 520, padding: 22, background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(15,23,42,.15)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <h2 id="sheets-sync-title" style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Import from Google Sheets</h2>
                      <button type="button" aria-label="Close" onClick={() => setShowSheetsSyncModal(false)} style={{ border: 0, background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#64748b' }}>×</button>
                    </div>
                    <p style={{ fontSize: 12.5, color: '#64748b', margin: '0 0 14px' }}>
                      Paste your Google Sheets CSV export URL or Apps Script `/exec` URL to import contacts.
                    </p>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 6 }}>Google Sheets URL</label>
                    <input
                      type="url"
                      autoFocus
                      placeholder="https://docs.google.com/spreadsheets/d/.../export?format=csv"
                      value={sheetUrl}
                      onChange={(e) => setSheetUrl(e.target.value)}
                      style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, marginBottom: 16 }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setShowSheetsSyncModal(false)}>Cancel</button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          if (!sheetUrl.trim().startsWith('http')) {
                            showToast('error', 'Enter a valid Google Sheets URL first.');
                            return;
                          }
                          window.open(sheetUrl.trim().replace(/\/export.*$/, '/edit?usp=sharing'), '_blank', 'noreferrer');
                        }}
                      >
                        Open Sheet
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isSyncingSheets || !canWrite}
                        onClick={async () => {
                          if (!sheetUrl.trim().startsWith('http')) {
                            showToast('error', 'Enter a valid Google Sheets URL.');
                            return;
                          }
                          setIsSyncingSheets(true);
                          try {
                            const res = await api.syncSheets(sheetUrl.trim());
                            const c = await api.getContacts();
                            setContacts(c.contacts || []);
                            showToast('success', `Synced ${res.imported} contact(s) from Google Sheets.`);
                            setShowSheetsSyncModal(false);
                          } catch (err) {
                            showToast('error', (err as Error).message);
                          } finally {
                            setIsSyncingSheets(false);
                          }
                        }}
                      >
                        {isSyncingSheets ? 'Syncing...' : 'Sync Google Sheets'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {showAddContactModal && (
                <div role="presentation" onClick={() => setShowAddContactModal(false)} onKeyDown={(e) => { if (e.key === 'Escape') setShowAddContactModal(false); }} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const loc = newContact.country || [newContact.city, newContact.state, newContact.country].filter(Boolean).join(', ') || newContact.location;
                        await api.addContact({
                          ...newContact,
                          location: loc,
                          optIn: newContact.status !== 'Opted Out',
                          suppressed: newContact.status === 'Opted Out',
                        } as any);
                        setNewContact({ name: '', email: '', company: '', role: '', location: '', sector: '', phone: '', city: '', state: '', country: '', website: '', status: 'Opted In' });
                        await loadProtectedData();
                        showToast('success', 'Contact saved to MongoDB & Google Sheets.');
                        setShowAddContactModal(false);
                      } catch (err: any) {
                        showToast('error', err.message || 'Failed to save contact.');
                      }
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{ width: '100%', maxWidth: 640, maxHeight: '92vh', overflowY: 'auto', padding: 24, background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(15,23,42,.15)', display: 'flex', flexDirection: 'column', gap: 16 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
                      <div>
                        <h2 style={{ fontSize: 17, fontWeight: 750, margin: 0, color: '#0f172a' }}>Add New Contact</h2>
                        <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64748b' }}>Enter contact details. Saved to MongoDB &amp; synced with Google Sheets.</p>
                      </div>
                      <button type="button" aria-label="Close" onClick={() => setShowAddContactModal(false)} style={{ border: 0, background: 'transparent', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>×</button>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#0f172a', textTransform: 'uppercase', marginBottom: 10 }}>Contact Information</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Full Name <span style={{ color: '#dc2626' }}>*</span></label>
                          <input required autoFocus placeholder="Enter full name" value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Designation / Job Title</label>
                          <input placeholder="Enter job title" value={newContact.role} onChange={(e) => setNewContact({ ...newContact, role: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Company</label>
                          <input placeholder="Enter company name" value={newContact.company} onChange={(e) => setNewContact({ ...newContact, company: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Sector / Industry</label>
                          <input placeholder="Enter industry or sector" value={newContact.sector} onChange={(e) => setNewContact({ ...newContact, sector: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#0f172a', textTransform: 'uppercase', marginBottom: 10 }}>Contact Details</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Work Email <span style={{ color: '#dc2626' }}>*</span></label>
                          <input required type="email" placeholder="name@company.com" value={newContact.email} onChange={(e) => setNewContact({ ...newContact, email: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Phone / Mobile</label>
                          <input type="tel" placeholder="+91 98765 43210" value={newContact.phone} onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#0f172a', textTransform: 'uppercase', marginBottom: 10 }}>Location &amp; Online Presence</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>City</label>
                          <input placeholder="City" value={newContact.city} onChange={(e) => setNewContact({ ...newContact, city: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>State</label>
                          <input placeholder="State / Province" value={newContact.state} onChange={(e) => setNewContact({ ...newContact, state: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Country</label>
                          <input placeholder="Country" value={newContact.country} onChange={(e) => setNewContact({ ...newContact, country: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Company Website</label>
                          <input placeholder="https://company.com" value={newContact.website} onChange={(e) => setNewContact({ ...newContact, website: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Initial Status</label>
                          <select value={newContact.status} onChange={(e) => setNewContact({ ...newContact, status: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, background: '#fff' }}>
                            <option value="Opted In">Opted In</option>
                            <option value="Opted Out">Opted Out</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setShowAddContactModal(false)}>Cancel</button>
                      <button type="submit" className="btn btn-primary" disabled={!canWrite}>Save Contact</button>
                    </div>
                  </form>
                </div>
              )}

              {selectedContact && <div role="presentation" onClick={() => setSelectedContact(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}><section role="dialog" aria-modal="true" aria-labelledby="contact-detail-title" onClick={(event) => event.stopPropagation()} style={{ width: 'min(100%, 620px)', maxHeight: '90vh', overflowY: 'auto', padding: 22, borderRadius: 14, background: '#fff' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><h2 id="contact-detail-title" style={{ margin: 0, fontSize: 18 }}>{selectedContact.name || 'Contact details'}</h2><button type="button" aria-label="Close contact details" onClick={() => setSelectedContact(null)}>×</button></div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, marginTop: 14, fontSize: 12.5, color: '#475569' }}>{[['Email', selectedContact.email], ['Company', selectedContact.company], ['Role', selectedContact.role], ['Sector', selectedContact.sector], ['Location', selectedContact.location], ['Opt-in', selectedContact.optIn ? 'Yes' : 'No'], ['Suppressed', selectedContact.suppressed ? 'Yes' : 'No']].map(([label, value]) => <div key={label}><strong>{label}:</strong> {value || '—'}</div>)}</div><h3 style={{ margin: '20px 0 8px', fontSize: 14 }}>Campaign history</h3>{queueJobs.filter((job) => job.recipientEmail?.toLowerCase() === selectedContact.email.toLowerCase()).length === 0 ? <p style={{ color: '#64748b', fontSize: 12.5 }}>No campaign messages found for this email in the loaded queue.</p> : queueJobs.filter((job) => job.recipientEmail?.toLowerCase() === selectedContact.email.toLowerCase()).map((job) => <div key={job._id} style={{ padding: '9px 0', borderTop: '1px solid #edf2f7', fontSize: 12.5 }}><strong>{job.subject || 'Untitled campaign'}</strong><div style={{ color: '#64748b', marginTop: 3 }}>{job.status} · {job.createdAt ? new Date(job.createdAt).toLocaleString() : '—'}</div>{job.events?.filter((event) => event.type.toLowerCase().includes('click')).map((event, index) => <div key={index} style={{ marginTop: 4, color: '#2563eb', overflowWrap: 'anywhere' }}>Clicked: {event.link || 'URL not returned'}</div>)}</div>)}</section></div>}

              {editingContact && (
                <div role="presentation" onClick={() => setEditingContact(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1050, padding: 16 }}>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const loc = editingContact.country || [editingContact.city, editingContact.state, editingContact.country].filter(Boolean).join(', ') || editingContact.location;
                        await api.addContact({
                          ...editingContact,
                          location: loc,
                          optIn: editingContact.status !== 'Opted Out',
                          suppressed: editingContact.status === 'Opted Out',
                        } as any);
                        setEditingContact(null);
                        await loadProtectedData();
                        showToast('success', 'Contact updated in MongoDB & Google Sheets.');
                      } catch (err: any) {
                        showToast('error', err.message || 'Failed to update contact.');
                      }
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{ width: '100%', maxWidth: 640, maxHeight: '92vh', overflowY: 'auto', padding: 24, background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(15,23,42,.15)', display: 'flex', flexDirection: 'column', gap: 16 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
                      <div>
                        <h2 style={{ fontSize: 17, fontWeight: 750, margin: 0, color: '#0f172a' }}>Edit Contact</h2>
                        <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64748b' }}>Update contact details. Synced with MongoDB &amp; Google Sheets.</p>
                      </div>
                      <button type="button" aria-label="Close" onClick={() => setEditingContact(null)} style={{ border: 0, background: 'transparent', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>×</button>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#0f172a', textTransform: 'uppercase', marginBottom: 10 }}>Contact Information</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Full Name <span style={{ color: '#dc2626' }}>*</span></label>
                          <input required placeholder="Enter full name" value={editingContact.name} onChange={(e) => setEditingContact({ ...editingContact, name: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Designation / Job Title</label>
                          <input placeholder="Enter job title" value={editingContact.role} onChange={(e) => setEditingContact({ ...editingContact, role: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Company</label>
                          <input placeholder="Enter company name" value={editingContact.company} onChange={(e) => setEditingContact({ ...editingContact, company: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Sector / Industry</label>
                          <input placeholder="Enter industry or sector" value={editingContact.sector} onChange={(e) => setEditingContact({ ...editingContact, sector: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#0f172a', textTransform: 'uppercase', marginBottom: 10 }}>Contact Details</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Work Email <span style={{ color: '#dc2626' }}>*</span></label>
                          <input required type="email" disabled value={editingContact.email} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #e2e8f0', background: '#f8fafc', borderRadius: 6, fontSize: 13, color: '#64748b' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Phone / Mobile</label>
                          <input type="tel" placeholder="+91 98765 43210" value={editingContact.phone} onChange={(e) => setEditingContact({ ...editingContact, phone: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#0f172a', textTransform: 'uppercase', marginBottom: 10 }}>Location &amp; Online Presence</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>City</label>
                          <input placeholder="City" value={editingContact.city} onChange={(e) => setEditingContact({ ...editingContact, city: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>State</label>
                          <input placeholder="State / Province" value={editingContact.state} onChange={(e) => setEditingContact({ ...editingContact, state: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Country</label>
                          <input placeholder="Country" value={editingContact.country} onChange={(e) => setEditingContact({ ...editingContact, country: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Company Website</label>
                          <input placeholder="https://company.com" value={editingContact.website} onChange={(e) => setEditingContact({ ...editingContact, website: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Status</label>
                          <select value={editingContact.status} onChange={(e) => setEditingContact({ ...editingContact, status: e.target.value })} style={{ boxSizing: 'border-box', width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, background: '#fff' }}>
                            <option value="Opted In">Opted In</option>
                            <option value="Opted Out">Opted Out</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setEditingContact(null)}>Cancel</button>
                      <button type="submit" className="btn btn-primary" disabled={!canWrite}>Save Changes</button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {activePage === 'saved-templates' && (
            <TemplatesPage
              canWrite={canWrite}
              onToast={showToast}
              onUseTemplate={(draftJob) => {
                void loadProtectedData();
                loadJobIntoStudio(draftJob);
              }}
            />
          )}

          {activePage === 'unsubscribe' && (
            <div className="card" style={{ padding: 24, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                  Unsubscribe Management &amp; Global Suppression ({suppressedContacts.length})
                </h2>
                <div style={{ display: 'flex', gap: 8 }}><input aria-label="Search unsubscribe list" placeholder="Search name, email, company" value={unsubscribeSearch} onChange={(event) => { setUnsubscribeSearch(event.target.value); setUnsubscribePage(1); }} style={{ padding: '7px 9px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }} /><button type="button" className="btn btn-secondary" onClick={() => downloadCSV('unsubscribe-list.csv', filteredUnsubscribes.map((contact) => ({ Name: contact.name, Email: contact.email, Company: contact.company, OptIn: contact.optIn, Suppressed: contact.suppressed })), ['Name', 'Email', 'Company', 'OptIn', 'Suppressed'])}>Export CSV</button></div>
              </div>
              {filteredUnsubscribes.length === 0 ? (
                <p style={{ fontSize: 13, color: '#64748b' }}>No suppressed contacts found.</p>
              ) : (
                <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 560, fontSize: 13, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                      <th style={{ padding: '8px 0' }}>Name</th>
                      <th style={{ padding: '8px 0' }}>Email</th>
                      <th style={{ padding: '8px 0' }}>Company</th>
                      <th style={{ padding: '8px 0' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleUnsubscribes.map((c) => (
                      <tr key={c._id || c.email} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '10px 0', fontWeight: 600 }}>{c.name}</td>
                        <td style={{ padding: '10px 0', color: '#475569' }}>{c.email}</td>
                        <td style={{ padding: '10px 0', color: '#475569' }}>{c.company}</td>
                        <td style={{ padding: '10px 0', color: '#dc2626', fontWeight: 600 }}>OPTED_OUT</td>
                      </tr>
                    ))}
                  </tbody>
                </table><Pagination page={safeUnsubscribePage} total={filteredUnsubscribes.length} onPageChange={setUnsubscribePage} /></div>
              )}
              <p style={{ margin: '12px 0 0', color: '#64748b', fontSize: 11.5 }}>This list is read-only; the current API has no safe restore or resubscribe route.</p>
            </div>
          )}

          {activePage === 'settings' && (
            <SettingsAdministration
              currentUser={user}
              onToast={showToast}
              onProfileUpdated={(name) => setUser((prev) => (prev ? { ...prev, name } : prev))}
            />
          )}
        </main>
      </div>
    </div>
  );
}
