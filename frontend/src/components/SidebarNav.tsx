'use client';

import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Newspaper,
  PartyPopper,
  Users,
  Search,
  BarChart3,
  ShieldBan,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  FileEdit,
  HeartHandshake,
  Globe,
  X,
  CalendarDays,
  Settings,
  ExternalLink,
  Send,
  CheckCircle2,
  FolderOpen,
} from 'lucide-react';

const COMPETITOR_INTELLIGENCE_URL =
  process.env.NEXT_PUBLIC_COMPETITOR_INTELLIGENCE_URL || 'http://localhost:3001/competitor-intelligence';

export type PageKey =
  | 'dashboard'
  | 'studio'
  | 'campaigns'
  | 'templates'
  | 'approvals'
  | 'calendar'
  | 'occasion'
  | 'audience'
  | 'campaign-detail'
  | 'unsubscribe'
  | 'saved-templates'
  | 'settings'
  | 'sci-dashboard'
  | 'sci-analyses'
  | 'sci-reports'
  | 'sci-settings';

interface SidebarNavProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
  contactsCount: number;
  queueCount: number;
  failedCount?: number;
  pendingApprovalCount?: number;
  suppressedCount: number;
  backendOk: boolean;
  mongoConnected: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userRole?: string;
  agentPermissions?: { digitalNurturing?: boolean; competitorIntelligence?: boolean };
}

export default function SidebarNav({
  activePage,
  onSelectPage,
  contactsCount,
  queueCount,
  failedCount,
  pendingApprovalCount,
  suppressedCount,
  backendOk,
  mongoConnected,
  mobileOpen,
  onCloseMobile,
  userRole,
  agentPermissions,
}: SidebarNavProps) {
  const canSeeNurturing =
    userRole === 'super_admin' || userRole === 'admin' || agentPermissions?.digitalNurturing !== false;
  const canSeeCompetitor =
    userRole === 'super_admin' || userRole === 'admin' || agentPermissions?.competitorIntelligence === true;
  const [collapsed, setCollapsed] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    nurturing: true,
    sci: true,
    studio: true,
    engagement: true,
    contacts: true,
    intel: true,
    intelSub: true,
    reports: true,
  });
  const isCollapsed = collapsed && !mobileOpen;

  useEffect(() => {
    try {
      const savedCollapsed = window.localStorage.getItem('sns_sidebar_collapsed_v1');
      const savedGroups = window.localStorage.getItem('sns_sidebar_groups_v1');
      if (savedCollapsed !== null) setCollapsed(savedCollapsed === 'true');
      if (savedGroups) {
        const parsed = JSON.parse(savedGroups);
        if (parsed && typeof parsed === 'object') setOpenGroups((previous) => ({ ...previous, ...parsed }));
      }
    } catch {
      // Keep the in-memory defaults if browser storage is unavailable or malformed.
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    try {
      window.localStorage.setItem('sns_sidebar_collapsed_v1', String(collapsed));
      window.localStorage.setItem('sns_sidebar_groups_v1', JSON.stringify(openGroups));
    } catch {
      // Sidebar preferences remain usable for this session if storage is unavailable.
    }
  }, [collapsed, openGroups, preferencesLoaded]);

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleNavigate = (page: PageKey, parents: string[]) => {
    setOpenGroups((prev) => {
      const next = { ...prev };
      for (const p of parents) next[p] = true;
      return next;
    });
    onSelectPage(page);
    onCloseMobile();
  };

  const renderPageItem = (
    page: PageKey,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    parents: string[],
    badge?: string | number,
    alert = false
  ) => {
    const isActive = activePage === page;
    const sectionName = parents.includes('sci') ? 'SEO' : page === 'settings' ? 'Settings' : 'Nurturing';
    const tooltipText = `${sectionName}: ${label}${alert && badge !== undefined ? ` (${badge})` : ''}`;
    return (
      <button
        key={page}
        type="button"
        title={isCollapsed ? tooltipText : undefined}
        onClick={() => handleNavigate(page, parents)}
        className={`group relative flex items-center ${
          isCollapsed ? 'w-10 h-10 justify-center px-0' : 'w-full justify-between pl-7 pr-3 py-2'
        } rounded-lg text-[13px] transition-colors ${
          isActive
            ? 'bg-[#eef4ff] text-[#0176d3] font-semibold'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-normal'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="relative inline-flex"><Icon className="w-4 h-4 shrink-0" />{isCollapsed && alert && badge !== undefined && <span className="absolute -top-2 -right-2 min-w-[15px] h-[15px] px-0.5 grid place-items-center rounded-full bg-red-600 text-white text-[9px] font-bold">{badge}</span>}</span>
          {!isCollapsed && <span className="truncate">{label}</span>}
        </span>
        {isCollapsed && (
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-full ml-2 z-50 px-2 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-md">
            {tooltipText}
          </span>
        )}
        {!isCollapsed && badge !== undefined && (
          <span
            className={`ml-2 px-2 py-0.5 text-[10.5px] rounded-full font-semibold shrink-0 ${
              alert ? 'bg-red-100 text-red-700' : isActive ? 'bg-blue-100 text-[#0176d3]' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {badge}
          </span>
        )}
      </button>
    );
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none">
      {/* Brand Header */}
      <div
        className={`px-4 py-3.5 border-b border-slate-200 flex items-center ${
          isCollapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/sns_square_logo.png" alt="SNS Square" className="h-7 w-auto shrink-0" />
          {!isCollapsed && (
            <div className="truncate">
              <div className="font-bold text-sm text-[#032d60] leading-tight">SNS SQUARE</div>
              <div className="text-[11px] text-slate-500">CGC Command Centre</div>
            </div>
          )}
        </div>

      </div>

      {/* Command Centre Heading + Collapse Toggle */}
      <div
        className={`px-3.5 py-2.5 border-b border-slate-100 flex items-center ${
          isCollapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        {!isCollapsed && (
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Command Centre
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Navigation Tree */}
      <nav className={`flex-1 ${isCollapsed ? 'overflow-visible' : 'overflow-y-auto'} p-2.5 space-y-1.5`} aria-label="Main Navigation">
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-1">
            {canSeeNurturing && (
              <>
                {renderPageItem('dashboard', 'Dashboard', LayoutDashboard, ['nurturing'])}
                {renderPageItem('studio', 'Newsletter', Newspaper, ['nurturing', 'studio'])}
                {renderPageItem('templates', 'Drafts', FileEdit, ['nurturing', 'studio'])}
                {renderPageItem('calendar', 'Festival Calendar', CalendarDays, ['nurturing', 'engagement'])}
                {renderPageItem('occasion', 'Festival Wishes', PartyPopper, ['nurturing', 'engagement'])}
                {renderPageItem('audience', 'Contacts', Users, ['nurturing', 'contacts'], `${contactsCount}`)}
                {renderPageItem('campaign-detail', 'Campaign Reports', BarChart3, ['nurturing', 'reports'], failedCount ? failedCount : `${queueCount}`, Boolean(failedCount))}
                {renderPageItem('approvals', 'Email Analytics', CheckCircle2, ['nurturing', 'reports'], pendingApprovalCount ? pendingApprovalCount : undefined, Boolean(pendingApprovalCount))}
                {renderPageItem('unsubscribe', 'Unsubscribe List', ShieldBan, ['nurturing', 'reports'], `${suppressedCount}`)}
                {renderPageItem('saved-templates', 'Templates', FolderOpen, ['nurturing', 'reports'])}
              </>
            )}
            {canSeeNurturing && canSeeCompetitor && <div className="w-8 border-t border-slate-200 my-1.5" />}
            {canSeeCompetitor && (
              <>
                {renderPageItem('sci-dashboard', 'Dashboard', LayoutDashboard, ['sci'])}
                {renderPageItem('sci-reports', 'Reports', BarChart3, ['sci'])}
                {renderPageItem('sci-analyses', 'Analyses', Search, ['sci'])}
                {renderPageItem('sci-settings', 'Settings', Settings, ['sci'])}
              </>
            )}
            <div className="w-8 border-t border-slate-200 my-1.5" />
            {renderPageItem('settings', 'Settings & Users', Settings, ['nurturing'])}
          </div>
        ) : (
        <>
        {/* AI AGENTS */}
        {!isCollapsed && (
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            AI Agents
          </div>
        )}

        {/* AGENT 1: Digital Client Nurturing */}
        {canSeeNurturing && (
          <div>
            {!isCollapsed && (
              <div className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-semibold text-slate-900 hover:bg-slate-100 transition-colors">
                <button
                  type="button"
                  onClick={() => handleNavigate('dashboard', ['nurturing'])}
                  className="flex items-center gap-2.5 flex-1 text-left min-w-0"
                >
                  <Sparkles className="w-4 h-4 shrink-0 text-[#0176d3]" />
                  <span className="truncate">Digital Client Nurturing</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleGroup('nurturing')}
                  aria-label="Toggle Digital Client Nurturing"
                  aria-expanded={openGroups.nurturing}
                  className="p-0.5 rounded hover:bg-slate-200"
                >
                  {openGroups.nurturing ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              </div>
            )}

          {(isCollapsed || openGroups.nurturing) && (
            <div className="mt-0.5 space-y-0.5">
              {renderPageItem('dashboard', 'Dashboard', LayoutDashboard, ['nurturing'])}

              {/* LEVEL 2: Studio */}
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup('studio')}
                  aria-expanded={openGroups.studio}
                  className="w-full flex items-center justify-between pl-4 pr-2.5 py-1.5 rounded-lg text-[12.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <FileEdit className="w-4 h-4 text-slate-500" />
                    <span>Studio</span>
                  </span>
                  {openGroups.studio ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              )}
              {(isCollapsed || openGroups.studio) && <>
                {renderPageItem('studio', 'Newsletter', Newspaper, ['nurturing', 'studio'], 'Briefing')}
                {renderPageItem('templates', 'Drafts', FileEdit, ['nurturing', 'studio'])}
              </>}

              {/* LEVEL 2: Engagement */}
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup('engagement')}
                  aria-expanded={openGroups.engagement}
                  className="w-full flex items-center justify-between pl-4 pr-2.5 py-1.5 rounded-lg text-[12.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <HeartHandshake className="w-4 h-4 text-slate-500" />
                    <span>Engagement</span>
                  </span>
                  {openGroups.engagement ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              )}
              {(isCollapsed || openGroups.engagement) && (
                <>
                  {renderPageItem('calendar', 'Festival Calendar', CalendarDays, ['nurturing', 'engagement'])}
                  {renderPageItem('occasion', 'Festival Wishes', PartyPopper, ['nurturing', 'engagement'])}
                </>
              )}

          {/* LEVEL 2: Contacts */}
          {(
            <div className={isCollapsed ? 'mt-1' : 'pl-2 mt-1'}>
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup('contacts')}
                  aria-expanded={openGroups.contacts}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-semibold text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-[#0176d3]" />
                    <span>Contacts</span>
                  </span>
                  {openGroups.contacts ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              )}
              {(isCollapsed || openGroups.contacts) && (
                <div className={isCollapsed ? 'mt-1 flex flex-col items-center gap-1' : 'mt-0.5 space-y-0.5'}>
                  {renderPageItem('audience', 'Contacts', Users, ['nurturing', 'contacts'], `${contactsCount}`)}
                </div>
              )}
            </div>
          )}

          {/* LEVEL 2: Reports */}
          {(
            <div className={isCollapsed ? 'mt-1' : 'pl-2 mt-1'}>
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup('reports')}
                  aria-expanded={openGroups.reports}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-semibold text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <BarChart3 className="w-4 h-4 text-[#0176d3]" />
                    <span>Reports</span>
                  </span>
                  {openGroups.reports ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              )}
              {(isCollapsed || openGroups.reports) && (
                <div className={isCollapsed ? 'mt-1 flex flex-col items-center gap-1' : 'mt-0.5 space-y-0.5'}>
                  {renderPageItem('campaign-detail', 'Campaign Reports', BarChart3, ['nurturing', 'reports'], failedCount ? failedCount : `${queueCount}`, Boolean(failedCount))}
                  {renderPageItem('approvals', 'Email Analytics', CheckCircle2, ['nurturing', 'reports'], pendingApprovalCount ? pendingApprovalCount : undefined, Boolean(pendingApprovalCount))}
                  {renderPageItem('unsubscribe', 'Unsubscribe List', ShieldBan, ['nurturing', 'reports'], `${suppressedCount}`)}
                {renderPageItem('saved-templates', 'Templates', FolderOpen, ['nurturing', 'reports'])}
                </div>
              )}
            </div>
          )}
          {isCollapsed && <div className="border-t border-slate-200 my-2" />}
          </div>
          )}
        </div>
        )}

        {/* AGENT 2: SEO Competitor Intelligence */}
        {canSeeCompetitor && (
          <div className="pt-1">
            {!isCollapsed && (
              <div className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-semibold text-slate-900 hover:bg-slate-100 transition-colors">
                <button
                  type="button"
                  onClick={() => handleNavigate('sci-dashboard', ['sci'])}
                  className="flex items-center gap-2.5 flex-1 text-left min-w-0"
                >
                  <Globe className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span className="truncate">SEO Competitor Intelligence</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleGroup('sci')}
                  aria-label="Toggle SEO Competitor Intelligence"
                  aria-expanded={openGroups.sci}
                  className="p-0.5 rounded hover:bg-slate-200"
                >
                  {openGroups.sci ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              </div>
            )}

            {(isCollapsed || openGroups.sci) && (
              <div className="mt-0.5 space-y-0.5 flex flex-col">
                {renderPageItem('sci-dashboard', 'Dashboard', LayoutDashboard, ['sci'])}
                {renderPageItem('sci-reports', 'Reports', BarChart3, ['sci'])}
                {renderPageItem('sci-analyses', 'Analyses', Search, ['sci'])}
                {renderPageItem('sci-settings', 'Settings', Settings, ['sci'])}
              </div>
            )}
          </div>
        )}

        <div className="mt-auto border-t border-slate-100 pt-2" />
        {renderPageItem('settings', 'Settings & Users', Settings, ['nurturing'])}
        </>
        )}
      </nav>

      {/* Footer Status */}
      {!isCollapsed && (
        <div className="px-4 py-3 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
          <div className="flex items-center justify-between">
            <span>API v1</span>
            <span className={backendOk ? 'text-emerald-600 font-semibold' : 'text-amber-600'}>
              {backendOk ? 'Connected' : 'Offline'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>MongoDB Atlas</span>
            <span className={mongoConnected ? 'text-emerald-600 font-semibold' : 'text-amber-600'}>
              {mongoConnected ? 'Connected' : 'Not Configured'}
            </span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block h-screen shrink-0 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        {navContent}
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
