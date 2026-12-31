'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserCheck,
  Send,
  CheckCircle2,
  MailOpen,
  MousePointerClick,
  Newspaper,
  PartyPopper,
  UserPlus,
  BarChart3,
  Sparkles,
  CalendarDays,
  AlertTriangle,
  Clock,
  Activity,
  ArrowRight,
  Globe2,
  ExternalLink,
} from 'lucide-react';
import { PageKey } from './SidebarNav';
import { downloadCSV } from './uiStates';

const COMPETITOR_INTELLIGENCE_URL =
  process.env.NEXT_PUBLIC_COMPETITOR_INTELLIGENCE_URL || 'http://localhost:3001/competitor-intelligence';

interface CommandCentreDashboardProps {
  kpiPreview?: boolean;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  agentPermissions?: { digitalNurturing?: boolean; competitorIntelligence?: boolean };
  overview: any;
  analytics: any;
  analyticsDays: number;
  onChangeAnalyticsDays: (days: number) => void;
  contacts: any[];
  festivals: any[];
  queueJobs: any[];
  onNavigate: (page: PageKey) => void;
}

function getTimeGreeting(date: Date): string {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 17) return 'Good afternoon';
  if (h >= 17 && h < 21) return 'Good evening';
  return 'Good night';
}

function formatDisplayName(userName?: string, userEmail?: string, userRole?: string): string {
  if (userName && userName.trim()) return userName.trim();
  if (userEmail && userEmail.includes('@')) {
    const prefix = userEmail.split('@')[0].replace(/[._-]+/g, ' ');
    return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }
  if (userRole) return userRole.charAt(0).toUpperCase() + userRole.slice(1);
  return 'there';
}

export default function CommandCentreDashboard({
  kpiPreview = false,
  userName,
  userEmail,
  userRole,
  agentPermissions,
  overview,
  analytics,
  analyticsDays,
  onChangeAnalyticsDays,
  contacts,
  festivals,
  queueJobs,
  onNavigate,
}: CommandCentreDashboardProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [isCustomRange, setIsCustomRange] = useState<boolean>(false);
  const [selectedActivityDate, setSelectedActivityDate] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const greeting = `${getTimeGreeting(now)}, ${formatDisplayName(userName, userEmail, userRole)}!`;

  const totalClients = contacts.length;
  const activeClients = contacts.filter((c) => !c.suppressed && c.optIn !== false).length;
  const unsubscribedCount = contacts.filter((c) => c.suppressed).length;
  const incompleteLocationCount = contacts.filter(
    (c) => (!c.location || c.location === 'UNKNOWN') && (!c.country || c.country === 'UNKNOWN')
  ).length;

  const emailsSent = overview?.kpis?.emailsSent ?? queueJobs.filter((j) => ['SENT', 'DELIVERED'].includes(j.status)).length;
  const deliveryRate = overview?.kpis?.deliveryRate;
  const openRate = overview?.kpis?.openRate;
  const clickRate = overview?.kpis?.clickRate;
  const clickToOpenRate = overview?.kpis?.clickToOpenRate;

  const countriesBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    contacts.forEach((c) => {
      const loc = c.location && c.location !== 'UNKNOWN' ? c.location : c.country && c.country !== 'UNKNOWN' ? c.country : 'Unspecified';
      counts[loc] = (counts[loc] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [contacts]);

  // Festival Intelligence counts (strictly separating VERIFIED vs APPROVED)
  const festivalSource = overview?.upcomingFestivals?.length ? overview.upcomingFestivals : festivals;
  const totalFestivalsCount = festivalSource.length;
  const festivalCountriesCovered =
    overview?.festivalCountriesSupported ??
    new Set(festivalSource.map((f: any) => String(f.country || '').trim()).filter(Boolean)).size;
  const verifiedFestivalsCount = festivalSource.filter((f: any) => f.status === 'VERIFIED').length;
  const draftFestivalsCount = festivalSource.filter((f: any) => f.status !== 'VERIFIED').length;
  const approvedFestivalsCount = festivalSource.filter((f: any) => Boolean(f.isApproved)).length;

  const upcomingFestivals = useMemo(() => {
    const todayKey = now.toISOString().slice(0, 10);
    const source = overview?.upcomingFestivals?.length ? overview.upcomingFestivals : festivals;
    return [...source]
      .filter((f) => f.startDate && String(f.startDate).slice(0, 10) >= todayKey)
      .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
      .slice(0, 5);
  }, [overview, festivals, now]);

  const countryFestivalNotices = useMemo(() => {
    const normalizeCountry = (value: unknown) => {
      const country = String(value || '').trim().toLocaleLowerCase();
      if (['england', 'scotland', 'wales', 'uk', 'united kingdom', 'great britain'].includes(country)) return 'united kingdom';
      if (['usa', 'us', 'united states', 'united states of america'].includes(country)) return 'united states';
      return country;
    };
    const todayKey = now.toISOString().slice(0, 10);
    return festivals
      .filter((festival) => {
        const date = String(festival.startDate || '').slice(0, 10);
        const country = normalizeCountry(festival.country);
        const isApproved = festival.isApproved === true || festival.status === 'VERIFIED';
        return isApproved && date >= todayKey && country && country !== 'global' && country !== 'internal';
      })
      .map((festival) => {
        const country = normalizeCountry(festival.country);
        const count = contacts.filter((contact) => {
          if (contact.suppressed || contact.optIn === false) return false;
          const knownCountries = [contact.country, contact.location]
            .flatMap((value) => String(value || '').split(','))
            .map(normalizeCountry);
          return knownCountries.includes(country);
        }).length;
        return { festival, count };
      })
      .filter(({ count }) => count > 0)
      .sort((a, b) => String(a.festival.startDate).localeCompare(String(b.festival.startDate)))
      .slice(0, 3);
  }, [contacts, festivals, now]);

  const upcomingApprovedCount = useMemo(() => {
    const todayKey = now.toISOString().slice(0, 10);
    return festivals.filter((f) => f.startDate && String(f.startDate).slice(0, 10) >= todayKey && f.isApproved).length;
  }, [festivals, now]);

  const failedJobs = queueJobs.filter((j) => j.status === 'FAILED' || j.status === 'BOUNCED');
  const pendingApprovalJobs = queueJobs.filter((j) => j.status === 'PENDING_APPROVAL');
  const unapprovedUpcoming = upcomingFestivals.filter((f) => !f.isApproved);

  // Real data-driven AI Recommendations
  const recommendations = useMemo(() => {
    const recs: Array<{ title: string; detail: string; actionLabel: string; target: PageKey; tone: 'purple' | 'orange' | 'red' | 'blue' }> = [];
    if (incompleteLocationCount > 0) {
      recs.push({
        title: `${incompleteLocationCount} contacts missing location`,
        detail: 'Add country/region data to unlock accurate festival targeting.',
        actionLabel: 'Update Contacts',
        target: 'audience',
        tone: 'orange',
      });
    }
    if (draftFestivalsCount > 0) {
      recs.push({
        title: `${draftFestivalsCount} festivals awaiting review`,
        detail: 'Review DRAFT festival records in Festival Calendar before scheduling wishes.',
        actionLabel: 'Review Festivals',
        target: 'calendar',
        tone: 'purple',
      });
    }
    if (pendingApprovalJobs.length > 0) {
      recs.push({
        title: `${pendingApprovalJobs.length} campaigns awaiting approval`,
        detail: 'Approve queued campaigns in Campaign Reports.',
        actionLabel: 'Review Campaigns',
        target: 'campaign-detail',
        tone: 'blue',
      });
    }
    if (unapprovedUpcoming.length > 0) {
      recs.push({
        title: `${unapprovedUpcoming.length} upcoming festivals need approval`,
        detail: 'Review and approve upcoming regional festivals before scheduling wishes.',
        actionLabel: 'Open Festival Calendar',
        target: 'calendar',
        tone: 'purple',
      });
    }
    if (failedJobs.length > 0) {
      recs.push({
        title: `${failedJobs.length} failed/bounced campaign jobs`,
        detail: 'Inspect delivery errors in Campaign Reports.',
        actionLabel: 'View Reports',
        target: 'campaign-detail',
        tone: 'red',
      });
    }
    if (upcomingApprovedCount === 0 && festivals.length > 0) {
      recs.push({
        title: 'No upcoming approved festival campaigns',
        detail: 'Select an upcoming festival to prepare client wishes.',
        actionLabel: 'Festival Wishes',
        target: 'occasion',
        tone: 'blue',
      });
    }
    return recs;
  }, [incompleteLocationCount, unapprovedUpcoming.length, failedJobs.length, upcomingApprovedCount, festivals.length, draftFestivalsCount, pendingApprovalJobs.length]);

  const kpiCards = [
    { label: 'Total Clients', value: totalClients, sub: 'Synced & manual contacts', icon: Users, color: '#2563eb', bg: '#eff6ff' },
    { label: 'Active Clients', value: activeClients, sub: 'Opted-in & reachable', icon: UserCheck, color: '#059669', bg: '#ecfdf5' },
    { label: 'Emails Sent', value: emailsSent, sub: 'Dispatched via queue', icon: Send, color: '#7c3aed', bg: '#f5f3ff' },
    { label: 'Delivery Rate', value: deliveryRate !== null && deliveryRate !== undefined ? `${deliveryRate}%` : '—', sub: deliveryRate != null ? 'Brevo-confirmed deliveries' : 'Awaiting delivery webhook', icon: CheckCircle2, color: '#0284c7', bg: '#f0f9ff' },
    { label: 'Open Rate', value: openRate !== null && openRate !== undefined ? `${openRate}%` : '—', sub: openRate != null ? 'Unique opens / accepted' : 'Awaiting Brevo webhook', icon: MailOpen, color: '#d97706', bg: '#fffbeb' },
    { label: 'Click Rate', value: clickRate !== null && clickRate !== undefined ? `${clickRate}%` : '—', sub: clickRate != null ? 'Unique clicks / accepted' : 'Awaiting Brevo webhook', icon: MousePointerClick, color: '#dc2626', bg: '#fef2f2' },
    { label: 'Click-to-Open Rate', value: clickToOpenRate !== null && clickToOpenRate !== undefined ? `${clickToOpenRate}%` : '—', sub: clickToOpenRate != null ? 'Unique clicks / unique opens' : 'Awaiting Brevo webhook', icon: MousePointerClick, color: '#7c3aed', bg: '#f5f3ff' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ROW 1: Personalized Welcome Header + 4 Quick Actions */}
      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: '22px 24px',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
            {greeting}
          </h2>
          <p style={{ margin: '4px 0 0 0', fontSize: 13.5, color: '#64748b' }}>
            Here&apos;s your client engagement and campaign performance overview.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" onClick={() => onNavigate('studio')} className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Newspaper size={15} /> Create Newsletter
          </button>
          <button type="button" onClick={() => onNavigate('occasion')} className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <PartyPopper size={15} /> Create Festival Wishes
          </button>
          <button type="button" onClick={() => onNavigate('audience')} className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <UserPlus size={15} /> Add Contacts
          </button>
          <button type="button" onClick={() => onNavigate('campaign-detail')} className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <BarChart3 size={15} /> View Reports
          </button>
        </div>
      </div>

      {/* AI AGENTS PORTAL SECTION */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#475569' }}>
            AI Agents
          </h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          {/* CARD 1: DIGITAL CLIENT NURTURING */}
          {(userRole === 'super_admin' || userRole === 'admin' || agentPermissions?.digitalNurturing !== false) && (
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14, boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 8, background: '#eff6ff', color: '#0176d3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Sparkles size={18} />
                  </div>
                  <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Digital Client Nurturing</h4>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: '#64748b', lineHeight: 1.5 }}>
                  Manage contacts, newsletters, festival wishes, campaigns and customer engagement workflows.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onNavigate('studio')}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                >
                  Open Digital Client Nurturing <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* CARD 2: SEO COMPETITOR INTELLIGENCE */}
          {(userRole === 'super_admin' || userRole === 'admin' || agentPermissions?.competitorIntelligence === true) && (
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14, boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 8, background: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Globe2 size={18} />
                  </div>
                  <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>SEO Competitor Intelligence</h4>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: '#64748b', lineHeight: 1.5 }}>
                  Analyze competitors, discover SEO opportunities, compare digital presence and generate detailed intelligence reports.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onNavigate('sci-dashboard')}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                >
                  Open Competitor Intelligence <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ROW 2: KPI Cards */}
      {kpiPreview ? <div className="dashboard-kpi-preview-groups">
        {[
          { title: 'Audience & Delivery', helper: 'Who you reach and what gets through', items: kpiCards.slice(0, 4) },
          { title: 'Engagement', helper: 'How recipients respond', items: kpiCards.slice(4) },
        ].map((group) => <section className="dashboard-kpi-preview-group" key={group.title}>
          <div className="dashboard-kpi-preview-heading"><h3>{group.title}</h3><p>{group.helper}</p></div>
          <div className={`dashboard-kpi-preview-grid dashboard-kpi-preview-grid-${group.items.length}`}>
            {group.items.map((k) => {
              const Icon = k.icon;
              const target: PageKey = k.label.includes('Client') ? 'audience' : 'campaign-detail';
              return <button
                className="dashboard-kpi-preview-card"
                key={k.label}
                type="button"
                onClick={() => onNavigate(target)}
                aria-label={`Open ${k.label} details`}
              >
                <span className="dashboard-kpi-preview-label"><span className="dashboard-kpi-preview-icon" style={{ background: k.bg, color: k.color }}><Icon size={19} aria-hidden="true" /></span><span>{k.label}</span></span>
                <strong>{k.value}</strong><span className="dashboard-kpi-preview-caption">{k.sub}</span>
                <span className="dashboard-kpi-preview-action" aria-hidden="true">View details <ArrowRight size={14} /></span>
              </button>;
            })}
          </div>
        </section>)}
      </div> : <div className="dashboard-kpi-grid" style={{ width: '100%', minWidth: 0 }}>
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <button key={k.label} type="button" onClick={() => onNavigate(k.label.includes('Client') ? 'audience' : 'campaign-detail')} aria-label={`Open ${k.label}`} style={{ boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'stretch', textAlign: 'left', width: '100%', minWidth: 0, minHeight: 142, overflow: 'hidden', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)', cursor: 'pointer' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0, minHeight: 40, marginBottom: 14 }}>
                <span style={{ display: 'block', minWidth: 0, whiteSpace: 'normal', overflowWrap: 'break-word', fontSize: 12, lineHeight: 1.35, fontWeight: 600, color: '#64748b' }}>{k.label}</span>
                <span style={{ width: 30, height: 30, flexShrink: 0, borderRadius: 8, background: k.bg, color: k.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={15} />
                </span>
              </div>
              <div style={{ display: 'block', minWidth: 0, fontSize: 24, fontWeight: 800, color: '#0f172a', lineHeight: 1.1 }}>{k.value}</div>
              <div style={{ display: 'block', minWidth: 0, whiteSpace: 'normal', fontSize: 11.5, lineHeight: 1.4, color: '#64748b', marginTop: 8, overflowWrap: 'anywhere' }}>{k.sub}</div>
            </button>
          );
        })}
      </div>}

      {/* ROW 3: Campaign Activity Analytics + Audience Insights + AI Recommendations */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        {/* Campaign Activity */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Campaign Activity</h3>
            <div style={{ display: 'flex', gap: 4 }}>
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setIsCustomRange(false);
                    onChangeAnalyticsDays(d);
                  }}
                  style={{
                    padding: '4px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    cursor: 'pointer',
                    background: !isCustomRange && analyticsDays === d ? '#0f172a' : '#fff',
                    color: !isCustomRange && analyticsDays === d ? '#fff' : '#475569',
                  }}
                >
                  {d}D
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsCustomRange((prev) => !prev)}
                style={{
                  padding: '4px 8px',
                  fontSize: 11,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  cursor: 'pointer',
                  background: isCustomRange ? '#0f172a' : '#fff',
                  color: isCustomRange ? '#fff' : '#475569',
                }}
              >
                Custom
              </button>
            </div>
          </div>

          {isCustomRange && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} style={{ flex: 1, padding: '4px 6px', fontSize: 11.5, border: '1px solid #cbd5e1', borderRadius: 6 }} />
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} style={{ flex: 1, padding: '4px 6px', fontSize: 11.5, border: '1px solid #cbd5e1', borderRadius: 6 }} />
            </div>
          )}

          {queueJobs.length === 0 && (!analytics?.series || analytics.series.length === 0) ? (
            <div style={{ padding: '24px 16px', textAlign: 'center', background: '#f8fafc', borderRadius: 10, border: '1px dashed #cbd5e1' }}>
              <p style={{ margin: '0 0 10px 0', fontSize: 12.5, color: '#64748b' }}>
                No campaign activity yet. Create your first campaign to start tracking performance.
              </p>
              <button type="button" onClick={() => onNavigate('studio')} className="btn btn-primary" style={{ fontSize: 12 }}>
                Create Campaign
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
              {(() => {
                const series = (analytics?.series || []).filter((item: any) => {
                  const key = String(item.date || '').slice(0, 10);
                  if (isCustomRange) return (!customStart || key >= customStart) && (!customEnd || key <= customEnd);
                  return true;
                });
                const max = Math.max(1, ...series.map((item: any) => Math.max(Number(item.accepted) || 0, Number(item.failed) || 0, Number(item.queued) || 0)));
                const width = Math.max(640, series.length * 64);
                const dayWidth = width / Math.max(1, series.length);
                const labelInterval = Math.max(1, Math.ceil(series.length / 8));
                const selectedActivity = series.find((item: any, index: number) => (
                  (String(item.date || '').slice(0, 10) || `day-${index}`) === selectedActivityDate
                ));
                return <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>Daily queue activity · {series.length} days</span>
                    <button type="button" aria-label="Export campaign activity and KPI data as CSV" onClick={() => downloadCSV('campaign-dashboard.csv', [...kpiCards.map((item) => ({ Type: 'KPI', Metric: item.label, Value: item.value, Date: '', Accepted: '', Failed: '', Queued: '' })), ...series.map((row: any) => ({ Type: 'Series', Metric: '', Value: '', Date: row.date, Accepted: row.accepted, Failed: row.failed, Queued: row.queued }))], ['Type', 'Metric', 'Value', 'Date', 'Accepted', 'Failed', 'Queued'])} className="btn btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 8px', fontSize: 11 }}><ExternalLink size={12} />Export CSV</button>
                  </div>
                  {series.length > 0 ? <div style={{ overflowX: 'auto', border: '1px solid #edf2f7', borderRadius: 9, padding: 8 }}><svg role="img" aria-label="Daily accepted, failed, and queued campaign activity" viewBox={`0 0 ${width} 164`} width={width} height="164" style={{ display: 'block', width: series.length > 10 ? width : '100%', minWidth: series.length > 10 ? width : 0 }}>
                    {[0, 1, 2, 3].map((tick) => <line key={tick} x1="0" x2={width} y1={10 + tick * 30} y2={10 + tick * 30} stroke="#e2e8f0" strokeDasharray="3 4" />)}
                    {series.map((item: any, index: number) => {
                      const values = [Number(item.accepted) || 0, Number(item.failed) || 0, Number(item.queued) || 0];
                      const date = String(item.date || '').slice(0, 10);
                      const dayId = date || `day-${index}`;
                      const displayDate = date && !Number.isNaN(new Date(date).getTime())
                        ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                        : date || 'Date unavailable';
                      const selectDay = () => setSelectedActivityDate(dayId);
                      return <g
                        key={item.date || index}
                        className="dashboard-chart-day"
                        role="button"
                        tabIndex={0}
                        aria-label={`Show ${displayDate} campaign counts: accepted ${values[0]}, failed ${values[1]}, queued ${values[2]}`}
                        aria-pressed={selectedActivityDate === dayId}
                        onFocus={selectDay}
                        onClick={selectDay}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            selectDay();
                          }
                        }}
                        style={{ cursor: 'pointer', outline: 'none' }}
                      >
                        <rect className="dashboard-chart-focus-ring" x={index * dayWidth} y="2" width={dayWidth - 1} height="150" rx="3" fill={selectedActivityDate === dayId ? '#eff6ff' : 'transparent'} stroke={selectedActivityDate === dayId ? '#bfdbfe' : 'transparent'} pointerEvents="none" />
                        <title>{`${displayDate} — Accepted: ${values[0]}, Failed: ${values[1]}, Queued: ${values[2]}`}</title>
                        {values.map((value, j) => {
                          const barWidth = 14;
                          const groupWidth = barWidth * 3 + 8;
                          const groupLeft = index * dayWidth + (dayWidth - groupWidth) / 2;
                          return <rect key={j} x={groupLeft + j * (barWidth + 4)} y={120 - (value / max) * 100} width={barWidth} height={Math.max(value ? 3 : 0, (value / max) * 100)} rx="2" fill={['#059669', '#dc2626', '#2563eb'][j]} />;
                        })}
                        {index % labelInterval === 0 && <text x={index * dayWidth + dayWidth / 2} y="151" textAnchor="middle" fill="#64748b" fontSize="10">{displayDate}</text>}
                      </g>;
                    })}
                  </svg></div> : <div style={{ padding: 20, color: '#64748b', textAlign: 'center' }}>No activity in this date range.</div>}
                  {selectedActivity && (
                    <div role="status" aria-live="polite" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '9px 10px', border: '1px solid #bfdbfe', borderRadius: 8, background: '#eff6ff', color: '#1e3a8a', fontSize: 12 }}>
                      <strong>{String(selectedActivity.date || '').slice(0, 10) || 'Date unavailable'}</strong>
                      <span>Accepted: {Number(selectedActivity.accepted) || 0}</span>
                      <span>Failed: {Number(selectedActivity.failed) || 0}</span>
                      <span>Queued: {Number(selectedActivity.queued) || 0}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', color: '#64748b', fontSize: 11 }}><span style={{ color: '#059669' }}>■ Accepted</span><span style={{ color: '#dc2626' }}>■ Failed</span><span style={{ color: '#2563eb' }}>■ Queued</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: '#f8fafc', borderRadius: 8 }}><span>Queued</span><strong>{analytics?.totals?.queued ?? '—'}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: '#ecfdf5', borderRadius: 8, color: '#065f46' }}><span>Sent / Delivered</span><strong>{analytics?.totals?.accepted ?? '—'}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: '#fef2f2', borderRadius: 8, color: '#991b1b' }}><span>Failed / Bounced</span><strong>{analytics?.totals?.failed ?? '—'}</strong></div>
                </>;
              })()}
            </div>
          )}
        </div>

        {/* Audience Insights */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <h3 style={{ margin: '0 0 14px 0', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Audience Insights</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14, fontSize: 12 }}>
            <div style={{ padding: 10, borderRadius: 8, background: '#ecfdf5', color: '#065f46' }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{activeClients}</div>
              <div>Active Clients</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#fef2f2', color: '#991b1b' }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{unsubscribedCount}</div>
              <div>Unsubscribed</div>
            </div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 }}>Contacts by Country</div>
          {countriesBreakdown.length === 0 ? (
            <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>No contacts available.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {countriesBreakdown.map(([country, count]) => (
                <div key={country} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#334155' }}>
                    <Globe2 size={12} color="#64748b" /> {country}
                  </span>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Recommendations */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
            <Sparkles size={16} color="#7c3aed" />
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>AI Recommendations</h3>
          </div>
          {recommendations.length === 0 ? (
            <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>All client locations, festivals, and queues are healthy.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recommendations.map((rec, i) => (
                <div key={i} style={{ padding: 10, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a' }}>{rec.title}</div>
                  <div style={{ fontSize: 11.5, color: '#64748b', margin: '3px 0 8px 0' }}>{rec.detail}</div>
                  <button type="button" onClick={() => onNavigate(rec.target)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 12, fontWeight: 700, color: '#2563eb', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {rec.actionLabel} <ArrowRight size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ROW 4: Festival Intelligence + Recent Campaigns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        {/* Festival Intelligence */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Festival Intelligence</h3>
            <button type="button" onClick={() => onNavigate('calendar')} style={{ border: 'none', background: 'none', fontSize: 12, fontWeight: 700, color: '#2563eb', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <CalendarDays size={13} /> View Festival Calendar
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 14 }}>
            <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>{totalFestivalsCount}</div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b', marginTop: 2 }}>Total Festivals</div>
            </div>
            <div style={{ padding: '12px 14px', borderRadius: 10, background: '#eff6ff', border: '1px solid #dbeafe', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#1e40af' }}>
                {festivalCountriesCovered}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: '#1e40af', marginTop: 2 }}>Countries Supported</div>
            </div>
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f5f3ff', border: '1px solid #ede9fe', marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#5b21b6' }}>Click on a festival and send wishes</div>
            <div style={{ fontSize: 12, color: '#6d28d9', marginTop: 2 }}>
              Create and deliver personalised festival greetings to your clients.
            </div>
          </div>

          {countryFestivalNotices.length > 0 && (
            <section aria-label="Upcoming festivals matching contact countries" style={{ marginBottom: 16, padding: '12px 14px', border: '1px solid #bfdbfe', borderRadius: 10, background: '#eff6ff' }}>
              <div style={{ marginBottom: 8, color: '#1e40af', fontSize: 12.5, fontWeight: 700 }}>Upcoming festivals for your contacts</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {countryFestivalNotices.map(({ festival, count }: any) => (
                  <div key={`${festival._id || festival.festivalName}-${festival.startDate}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, color: '#334155', fontSize: 12 }}>
                    <span>{festival.festivalName} · {String(festival.country)} · {String(festival.startDate).slice(0, 10)}</span>
                    <strong style={{ flexShrink: 0, color: '#1d4ed8' }}>{count} contacts</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div style={{ padding: '20px 16px', borderRadius: 12, background: '#f8fafc', border: '1px dashed #cbd5e1', textAlign: 'center' }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#e0e7ff', color: '#3730a3', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
              <CalendarDays size={22} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 4 }}>
              Explore Festivals &amp; Send Wishes
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 14, maxWidth: 320, marginLeft: 'auto', marginRight: 'auto' }}>
              Browse upcoming internal and regional celebrations to generate AI-crafted wishes for your audience.
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              style={{
                padding: '9px 16px',
                borderRadius: 8,
                border: 'none',
                background: '#0c4ae2',
                color: '#fff',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <CalendarDays size={14} /> View Festival Calendar
            </button>
          </div>
        </div>

        {/* Recent Campaigns */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Recent Campaigns</h3>
            <button type="button" onClick={() => onNavigate('campaign-detail')} style={{ border: 'none', background: 'none', fontSize: 12, fontWeight: 700, color: '#2563eb', cursor: 'pointer' }}>
              View All
            </button>
          </div>
          {queueJobs.length === 0 ? (
            <div style={{ padding: '24px 16px', textAlign: 'center', background: '#f8fafc', borderRadius: 10, border: '1px dashed #cbd5e1' }}>
              <p style={{ margin: '0 0 10px 0', fontSize: 12.5, color: '#64748b' }}>Your created campaigns will appear here.</p>
              <button type="button" onClick={() => onNavigate('studio')} className="btn btn-primary" style={{ fontSize: 12 }}>
                Create Campaign
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {queueJobs.slice(0, 5).map((j: any) => (
                <div key={j.jobId || j._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 8, background: '#f8fafc', fontSize: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{j.subject || j.campaignType || 'Campaign'}</div>
                    <div style={{ fontSize: 11, color: '#64748b' }}>{j.recipientEmail} • {j.createdAt ? String(j.createdAt).slice(0, 10) : '—'}</div>
                  </div>
                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: j.status === 'DELIVERED' ? '#d1fae5' : j.status === 'FAILED' ? '#fee2e2' : '#e0f2fe', color: j.status === 'DELIVERED' ? '#065f46' : j.status === 'FAILED' ? '#991b1b' : '#075985' }}>
                    {j.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ROW 5: Recent Activity Timeline + Pending Actions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
            <Activity size={16} color="#2563eb" />
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Recent Activity</h3>
          </div>
          {contacts.length === 0 && queueJobs.length === 0 ? (
            <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>No recent activity recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
              {queueJobs.slice(0, 3).map((j: any) => (
                <div key={`act-${j.jobId}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span>Campaign {j.status?.toLowerCase()} for <strong>{j.recipientEmail}</strong></span>
                  <span style={{ color: '#64748b' }}>{j.createdAt ? String(j.createdAt).slice(0, 10) : ''}</span>
                </div>
              ))}
              {contacts.slice(0, 3).map((c: any) => (
                <div key={`act-c-${c._id || c.email}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span>Contact synced: <strong>{c.name}</strong></span>
                  <span style={{ color: '#64748b' }}>{c.location || '—'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
            <Clock size={16} color="#d97706" />
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Pending Actions</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
            <button type="button" onClick={() => onNavigate('campaign-detail')} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}>
              <span>Scheduled campaigns</span>
              <strong>{queueJobs.filter((j) => j.status === 'SCHEDULED').length}</strong>
            </button>
            <button type="button" onClick={() => onNavigate('campaign-detail')} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}>
              <span>Saved drafts</span>
              <strong>{queueJobs.filter((j) => j.status === 'DRAFT').length}</strong>
            </button>
            <button type="button" onClick={() => onNavigate('campaign-detail')} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><AlertTriangle size={13} color="#dc2626" /> Failed / bounced jobs</span>
              <strong>{failedJobs.length}</strong>
            </button>
            <button type="button" onClick={() => onNavigate('unsubscribe')} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}>
              <span>Unsubscribed contacts</span>
              <strong>{contacts.filter((c) => c.suppressed || c.optIn === false).length}</strong>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
