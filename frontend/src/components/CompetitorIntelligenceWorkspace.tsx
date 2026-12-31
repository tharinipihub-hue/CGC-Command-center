'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Globe2, Loader2 } from 'lucide-react';
import { sciApi, SciAnalysis, SciUser } from '../lib/sciApi';
import SciDashboardTab from './sci/SciDashboardTab';
import SciAnalysesTab from './sci/SciAnalysesTab';
import SciReportsTab from './sci/SciReportsTab';
import SciSettingsTab from './sci/SciSettingsTab';

export type SciTab = 'dashboard' | 'analyses' | 'reports' | 'settings';

interface CompetitorIntelligenceWorkspaceProps {
  activeTab: SciTab;
  onSelectTab: (tab: SciTab) => void;
}

export default function CompetitorIntelligenceWorkspace({
  activeTab,
  onSelectTab,
}: CompetitorIntelligenceWorkspaceProps) {
  const [sciUser, setSciUser] = useState<SciUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [stats, setStats] = useState<Record<string, any> | null>(null);
  const [analyses, setAnalyses] = useState<SciAnalysis[]>([]);
  const [health, setHealth] = useState<Record<string, any> | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [openNewOnAnalyses, setOpenNewOnAnalyses] = useState(false);
  const [initialNewDomain, setInitialNewDomain] = useState('');
  const [analysisToOpen, setAnalysisToOpen] = useState<string | null>(null);

  const openAnalysisDetails = (id: string) => {
    setOpenNewOnAnalyses(false);
    setAnalysisToOpen(id);
    onSelectTab('analyses');
  };

  const loadWorkspaceData = useCallback(async () => {
    setDataLoading(true);
    setDataError('');
    try {
      const [statsResult, listResult, healthResult] = await Promise.allSettled([
        sciApi.getDashboardStats(),
        sciApi.listAnalyses(),
        sciApi.getHealth(),
      ]);
      const failures = [statsResult, listResult, healthResult]
        .filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failures.some(({ reason }) => reason?.status === 401)) {
        setSciUser(null);
        setDataError('Your Competitor Intelligence session expired. Please sign in again.');
        return;
      }
      if (statsResult.status === 'fulfilled') setStats(statsResult.value);
      if (healthResult.status === 'fulfilled') setHealth(healthResult.value);
      if (listResult.status === 'rejected') {
        setDataError(listResult.reason?.message || 'Failed to load analyses.');
        return;
      }
      const list = (listResult.value as any)?.analyses || (listResult.value as any)?.items || [];
      setAnalyses(Array.isArray(list) ? list : []);
    } catch (err: any) {
      if (err?.status === 401) {
        setSciUser(null);
      } else {
        setDataError(err?.message || 'Failed to load Competitor Intelligence data.');
      }
    } finally {
      setDataLoading(false);
    }
  }, []);

  const checkSession = useCallback(async () => {
    setAuthLoading(true);
    setSessionError('');
    try {
      const res = await sciApi.me();
      setSciUser(res.user);
      await loadWorkspaceData();
    } catch (err: any) {
      setSciUser(null);
      setSessionError(err?.status === 403 ? err?.message || 'Your account does not have Competitor Intelligence access.' : 'Sign in through the Command Centre to continue.');
    } finally {
      setAuthLoading(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  if (authLoading) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
        <div style={{ fontSize: 13 }}>Checking Competitor Intelligence session...</div>
      </div>
    );
  }

  if (!sciUser) {
    return (
      <div style={{ maxWidth: 520, margin: '36px auto', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 24 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Command Centre sign-in required</h3>
        <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
          {sessionError || 'Competitor Intelligence uses your Command Centre account. Sign in through the Command Centre to continue.'}
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {activeTab !== 'dashboard' && activeTab !== 'analyses' && (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Globe2 size={18} className="text-emerald-600" />
          <span style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>SEO Competitor Intelligence</span>
          <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: '#ecfdf5', color: '#047857', fontWeight: 600 }}>
            {sciUser.email} ({sciUser.role})
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {(['dashboard', 'analyses', 'reports', 'settings'] as SciTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setOpenNewOnAnalyses(false);
                onSelectTab(t);
              }}
              className={activeTab === t ? 'btn btn-primary' : 'btn btn-secondary'}
              style={{ fontSize: 12, padding: '5px 12px', textTransform: 'capitalize' }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      )}

      {dataError && (
        <div style={{ padding: 10, borderRadius: 8, background: '#fef2f2', color: '#b91c1c', fontSize: 13 }}>
          {dataError}
        </div>
      )}

      {activeTab === 'dashboard' && (
        <SciDashboardTab
          stats={stats}
          analyses={analyses}
          health={health}
          dataLoading={dataLoading}
          onCreateNew={(domain?: string) => {
            setInitialNewDomain(domain || '');
            setOpenNewOnAnalyses(true);
            onSelectTab('analyses');
          }}
          onViewAnalyses={() => {
            setOpenNewOnAnalyses(false);
            setAnalysisToOpen(null);
            onSelectTab('analyses');
          }}
          onViewAnalysis={openAnalysisDetails}
          onViewReports={() => onSelectTab('reports')}
          onViewSettings={() => onSelectTab('settings')}
        />
      )}

      {activeTab === 'analyses' && (
        <SciAnalysesTab
          analyses={analyses}
          sciUser={sciUser}
          initialShowNew={openNewOnAnalyses}
          initialNewDomain={initialNewDomain}
          initialAnalysisId={analysisToOpen}
          onRefreshData={loadWorkspaceData}
          onUnauthorized={() => setSciUser(null)}
        />
      )}

      {activeTab === 'reports' && (
        <SciReportsTab
          analyses={analyses}
          onViewAnalyses={() => {
            setOpenNewOnAnalyses(false);
            setAnalysisToOpen(null);
            onSelectTab('analyses');
          }}
          onViewAnalysis={openAnalysisDetails}
        />
      )}

      {activeTab === 'settings' && <SciSettingsTab sciUser={sciUser} />}
    </div>
  );
}
