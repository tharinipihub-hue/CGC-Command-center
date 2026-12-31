'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Mail,
  Search,
  Send,
  Sparkles,
  Download,
  Eye,
  Copy,
  Archive,
  Ban,
  CalendarClock as CalendarIcon,
  Check,
  Trash2,
} from 'lucide-react';
import { api, type QueueJob } from '@/lib/api';
import type { PageKey } from './SidebarNav';
import { downloadCSV, isWithinDatePreset, Pagination, StatusBadge, type DatePreset } from './uiStates';

type CampaignStatus = 'Sent' | 'Scheduled' | 'Draft' | 'Failed' | 'Queued';
type StatusFilter = 'All' | CampaignStatus;

function getStatus(status = ''): CampaignStatus {
  const value = status.toLowerCase();
  if (/fail|bounce|error/.test(value)) return 'Failed';
  if (/schedule|pending/.test(value)) return 'Scheduled';
  if (/draft/.test(value)) return 'Draft';
  if (/sent|accept|deliver|complete/.test(value)) return 'Sent';
  return 'Queued';
}

function formatDate(value?: string) {
  if (!value || Number.isNaN(new Date(value).getTime())) return 'Date unavailable';
  return new Date(value).toLocaleString([], {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function displayRecipientName(value?: string) {
  const name = (value || '').trim();
  return /^draft$/i.test(name) ? '' : name;
}

function getEventLabel(type: string) {
  const value = type.toLowerCase();
  if (value.includes('open')) return 'Email opened';
  if (value.includes('click')) return 'Link clicked';
  if (value.includes('deliver')) return 'Delivered';
  if (value.includes('bounce')) return 'Bounced';
  return type.replace(/[_-]/g, ' ');
}

function isSafeLink(value?: string): value is string {
  if (!value) return false;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

interface CampaignsPageProps {
  jobs: QueueJob[];
  onNavigate: (page: PageKey) => void;
  canWrite: boolean;
  canApprove: boolean;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
  onLoadIntoStudio: (job: QueueJob) => void;
  mode?: 'campaigns' | 'reports' | 'templates' | 'approvals';
}

export default function CampaignsPage({ jobs, onNavigate, canWrite, canApprove, onRefresh, onToast, onLoadIntoStudio, mode = 'campaigns' }: CampaignsPageProps) {
  const [filter, setFilter] = useState<StatusFilter>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'newsletter' | 'occasion'>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [detailJob, setDetailJob] = useState<QueueJob | null>(null);
  const [viewingJob, setViewingJob] = useState<QueueJob | null>(null);
  const [selectedEventJob, setSelectedEventJob] = useState<QueueJob | null>(null);
  const [eventsLimit, setEventsLimit] = useState(10);
  const [reschedulingJob, setReschedulingJob] = useState<QueueJob | null>(null);
  const [saveAsJob, setSaveAsJob] = useState<QueueJob | null>(null);
  const [saveAsTitle, setSaveAsTitle] = useState('');
  const [saveTplJob, setSaveTplJob] = useState<QueueJob | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [saveTplName, setSaveTplName] = useState('');
  const [saveTplFolderId, setSaveTplFolderId] = useState('');
  const [saveTplNewFolder, setSaveTplNewFolder] = useState('');
  const [tplFolders, setTplFolders] = useState<Array<{ _id: string; name: string }>>([]);
  const [scheduleValue, setScheduleValue] = useState('');
  const [scheduleTimezone, setScheduleTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');

  const statJobs = useMemo(
    () => (mode === 'campaigns' ? jobs.filter((job) => job.status !== 'DRAFT') : jobs),
    [jobs, mode]
  );

  const isScheduledJob = (job: QueueJob) => {
    if (getStatus(job.status) === 'Scheduled') return true;
    if ((job as any).runAt && job.createdAt) {
      const runAtMs = new Date((job as any).runAt).getTime();
      const createdAtMs = new Date(job.createdAt).getTime();
      if (!Number.isNaN(runAtMs) && !Number.isNaN(createdAtMs) && runAtMs - createdAtMs > 30000) {
        return true;
      }
    }
    return false;
  };

  const counts = useMemo(() => statJobs.reduce((result, job) => {
    const st = getStatus(job.status);
    result[st] += 1;
    if (st !== 'Scheduled' && isScheduledJob(job)) {
      result.Scheduled += 1;
    }
    return result;
  }, { Sent: 0, Scheduled: 0, Draft: 0, Failed: 0, Queued: 0 }), [statJobs]);

  const visibleJobs = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return [...jobs]
      .filter((job) => (mode !== 'campaigns' && mode !== 'reports') || job.status !== 'DRAFT')
      .filter((job) => mode !== 'templates' || job.status === 'DRAFT')
      .filter((job) => mode !== 'approvals' || job.status === 'PENDING_APPROVAL')
      .filter((job) => filter === 'All' || (filter === 'Scheduled' ? isScheduledJob(job) : getStatus(job.status) === filter))
      .filter((job) => typeFilter === 'all' || (job.campaignType || '').toLowerCase() === typeFilter)
      .filter((job) => isWithinDatePreset(job.createdAt, datePreset))
      .filter((job) => !normalizedQuery || [job.subject, job.recipientEmail, job.recipientName, job.campaignType]
        .some((value) => (value || '').toLowerCase().includes(normalizedQuery)))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [jobs, filter, typeFilter, datePreset, query, mode]);

  React.useEffect(() => setPage(1), [query, filter, typeFilter, datePreset]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(visibleJobs.length / 25)));
  const currentJobs = visibleJobs.slice((safePage - 1) * 25, safePage * 25);

  const runAction = async (job: QueueJob, action: 'approve' | 'duplicate' | 'archive' | 'cancel' | 'deleteDraft') => {
    const id = job.jobId || job._id;
    const prompts = {
      approve: 'Approve this campaign? This will release it to the existing queue.',
      duplicate: 'Create a draft copy of this campaign?',
      archive: 'Archive this campaign? It will be retained with archived status.',
      cancel: getStatus(job.status) === 'Scheduled' ? 'Cancel and remove this scheduled campaign?' : 'Cancel this campaign?',
      deleteDraft: 'Permanently delete this draft template? This cannot be undone.',
    };
    if (action !== 'duplicate' && !window.confirm(prompts[action])) return;
    setPendingAction(`${action}:${id}`);
    try {
      if (action === 'approve') await api.approveCampaign(id);
      if (action === 'duplicate') await api.duplicateCampaign(id);
      if (action === 'archive') await api.archiveCampaign(id);
      if (action === 'deleteDraft') await api.deleteCampaignDraft(id);
      if (action === 'cancel') {
        if (getStatus(job.status) === 'Scheduled') await api.cancelScheduledCampaign(id);
        else await api.cancelCampaign(id);
      }
      await onRefresh();
      onToast('success', action === 'duplicate'
        ? 'Campaign duplicated as a draft.'
        : action === 'deleteDraft'
          ? 'Draft template permanently deleted.'
          : `Campaign ${action === 'approve' ? 'approved' : action === 'archive' ? 'archived' : 'cancelled'}.`);
      if (action === 'duplicate') onNavigate(job.campaignType === 'occasion' ? 'occasion' : 'studio');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Campaign action failed.');
    } finally {
      setPendingAction(null);
    }
  };

  const submitReschedule = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reschedulingJob || !scheduleValue) return;
    const id = reschedulingJob.jobId || reschedulingJob._id;
    setPendingAction(`reschedule:${id}`);
    try {
      await api.rescheduleCampaign(id, new Date(scheduleValue).toISOString(), scheduleTimezone);
      await onRefresh();
      setReschedulingJob(null);
      onToast('success', 'Campaign schedule updated.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Campaign reschedule failed.');
    } finally {
      setPendingAction(null);
    }
  };

  const statCards: Array<{ label: string; value: number; accent: string; icon: React.ReactNode }> = [
    { label: 'Total messages', value: statJobs.length, accent: '#2563eb', icon: <Mail size={18} /> },
    { label: 'Sent', value: counts.Sent, accent: '#059669', icon: <CheckCircle2 size={18} /> },
    { label: 'Scheduled', value: counts.Scheduled, accent: '#4f46e5', icon: <CalendarClock size={18} /> },
    ...(mode === 'campaigns' ? [] : [{ label: 'Draft', value: counts.Draft, accent: '#7c3aed', icon: <Mail size={18} /> }]),
    { label: 'Queued', value: statJobs.filter((job) => job.status === 'QUEUED').length, accent: '#64748b', icon: <Send size={18} /> },
    { label: 'Failed', value: counts.Failed, accent: '#dc2626', icon: <CircleAlert size={18} /> },
  ];

  return (
    <div style={{ maxWidth: 1480, margin: '0 auto', paddingBottom: 36 }}>
      <section style={{ padding: '26px 28px', border: '1px solid #e2e8f0', borderRadius: 16, background: '#fff', color: '#0f172a', boxShadow: '0 1px 3px rgba(15, 23, 42, .04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10, color: '#2563eb', fontSize: 12, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase' }}>
              <Sparkles size={15} /> Digital Client Nurturing
            </div>
            <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.2, fontWeight: 750, letterSpacing: '-.025em' }}>{mode === 'reports' ? 'Campaign Reports' : mode === 'templates' ? 'Drafts' : mode === 'approvals' ? 'Email Analytics' : 'Campaigns'}</h1>
            <p style={{ margin: '9px 0 0', maxWidth: 610, color: '#64748b', fontSize: 14, lineHeight: 1.6 }}>
              {mode === 'templates' ? 'Saved campaign drafts ready to edit or send.' : mode === 'approvals' ? 'Delivery, open, and click analytics across your campaigns.' : 'Review campaign messages, delivery states, and engagement activity in one place.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => onNavigate('studio')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: 0, borderRadius: 9, padding: '11px 15px', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              <Send size={16} /> Create newsletter <ArrowRight size={15} />
            </button>
            <button type="button" onClick={() => onNavigate('occasion')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: '1px solid #bfdbfe', borderRadius: 9, padding: '11px 15px', background: '#eff6ff', color: '#1d4ed8', fontWeight: 650, cursor: 'pointer' }}>
              <Sparkles size={16} /> Create festival wish
            </button>
          </div>
        </div>
      </section>

      {(mode === 'campaigns' || mode === 'reports') && (
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginTop: 20 }}>
        {statCards.map((card) => (
          <div key={card.label} style={{ padding: '17px 19px', border: '1px solid #e2e8f0', borderRadius: 13, background: '#fff', boxShadow: '0 2px 5px rgba(15,23,42,.025)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 12.5, fontWeight: 600 }}>
              {card.label}<span style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 10, color: card.accent, background: `${card.accent}12` }}>{card.icon}</span>
            </div>
            <div style={{ marginTop: 8, color: '#0f172a', fontSize: 27, fontWeight: 750 }}>{card.value}</div>
          </div>
        ))}
      </section>
      )}

      {(mode !== 'approvals' || visibleJobs.length > 0) && (
      <section style={{ marginTop: 20, overflow: 'hidden', border: '1px solid #e2e8f0', borderRadius: 15, background: '#fff', boxShadow: '0 3px 8px rgba(15,23,42,.025)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', padding: '20px 22px', borderBottom: '1px solid #edf2f7' }}>
          <div>
            <h2 style={{ margin: 0, color: '#0f172a', fontSize: 17, fontWeight: 720 }}>Campaign activity</h2>
            <p style={{ margin: '5px 0 0', color: '#64748b', fontSize: 12.5 }}>One row per recipient message.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 225, padding: '9px 11px', border: '1px solid #dbe3ec', borderRadius: 8, color: '#64748b' }}>
              <Search size={16} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search campaigns or recipients" aria-label="Search campaigns or recipients" style={{ width: '100%', border: 0, outline: 0, color: '#0f172a', fontSize: 12.5 }} />
            </label>
            <select value={filter} onChange={(event) => setFilter(event.target.value as StatusFilter)} aria-label="Filter campaigns by status" style={{ padding: '10px 12px', border: '1px solid #dbe3ec', borderRadius: 8, background: '#fff', color: '#334155', fontSize: 12.5 }}>
              {(mode === 'campaigns'
                ? (['All', 'Sent', 'Scheduled', 'Failed', 'Queued'] as StatusFilter[])
                : (['All', 'Sent', 'Scheduled', 'Draft', 'Failed', 'Queued'] as StatusFilter[])
              ).map((status) => <option key={status}>{status}</option>)}
            </select>
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)} aria-label="Filter campaigns by type" style={{ padding: '10px 12px', border: '1px solid #dbe3ec', borderRadius: 8, background: '#fff', color: '#334155', fontSize: 12.5 }}>
              <option value="all">All types</option><option value="newsletter">Newsletter</option><option value="occasion">Festival wish</option>
            </select>
            <select value={datePreset} onChange={(event) => setDatePreset(event.target.value as DatePreset)} aria-label="Filter campaigns by date" style={{ padding: '10px 12px', border: '1px solid #dbe3ec', borderRadius: 8, background: '#fff', color: '#334155', fontSize: 12.5 }}>
              <option value="all">All dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
            </select>
            <button type="button" onClick={() => downloadCSV('campaigns.csv', visibleJobs.map((job) => ({
              Subject: job.subject, Recipient: job.recipientName, Email: job.recipientEmail, Type: job.campaignType,
              Status: job.status, Delivered: job.deliveredCount, Opened: job.openedCount, Clicked: job.clickedCount,
              Created: job.createdAt, ProviderMessageId: job.providerMessageId,
            })), ['Subject', 'Recipient', 'Email', 'Type', 'Status', 'Delivered', 'Opened', 'Clicked', 'Created', 'ProviderMessageId'])} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 11px', border: '1px solid #dbe3ec', borderRadius: 8, background: '#fff', color: '#334155', cursor: 'pointer', fontSize: 12.5 }}><Download size={15} />CSV</button>
          </div>
        </div>

        {visibleJobs.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <span style={{ display: 'inline-grid', placeItems: 'center', width: 48, height: 48, borderRadius: 14, background: '#eff6ff', color: '#2563eb' }}><Mail size={22} /></span>
            <h3 style={{ margin: '14px 0 5px', color: '#0f172a', fontSize: 15, fontWeight: 700 }}>
              {mode === 'approvals' ? 'No campaigns awaiting approval' : jobs.length ? 'No matching messages' : 'No campaign messages yet'}
            </h3>
            <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
              {mode === 'approvals'
                ? 'All queued campaigns have been reviewed. Create a newsletter or festival wish to submit one for approval.'
                : jobs.length
                  ? 'Try a different search or status.'
                  : 'Create a newsletter or festival wish to start a campaign.'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: 850, borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr style={{ background: '#f8fafc', color: '#64748b', textAlign: 'left', fontSize: 10.5, letterSpacing: '.07em', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 20px' }}>Campaign</th><th style={{ padding: '12px 14px' }}>Recipient</th><th style={{ padding: '12px 14px' }}>Type</th><th style={{ padding: '12px 14px' }}>Status</th><th style={{ padding: '12px 14px' }}>Engagement</th><th style={{ padding: '12px 20px' }}>Created</th><th style={{ padding: '12px 18px' }} />
              </tr></thead>
              <tbody>
                {currentJobs.map((job) => {
                  const id = job.jobId || job._id;
                  const expanded = expandedId === id;
                  const engagementValues = [job.deliveredCount, job.openedCount, job.clickedCount];
                  const engagement = engagementValues.every((value) => value != null) ? engagementValues.reduce<number>((sum, value) => sum + Number(value), 0) : null;
                  return (
                    <React.Fragment key={job._id || id}>
                      <tr style={{ borderTop: '1px solid #edf2f7' }}>
                        <td style={{ padding: '14px 20px', maxWidth: 340 }}>
                          <div style={{ overflow: 'hidden', color: '#0f172a', fontWeight: 680, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.subject || 'Untitled campaign'}</div>
                          <div style={{ marginTop: 4, color: '#94a3b8', fontSize: 11.5 }}>ID {id || '—'}</div>
                        </td>
                        <td style={{ padding: '14px', color: '#334155' }}>{displayRecipientName(job.recipientName) || job.recipientEmail || '—'}<div style={{ marginTop: 3, color: '#94a3b8', fontSize: 11.5 }}>{displayRecipientName(job.recipientName) ? job.recipientEmail : ''}</div></td>
                        <td style={{ padding: '14px', color: '#475569', textTransform: 'capitalize' }}>{(job.campaignType || 'campaign').replace(/[_-]/g, ' ')}</td>
                        <td style={{ padding: '14px' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {isScheduledJob(job) && getStatus(job.status) !== 'Scheduled' && <StatusBadge status="SCHEDULED" />}
                            <StatusBadge status={job.status} />
                          </div>
                        </td>
                        <td style={{ padding: '14px', color: '#475569' }}>
                          {((job.deliveredCount ?? 0) > 0 ? job.deliveredCount : ((job.openedCount ?? 0) > 0 || (job.clickedCount ?? 0) > 0 ? 1 : (job.deliveredCount ?? '—')))} delivered · {job.openedCount ?? '—'} opens · {job.clickedCount ?? '—'} clicks
                        </td>
                        <td style={{ padding: '14px 20px', color: '#64748b', whiteSpace: 'nowrap' }}>{formatDate(job.createdAt)}</td>
                        <td style={{ padding: '14px 18px', textAlign: 'right', whiteSpace: 'nowrap', position: 'relative' }}>
                          <button type="button" onClick={() => setViewingJob(job)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 0, background: 'transparent', color: '#0f172a', fontSize: 12.5, fontWeight: 650, cursor: 'pointer', marginRight: 8 }}><Eye size={14} /> View</button>
                          <button type="button" onClick={() => setDetailJob(job)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, border: 0, background: 'transparent', color: '#2563eb', fontSize: 12.5, fontWeight: 650, cursor: 'pointer' }}>Details<ChevronDown size={14} /></button>
                          {mode === 'templates' && canWrite && job.status === 'DRAFT' && <button type="button" onClick={() => onLoadIntoStudio(job)} style={{ marginLeft: 8, padding: '5px 9px', border: '1px solid #bfdbfe', borderRadius: 6, background: '#eff6ff', color: '#1d4ed8', cursor: 'pointer', fontSize: 12, fontWeight: 650 }}>Load</button>}
                          {canWrite && (
                            <button
                              type="button"
                              aria-label="More actions"
                              onClick={() => setOpenRowMenuId((prev) => (prev === id ? null : id))}
                              style={{ marginLeft: 6, padding: '4px 9px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', color: '#475569', cursor: 'pointer', fontSize: 14, fontWeight: 700, lineHeight: 1 }}
                            >
                              ⋯
                            </button>
                          )}
                          {openRowMenuId === id && canWrite && (
                            <div style={{ position: 'absolute', right: 18, top: '100%', marginTop: -6, minWidth: 160, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, boxShadow: '0 10px 25px rgba(15,23,42,0.12)', zIndex: 30, padding: 4, display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                              {(mode === 'templates' || mode === 'reports') && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setOpenRowMenuId(null);
                                    setSaveTplJob(job);
                                    setSaveTplName(job.subject || 'Untitled template');
                                    setSaveTplNewFolder('');
                                    try {
                                      const res = await api.getTemplateFolders();
                                      const list = res.folders || [];
                                      setTplFolders(list);
                                      setSaveTplFolderId(list[0]?._id || '');
                                    } catch {
                                      setTplFolders([]);
                                      setSaveTplFolderId('');
                                    }
                                  }}
                                  style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#1d4ed8', fontWeight: 600 }}
                                >
                                  Save as Template
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  setSaveAsJob(job);
                                  setSaveAsTitle(`${job.subject || 'Untitled campaign'} (Copy)`);
                                }}
                                style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a' }}
                              >
                                Save As
                              </button>
                              {canApprove && job.status === 'PENDING_APPROVAL' && (
                                <button type="button" onClick={() => { setOpenRowMenuId(null); void runAction(job, 'approve'); }} style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#047857' }}>
                                  Approve
                                </button>
                              )}
                              {mode !== 'templates' && ['SCHEDULED', 'DRAFT', 'QUEUED'].includes(job.status) && (
                                <button type="button" onClick={() => { setOpenRowMenuId(null); void runAction(job, 'cancel'); }} style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#b91c1c' }}>
                                  Cancel
                                </button>
                              )}
                              {job.status === 'SCHEDULED' && (
                                <button type="button" onClick={() => { setOpenRowMenuId(null); setReschedulingJob(job); setScheduleValue(''); }} style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#1d4ed8' }}>
                                  Reschedule
                                </button>
                              )}
                              {mode !== 'templates' && ['DRAFT', 'PENDING_APPROVAL', 'FAILED', 'BOUNCED', 'CANCELLED', 'QUEUED'].includes(job.status) && (
                                <button type="button" onClick={() => { setOpenRowMenuId(null); void runAction(job, 'archive'); }} style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#b45309' }}>
                                  Archive
                                </button>
                              )}
                              {job.status === 'DRAFT' && (
                                <button type="button" onClick={() => { setOpenRowMenuId(null); void runAction(job, 'deleteDraft'); }} style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#dc2626' }}>
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={safePage} total={visibleJobs.length} onPageChange={setPage} />
        <div style={{ padding: '12px 20px', borderTop: '1px solid #edf2f7', color: '#94a3b8', fontSize: 11.5 }}>Showing {visibleJobs.length} of {jobs.length} recipient messages. Campaign records and workflow behavior are unchanged.</div>
      </section>
      )}
      {(mode === 'approvals' || mode === 'reports') && (() => {
        const sentJobs = jobs.filter((j) => getStatus(j.status) === 'Sent' || String(j.status || '').toLowerCase().includes('bounce'));
        const sentTotal = sentJobs.length;
        const deliveredCount = sentJobs.filter((j) => (j.deliveredCount ?? 0) > 0 || (j.openedCount ?? 0) > 0 || (j.clickedCount ?? 0) > 0 || j.events?.some((e) => /open|click|deliver/i.test(e.type)) || getStatus(j.status) === 'Sent').length;
        const openersCount = sentJobs.filter((j) => (j.openedCount ?? 0) > 0 || j.events?.some((e) => e.type.toLowerCase().includes('open'))).length;
        const clickersCount = sentJobs.filter((j) => (j.clickedCount ?? 0) > 0 || j.events?.some((e) => e.type.toLowerCase().includes('click'))).length;
        const bouncedCount = jobs.filter((j) => String(j.status || '').toLowerCase() === 'bounced' || j.events?.some((e) => e.type.toLowerCase().includes('bounce'))).length;
        const pct = (n: number) => (sentTotal > 0 ? ((n / sentTotal) * 100).toFixed(2) : '0.00');

        const byDate = new Map<string, { sent: number; delivered: number; opens: number; clicks: number; bounced: number }>();
        sentJobs.forEach((j) => {
          const d = j.createdAt ? new Date(j.createdAt).toISOString().slice(0, 10) : 'Unknown';
          const cur = byDate.get(d) || { sent: 0, delivered: 0, opens: 0, clicks: 0, bounced: 0 };
          cur.sent += 1;
          if ((j.deliveredCount ?? 0) > 0 || String(j.status || '').toLowerCase() === 'sent') cur.delivered += 1;
          if ((j.openedCount ?? 0) > 0 || j.events?.some((e) => e.type.toLowerCase().includes('open'))) cur.opens += 1;
          if ((j.clickedCount ?? 0) > 0 || j.events?.some((e) => e.type.toLowerCase().includes('click'))) cur.clicks += 1;
          if (String(j.status || '').toLowerCase() === 'bounced' || j.events?.some((e) => e.type.toLowerCase().includes('bounce'))) cur.bounced += 1;
          byDate.set(d, cur);
        });
        const seriesDates = Array.from(byDate.keys()).sort().slice(-7);
        const maxVal = Math.max(1, ...seriesDates.map((d) => {
          const v = byDate.get(d)!;
          return Math.max(v.sent, v.delivered, v.opens, v.clicks, v.bounced);
        }));
        const buildPoints = (key: 'sent' | 'delivered' | 'opens' | 'clicks' | 'bounced') =>
          seriesDates.map((d, i) => {
            const x = seriesDates.length === 1 ? 300 : 40 + (i / (seriesDates.length - 1)) * 560;
            const y = 130 - ((byDate.get(d)![key] / maxVal) * 105);
            return `${x},${y}`;
          }).join(' ');

        const allEventRows = jobs.flatMap((j) =>
          (j.events && j.events.length > 0)
            ? j.events.map((ev, idx) => ({
                id: `${j._id}-${idx}`,
                job: j,
                event: ev.type,
                date: ev.timestamp || j.createdAt,
                subject: j.subject || 'Untitled campaign',
                to: j.recipientEmail || '—',
                tag: (j as any).type || (j as any).campaignType || 'campaign',
              }))
            : []
        ).sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
        const eventRows = allEventRows.slice(0, eventsLimit);

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
            <section style={{ padding: 20, border: '1px solid #e2e8f0', borderRadius: 14, background: '#fff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
                <div>
                  <span style={{ fontSize: 24, fontWeight: 700, color: '#0f172a' }}>{sentTotal}</span>{' '}
                  <span style={{ fontSize: 13, color: '#64748b' }}>emails sent</span>
                </div>
                <span style={{ fontSize: 12, color: '#64748b' }}>Statistics (live queue data)</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
                {[
                  { label: 'Delivered', val: pct(deliveredCount), color: '#3b82f6' },
                  { label: 'Trackable openers', val: pct(openersCount), color: '#10b981' },
                  { label: 'Unique clickers', val: pct(clickersCount), color: '#059669' },
                  { label: 'Bounced', val: pct(bouncedCount), color: '#ef4444' },
                ].map((m) => (
                  <div key={m.label}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6, color: '#334155' }}>
                      <span>{m.label}</span>
                      <span style={{ fontWeight: 600 }}>{m.val}%</span>
                    </div>
                    <div style={{ height: 7, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, Number(m.val))}%`, height: '100%', background: m.color, borderRadius: 999 }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section style={{ padding: 20, border: '1px solid #e2e8f0', borderRadius: 14, background: '#fff' }}>
              {seriesDates.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: '#64748b', fontSize: 12.5 }}>
                  No sent email dates in this view yet.
                </div>
              ) : (
                <svg viewBox="0 0 640 160" style={{ width: '100%', height: 180, display: 'block' }}>
                  {[0, 0.5, 1].map((t) => (
                    <line key={t} x1="40" y1={130 - t * 105} x2="600" y2={130 - t * 105} stroke="#f1f5f9" strokeWidth="1" />
                  ))}
                  <polyline fill="none" stroke="#6366f1" strokeWidth="2" points={buildPoints('sent')} />
                  <polyline fill="none" stroke="#3b82f6" strokeWidth="2" points={buildPoints('delivered')} />
                  <polyline fill="none" stroke="#10b981" strokeWidth="2" points={buildPoints('opens')} />
                  <polyline fill="none" stroke="#eab308" strokeWidth="2" points={buildPoints('clicks')} />
                  <polyline fill="none" stroke="#ef4444" strokeWidth="2" points={buildPoints('bounced')} />
                  {seriesDates.map((d, i) => {
                    const x = seriesDates.length === 1 ? 300 : 40 + (i / (seriesDates.length - 1)) * 560;
                    return <text key={d} x={x} y="150" textAnchor="middle" fontSize="10" fill="#64748b">{d}</text>;
                  })}
                </svg>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, color: '#475569', marginTop: 8 }}>
                <span><span style={{ color: '#6366f1' }}>●</span> Sent</span>
                <span><span style={{ color: '#3b82f6' }}>●</span> Delivered</span>
                <span><span style={{ color: '#10b981' }}>●</span> Trackable openers</span>
                <span><span style={{ color: '#eab308' }}>●</span> Unique clickers</span>
                <span><span style={{ color: '#ef4444' }}>●</span> Bounced</span>
              </div>
            </section>

            <section style={{ padding: 20, border: '1px solid #e2e8f0', borderRadius: 14, background: '#fff' }}>
              <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Messages &amp; Events</h2>
              {eventRows.length === 0 ? (
                <div style={{ color: '#64748b', fontSize: 12.5 }}>No open, click, or bounce events recorded yet.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                        <th style={{ padding: '8px 6px', width: 36 }} />
                        <th style={{ padding: '8px 6px' }}>Events</th>
                        <th style={{ padding: '8px 6px' }}>Date</th>
                        <th style={{ padding: '8px 6px' }}>Subject</th>
                        <th style={{ padding: '8px 6px' }}>To</th>
                        <th style={{ padding: '8px 6px' }}>Tags</th>
                      </tr>
                    </thead>
                    <tbody>
                      {eventRows.map((row) => (
                        <tr key={row.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '8px 6px' }}>
                            <button
                              type="button"
                              aria-label="View event details"
                              onClick={() => setSelectedEventJob(row.job)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6366f1', display: 'inline-flex', alignItems: 'center', padding: 4 }}
                            >
                              <Eye size={15} />
                            </button>
                          </td>
                          <td style={{ padding: '8px 6px' }}>
                            <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: '#eef2ff', color: '#4338ca' }}>
                              {row.event}
                            </span>
                          </td>
                          <td style={{ padding: '8px 6px', color: '#475569' }}>{row.date ? new Date(row.date).toLocaleString() : '—'}</td>
                          <td style={{ padding: '8px 6px', fontWeight: 500, color: '#0f172a' }}>{row.subject}</td>
                          <td style={{ padding: '8px 6px', color: '#475569' }}>{row.to}</td>
                          <td style={{ padding: '8px 6px', color: '#64748b' }}>{row.tag}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {allEventRows.length > eventsLimit && (
                    <div style={{ marginTop: 12, textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setEventsLimit((n) => n + 15)}
                        className="btn btn-secondary"
                        style={{ fontSize: 12 }}
                      >
                        Show more ({allEventRows.length - eventsLimit} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {mode === 'approvals' && <section style={{ marginTop: 16, padding: 20, border: '1px solid #e2e8f0', borderRadius: 14, background: '#fff' }}><h2 style={{ margin: '0 0 6px', fontSize: 16 }}>Engaged — clicked</h2><p style={{ margin: '0 0 12px', color: '#64748b', fontSize: 12.5 }}>Derived from click events, not a CRM.</p>{jobs.filter((job) => job.events?.some((event) => event.type.toLowerCase().includes('click'))).map((job) => <div key={job._id} style={{ padding: '10px 0', borderTop: '1px solid #edf2f7', fontSize: 12.5 }}><strong>{job.subject || 'Untitled campaign'}</strong> · {job.recipientEmail}{job.events?.filter((event) => event.type.toLowerCase().includes('click')).map((event, index) => <div key={index} style={{ marginTop: 4, color: '#2563eb', overflowWrap: 'anywhere' }}>{event.link || 'Clicked URL not included in webhook'}</div>)}</div>)}{jobs.every((job) => !job.events?.some((event) => event.type.toLowerCase().includes('click'))) && <div style={{ color: '#64748b', fontSize: 12.5 }}>No click events are recorded in the loaded campaign queue.</div>}</section>}
      {selectedEventJob && (() => {
        const job = selectedEventJob;
        const html = (job as any).htmlEmail || (job as any).htmlBody || (job as any).bodyHtml || (job as any).html || '';
        const clickTimestamps = (job.events || [])
          .filter((ev) => ev.type.toLowerCase().includes('click') && ev.timestamp)
          .map((ev) => new Date(ev.timestamp!).getTime())
          .sort((a, b) => a - b);
        const hasRapidScannerClicks = clickTimestamps.some((t, i) => i > 0 && t - clickTimestamps[i - 1] <= 6000);
        const clickCounts = new Map<string, number>();
        (job.events || []).forEach((ev) => {
          if (ev.type.toLowerCase().includes('click') && ev.link) {
            clickCounts.set(ev.link, (clickCounts.get(ev.link) || 0) + 1);
          }
        });
        const clickedLinks = Array.from(clickCounts.entries());
        return (
          <div role="presentation" onClick={() => setSelectedEventJob(null)} style={{ position: 'fixed', inset: 0, zIndex: 1100, display: 'grid', placeItems: 'center', padding: 18, background: 'rgba(15,23,42,.45)' }}>
            <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} style={{ width: 'min(100%, 1160px)', maxHeight: '92vh', overflowY: 'auto', padding: 24, borderRadius: 14, background: '#fff', boxShadow: '0 24px 60px rgba(15,23,42,.25)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>{job.subject || 'Untitled campaign'}</h2>
                <button type="button" aria-label="Close" onClick={() => setSelectedEventJob(null)} style={{ border: 0, background: 'transparent', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>×</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
                  <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Details</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5, marginBottom: 14 }}>
                    <div><div style={{ color: '#64748b', fontSize: 11 }}>{job.status === 'DRAFT' ? 'Saved on' : 'Sent on'}</div><div style={{ color: '#0f172a', fontWeight: 500 }}>{job.createdAt ? new Date(job.createdAt).toLocaleString() : '—'}</div></div>
                    <div><div style={{ color: '#64748b', fontSize: 11 }}>Sender (From)</div><div style={{ color: '#0f172a', fontWeight: 500 }}>{(job as any).senderEmail || '—'}</div></div>
                    <div><div style={{ color: '#64748b', fontSize: 11 }}>Recipient (To)</div><div style={{ color: '#0f172a', fontWeight: 500 }}>{job.recipientEmail || '—'}</div></div>
                    <div><div style={{ color: '#64748b', fontSize: 11 }}>Message ID</div><div style={{ color: '#0f172a', fontWeight: 500, wordBreak: 'break-all' }}>{job.providerMessageId || job._id}</div></div>
                  </div>
                  {html && (
                    <div>
                      <iframe title="Email thumbnail" srcDoc={html} sandbox="" style={{ width: '100%', height: 420, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff' }} />
                      <button type="button" onClick={() => { setSelectedEventJob(null); setViewingJob(job); }} style={{ marginTop: 8, width: '100%', background: 'none', border: 'none', color: '#4f46e5', fontWeight: 600, fontSize: 12.5, cursor: 'pointer' }}>
                        Open preview
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: '#0f172a' }}>History</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {(job.events || []).map((ev, idx) => (
                        <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 12.5 }}>
                          <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#ecfdf5', color: '#059669', display: 'inline-grid', placeItems: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>•</span>
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f172a', textTransform: 'capitalize' }}>{ev.type}</div>
                            <div style={{ color: '#64748b', fontSize: 11.5 }}>{ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '—'}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Clicked links</h3>
                      {hasRapidScannerClicks && (
                        <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' }}>
                          Possible scanner (rapid clicks ≤ 6s)
                        </span>
                      )}
                    </div>
                    {clickedLinks.length === 0 ? (
                      <div style={{ color: '#64748b', fontSize: 12.5 }}>No clicked links recorded.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {clickedLinks.map(([link, count]) => (
                          <div key={link} style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: 8, fontSize: 12 }}>
                            <div style={{ color: '#64748b', fontSize: 11 }}>Links</div>
                            <a href={link} target="_blank" rel="noreferrer" style={{ color: '#2563eb', wordBreak: 'break-all' }}>{link}</a>
                            <div style={{ color: '#64748b', fontSize: 11, marginTop: 4 }}>Number of clicks: <strong style={{ color: '#0f172a' }}>{count}</strong></div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {viewingJob && (
        <div role="presentation" onClick={() => setViewingJob(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <div role="dialog" aria-modal="true" aria-label="Campaign preview" onClick={(e) => e.stopPropagation()} style={{ width: 'min(100%, 720px)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 22, borderRadius: 14, background: '#fff', border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>{viewingJob.subject || 'Untitled campaign'}</h2>
                <div style={{ marginTop: 4, fontSize: 12, color: '#64748b' }}>To: {viewingJob.recipientEmail || '—'} · Status: {getStatus(viewingJob.status)}</div>
              </div>
              <button type="button" aria-label="Close preview" onClick={() => setViewingJob(null)} style={{ border: 0, background: 'transparent', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>×</button>
            </div>
            {((viewingJob as any).htmlEmail || (viewingJob as any).htmlBody || (viewingJob as any).bodyHtml || (viewingJob as any).html) ? (
              <iframe title="Email preview" srcDoc={(viewingJob as any).htmlEmail || (viewingJob as any).htmlBody || (viewingJob as any).bodyHtml || (viewingJob as any).html} sandbox="" style={{ width: '100%', height: 480, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff' }} />
            ) : (viewingJob as any).generatedContent || (viewingJob as any).headline ? (
              <div style={{ padding: 20, borderRadius: 10, border: '1px solid #e2e8f0', background: '#fff', maxHeight: 460, overflow: 'auto', display: 'grid', gap: 12 }}>
                {(() => {
                  const gc = (viewingJob as any).generatedContent || viewingJob;
                  return (
                    <>
                      {gc.headline && <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>{gc.headline}</h3>}
                      {gc.hero_body_1 && <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: '#334155' }}>{gc.hero_body_1}</p>}
                      {gc.hero_body_2 && <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: '#334155' }}>{gc.hero_body_2}</p>}
                      {Array.isArray(gc.pillars) && gc.pillars.length > 0 && (
                        <div style={{ display: 'grid', gap: 8, marginTop: 4 }}>
                          {gc.pillars.map((p: any, idx: number) => (
                            <div key={idx} style={{ padding: '10px 12px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                              {p.title && <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a' }}>{p.title}</div>}
                              {p.description && <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }}>{p.description}</div>}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            ) : (
              <div style={{ padding: 16, borderRadius: 8, background: '#f8fafc', color: '#475569', fontSize: 13, whiteSpace: 'pre-wrap' }}>
                {(viewingJob as any).brief || (viewingJob as any).bodyText || (viewingJob as any).text || 'No email body available for this draft.'}
              </div>
            )}
            {viewingJob.status === 'DRAFT' && canWrite && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                <button type="button" onClick={() => { const target = viewingJob; setViewingJob(null); onLoadIntoStudio(target); }} className="btn btn-primary" style={{ fontSize: 12.5 }}>
                  Load draft into Studio
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {detailJob && (
        <div role="presentation" onClick={() => setDetailJob(null)} style={{ position: 'fixed', inset: 0, zIndex: 1100, display: 'grid', placeItems: 'center', padding: 18, background: 'rgba(15,23,42,.45)' }}>
          <div role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()} style={{ width: 'min(100%, 960px)', maxHeight: '90vh', overflow: 'auto', padding: 24, borderRadius: 16, background: '#fff', boxShadow: '0 24px 60px rgba(15,23,42,.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, paddingBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>{detailJob.subject || 'Campaign Details'}</h3>
              <button type="button" onClick={() => setDetailJob(null)} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: '5px 12px', background: '#fff', color: '#475569', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>Close</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24, alignItems: 'start' }}>
              {/* Left: Details + Email Preview */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: '18px 20px' }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 14 }}>Details</div>
                <div style={{ display: 'grid', gap: 10, fontSize: 12.5 }}>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 11.5 }}>{detailJob.status === 'DRAFT' ? 'Saved on' : 'Sent on'}</div>
                    <div style={{ color: '#0f172a', fontWeight: 600 }}>{formatDate(detailJob.createdAt)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 11.5 }}>Recipient (To)</div>
                    <div style={{ color: '#0f172a', fontWeight: 600 }}>{detailJob.recipientName ? `${detailJob.recipientName} <${detailJob.recipientEmail}>` : detailJob.recipientEmail}</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 11.5 }}>Message ID</div>
                    <div style={{ color: '#334155', fontFamily: 'monospace', fontSize: 11.5, overflowWrap: 'anywhere' }}>{detailJob.providerMessageId || 'Not available'}</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 11.5 }}>Delivery note</div>
                    <div style={{ color: '#334155' }}>{detailJob.error || (detailJob.deliveredCount ? 'Delivery confirmed' : 'No delivery event recorded')}</div>
                  </div>
                </div>
                {(detailJob as any).htmlEmail && (
                  <div style={{ marginTop: 16 }}>
                    <iframe title="Campaign email preview" srcDoc={(detailJob as any).htmlEmail} sandbox="" style={{ width: '100%', height: 560, border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff' }} />
                  </div>
                )}
              </div>

              {/* Right: History vertical timeline + Clicked links */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: '18px 20px' }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 14 }}>History</div>
                <div style={{ position: 'relative', paddingLeft: 26, display: 'grid', gap: 16 }}>
                  <div style={{ position: 'absolute', left: 9, top: 8, bottom: 8, width: 2, background: '#e2e8f0' }} />
                  <div style={{ position: 'relative' }}>
                    <span style={{ position: 'absolute', left: -26, top: 2, width: 20, height: 20, borderRadius: '50%', background: '#f1f5f9', border: '2px solid #94a3b8', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Send size={10} color="#475569" />
                    </span>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>Sent</div>
                    <div style={{ color: '#64748b', fontSize: 11.5, marginTop: 2 }}>{formatDate(detailJob.createdAt)}</div>
                  </div>
                  {detailJob.events?.length ? (
                    detailJob.events.map((event, index) => {
                      const lower = event.type.toLowerCase();
                      const isClick = lower.includes('click');
                      const isOpen = lower.includes('open');
                      const isDelivered = lower.includes('deliver');
                      const dotBg = isClick ? '#dcfce7' : isOpen ? '#ede9fe' : isDelivered ? '#dbeafe' : '#f1f5f9';
                      const dotBorder = isClick ? '#16a34a' : isOpen ? '#7c3aed' : isDelivered ? '#2563eb' : '#64748b';
                      return (
                        <div key={`${event.type}-${index}`} style={{ position: 'relative' }}>
                          <span style={{ position: 'absolute', left: -26, top: 2, width: 20, height: 20, borderRadius: '50%', background: dotBg, border: `2px solid ${dotBorder}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} />
                          <div style={{ fontWeight: 700, color: isClick ? '#15803d' : isOpen ? '#6d28d9' : isDelivered ? '#1d4ed8' : '#0f172a' }}>
                            {getEventLabel(event.type)}
                          </div>
                          {isClick && event.link && isSafeLink(event.link) && (
                            <a href={event.link} target="_blank" rel="noopener noreferrer" title={event.link} style={{ display: 'block', marginTop: 2, fontSize: 11.5, overflowWrap: 'anywhere', color: '#2563eb', textDecoration: 'underline' }}>{event.link}</a>
                          )}
                          <div style={{ color: '#64748b', fontSize: 11.5, marginTop: 2 }}>{formatDate(event.timestamp)}</div>
                        </div>
                      );
                    })
                  ) : (
                    <div style={{ color: '#94a3b8', fontSize: 12 }}>No delivery, open, or click events recorded yet.</div>
                  )}
                </div>
                {(() => {
                  const linkCounts = new Map<string, number>();
                  for (const ev of detailJob.events || []) {
                    if (ev.type.toLowerCase().includes('click') && ev.link && isSafeLink(ev.link)) {
                      linkCounts.set(ev.link, (linkCounts.get(ev.link) || 0) + 1);
                    }
                  }
                  const clickedLinks = Array.from(linkCounts.entries());
                  if (!clickedLinks.length) return null;
                  return (
                    <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>Clicked links</div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                            <th style={{ padding: '6px 8px 6px 0', fontWeight: 600 }}>Links</th>
                            <th style={{ padding: '6px 0 6px 8px', fontWeight: 600, textAlign: 'right', whiteSpace: 'nowrap' }}>Number of clicks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {clickedLinks.map(([url, count]) => (
                            <tr key={url} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 8px 8px 0', overflowWrap: 'anywhere' }}>
                                <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>{url}</a>
                              </td>
                              <td style={{ padding: '8px 0 8px 8px', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>{count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {reschedulingJob && <div role="presentation" onClick={() => setReschedulingJob(null)} style={{ position: 'fixed', inset: 0, zIndex: 1100, display: 'grid', placeItems: 'center', padding: 18, background: 'rgba(15,23,42,.45)' }}><form role="dialog" aria-modal="true" aria-labelledby="reschedule-title" onSubmit={submitReschedule} onClick={(event) => event.stopPropagation()} style={{ width: 'min(100%, 440px)', padding: 22, borderRadius: 14, background: '#fff', boxShadow: '0 24px 60px rgba(15,23,42,.25)' }}><h2 id="reschedule-title" style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>Reschedule campaign</h2><p style={{ color: '#64748b', fontSize: 12.5 }}>Choose a future local date and time.</p><label style={{ display: 'grid', gap: 6, marginTop: 14, color: '#334155', fontSize: 12.5 }}>Date and time<input required type="datetime-local" value={scheduleValue} onChange={(event) => setScheduleValue(event.target.value)} style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 7 }} /></label><label style={{ display: 'grid', gap: 6, marginTop: 12, color: '#334155', fontSize: 12.5 }}>Timezone<input required value={scheduleTimezone} onChange={(event) => setScheduleTimezone(event.target.value)} style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 7 }} /></label><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}><button type="button" className="btn btn-secondary" onClick={() => setReschedulingJob(null)}>Cancel</button><button type="submit" disabled={Boolean(pendingAction)} className="btn btn-primary">{pendingAction?.startsWith('reschedule:') ? 'Saving…' : 'Save schedule'}</button></div></form></div>}
      {saveTplJob && (
        <div role="presentation" onClick={() => setSaveTplJob(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const name = saveTplName.trim();
              if (!name) return;
              setPendingAction(`saveTpl:${saveTplJob.jobId || saveTplJob._id}`);
              try {
                let targetFolderId = saveTplFolderId;
                if (saveTplNewFolder.trim()) {
                  const created = await api.createTemplateFolder(saveTplNewFolder.trim());
                  targetFolderId = created.folder._id;
                }
                if (!targetFolderId) {
                  onToast('error', 'Please select or create a folder.');
                  setPendingAction(null);
                  return;
                }
                await api.createSavedTemplate({
                  name,
                  folderId: targetFolderId,
                  campaignType: saveTplJob.campaignType || 'newsletter',
                  subject: saveTplJob.subject || name,
                  headline: (saveTplJob as any).headline || name,
                  hero_body_1: (saveTplJob as any).hero_body_1 || '',
                  hero_body_2: (saveTplJob as any).hero_body_2 || '',
                  pillars: (saveTplJob as any).pillars || [],
                  generatedContent: (saveTplJob as any).generatedContent,
                  greeting: (saveTplJob as any).greeting || '',
                  ctaText: (saveTplJob as any).ctaText || '',
                  ctaUrl: (saveTplJob as any).ctaUrl || '',
                  images: (saveTplJob as any).images || [],
                  htmlEmail: (saveTplJob as any).htmlEmail || '',
                  brief: (saveTplJob as any).brief || '',
                  sourceJobId: saveTplJob.jobId || saveTplJob._id || '',
                  sourceStatus: saveTplJob.status === 'DRAFT' ? 'DRAFT' : 'SENT',
                  recipientName: saveTplJob.recipientName || '',
                });
                setSaveTplJob(null);
                onToast('success', `Saved template "${name}".`);
              } catch (err: any) {
                onToast('error', err?.message || 'Failed to save template.');
              } finally {
                setPendingAction(null);
              }
            }}
            style={{ width: 'min(100%, 460px)', padding: 22, borderRadius: 14, background: '#fff', boxShadow: '0 20px 25px -5px rgba(15,23,42,.15)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Save as Template</h3>
              <button type="button" aria-label="Close" onClick={() => setSaveTplJob(null)} style={{ border: 0, background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#64748b' }}>×</button>
            </div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Template Name</label>
            <input autoFocus required value={saveTplName} onChange={(e) => setSaveTplName(e.target.value)} placeholder="e.g. Q1 Healthcare Newsletter" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 12 }} />
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Folder</label>
            <select value={saveTplFolderId} onChange={(e) => setSaveTplFolderId(e.target.value)} disabled={Boolean(saveTplNewFolder.trim())} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 10, background: '#fff' }}>
              <option value="">Select existing folder…</option>
              {tplFolders.map((f) => <option key={f._id} value={f._id}>{f.name}</option>)}
            </select>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Or create new folder</label>
            <input value={saveTplNewFolder} onChange={(e) => setSaveTplNewFolder(e.target.value)} placeholder="e.g. Healthcare, BFSI, AI" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 16 }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setSaveTplJob(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={!saveTplName.trim() || (!saveTplFolderId && !saveTplNewFolder.trim()) || Boolean(pendingAction)}>
                {pendingAction?.startsWith('saveTpl:') ? 'Saving…' : 'Save Template'}
              </button>
            </div>
          </form>
        </div>
      )}
      {saveAsJob && (
        <div role="presentation" onClick={() => setSaveAsJob(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const title = saveAsTitle.trim();
              if (!title) return;
              const job = saveAsJob;
              setPendingAction(`saveAs:${job.jobId || job._id}`);
              try {
                await api.saveDraft({
                  campaignType: job.campaignType || 'newsletter',
                  brief: (job as any).brief || title,
                  recipientEmail: job.recipientEmail || undefined,
                  recipientName: job.recipientName || undefined,
                  company: (job as any).company || undefined,
                  subject: title,
                  headline: (job as any).headline || title,
                  hero_body_1: (job as any).hero_body_1 || '',
                  hero_body_2: (job as any).hero_body_2 || '',
                  pillars: (job as any).pillars || [],
                  generatedContent: (job as any).generatedContent,
                  htmlEmail: (job as any).htmlEmail || '',
                });
                setSaveAsJob(null);
                await onRefresh();
                onToast('success', `Saved as "${title}".`);
              } catch (err: any) {
                onToast('error', err?.message || 'Failed to save campaign.');
              } finally {
                setPendingAction(null);
              }
            }}
            style={{ width: 'min(100%, 440px)', padding: 22, borderRadius: 14, background: '#fff', boxShadow: '0 20px 25px -5px rgba(15,23,42,.15)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Save Campaign As</h3>
              <button type="button" aria-label="Close" onClick={() => setSaveAsJob(null)} style={{ border: 0, background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#64748b' }}>×</button>
            </div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 6 }}>Campaign Name / Subject</label>
            <input
              autoFocus
              required
              value={saveAsTitle}
              onChange={(e) => setSaveAsTitle(e.target.value)}
              placeholder="Enter campaign name..."
              style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 16 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setSaveAsJob(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={!saveAsTitle.trim() || Boolean(pendingAction)}>
                {pendingAction?.startsWith('saveAs:') ? 'Saving…' : 'Save Draft'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
