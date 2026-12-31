'use client';

import React from 'react';
import {
  Activity,
  CheckCircle2,
  FileText,
  Globe,
  Plus,
  Sparkles,
} from 'lucide-react';

interface SciDashboardTabProps {
  stats?: Record<string, any> | null;
  analyses: any[];
  health?: Record<string, any> | null;
  dataLoading?: boolean;
  onCreateNew: (initialDomain?: string) => void;
  onViewAnalyses: () => void;
  onViewAnalysis: (id: string) => void;
  onViewReports: () => void;
  onViewSettings?: () => void;
}

export default function SciDashboardTab({
  stats,
  analyses,
  health,
  onCreateNew,
  onViewAnalyses,
  onViewAnalysis,
  onViewReports,
  onViewSettings,
}: SciDashboardTabProps) {
  const [quickDomain, setQuickDomain] = React.useState('');
  const completedList = analyses.filter((a) => a.status === 'completed');
  const runningList = analyses.filter((a) => a.status === 'running' || a.status === 'queued' || a.status === 'pending');
  const failedList = analyses.filter((a) => a.status === 'failed' || a.status === 'error');
  const completedCount = stats?.completed ?? completedList.length;
  const runningCount = stats?.running ?? runningList.length;
  const failedCount = stats?.failed ?? failedList.length;
  const totalCount = Math.max(completedCount + runningCount + failedCount, 1);
  const latestCompleted = completedList[0] || null;
  const latestCompletedId = latestCompleted?.id || latestCompleted?.analysisId || null;
  const companiesCompared = analyses.reduce((acc, a) => {
    const count = typeof a.selectedCompetitorsCount === 'number'
      ? a.selectedCompetitorsCount
      : typeof a.competitorsCount === 'number'
        ? a.competitorsCount
        : (Array.isArray(a.competitors) ? a.competitors.length : 0);
    return acc + count;
  }, 0);
  const reportsGenerated = analyses.filter((a) => a.pdf || a.xlsx || a.status === 'completed').length;

  const openLatestOrList = () => {
    if (latestCompletedId) {
      onViewAnalysis(latestCompletedId);
    } else {
      onViewAnalyses();
    }
  };

  const isBackendOnline = Boolean(health?.service || health?.mongodbConnected || health?.status === 'online' || health?.ok === true);
  const isMongoConnected = health?.mongodbConnected === true || health?.mongodb === 'connected';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top 4 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>Completed Runs</span>
            <Activity size={16} color="#2563eb" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#0f172a' }}>{completedCount}</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Successful competitor runs</div>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>Companies Compared</span>
            <Globe size={16} color="#10b981" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#0f172a' }}>{companiesCompared}</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Across completed analyses</div>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>Completed Analyses</span>
            <CheckCircle2 size={16} color="#8b5cf6" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#0f172a' }}>{completedCount}</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Research and reports completed</div>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>Reports Generated</span>
            <FileText size={16} color="#f59e0b" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#0f172a' }}>{reportsGenerated}</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>PDF &amp; Excel outputs</div>
        </div>
      </div>

      {/* Actions Bar */}
      <div className="panel" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a' }}>Competitor Intelligence Actions</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Launch a new 1–30 competitor comparison or inspect existing reports.
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            type="text"
            value={quickDomain}
            onChange={(e) => setQuickDomain(e.target.value)}
            placeholder="Enter domain (e.g. snssquare.com)"
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: 13,
              minWidth: 220,
              outline: 'none',
            }}
          />
          <button type="button" className="btn btn-primary" onClick={() => onCreateNew(quickDomain.trim() || undefined)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={15} /> Create New Analysis
          </button>
          <button type="button" className="btn btn-secondary" onClick={onViewAnalyses}>
            View All Analyses
          </button>
          <button type="button" className="btn btn-secondary" onClick={onViewReports}>
            Open Reports
          </button>
          {onViewSettings && (
            <button type="button" className="btn btn-secondary" onClick={onViewSettings}>
              View Agent Health
            </button>
          )}
        </div>
      </div>

      {/* Middle Row: Recent Competitor Analyses + Performance & Agent Health */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: '#0f172a' }}>Recent Competitor Analyses</span>
            <button type="button" onClick={onViewAnalyses} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
              View all →
            </button>
          </div>

          {latestCompleted && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: '8px 12px', background: '#f8fafc', borderRadius: 8, marginBottom: 12, fontSize: 12, color: '#475569' }}>
              <span><strong style={{ color: '#0f172a' }}>Latest Target:</strong> {latestCompleted.companyName || latestCompleted.targetDomain || latestCompleted.domain || '—'}</span>
              <span><strong style={{ color: '#0f172a' }}>Language:</strong> {latestCompleted.languageCode || 'en'}</span>
              <span><strong style={{ color: '#0f172a' }}>Last Run:</strong> {latestCompleted.createdAt ? new Date(latestCompleted.createdAt).toLocaleString() : '—'}</span>
            </div>
          )}

          {analyses.length === 0 ? (
            <div style={{ fontSize: 13, color: '#64748b', padding: '16px 0' }}>No completed analyses found yet.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                    <th style={{ padding: '8px 6px', fontWeight: 500 }}>Company / Domain</th>
                    <th style={{ padding: '8px 6px', fontWeight: 500 }}>Competitors</th>
                    <th style={{ padding: '8px 6px', fontWeight: 500 }}>Created</th>
                    <th style={{ padding: '8px 6px', fontWeight: 500 }}>Status</th>
                    <th style={{ padding: '8px 6px', fontWeight: 500, textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {analyses.slice(0, 5).map((a) => {
                    const compCount = typeof a.selectedCompetitorsCount === 'number'
                      ? a.selectedCompetitorsCount
                      : typeof a.competitorsCount === 'number'
                        ? a.competitorsCount
                        : (Array.isArray(a.competitors) ? a.competitors.length : 0);
                    const created = a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '—';
                    return (
                      <tr key={a.id || a.analysisId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '10px 6px' }}>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{a.companyName || a.targetDomain}</div>
                          <div style={{ fontSize: 12, color: '#64748b' }}>{a.targetDomain}</div>
                        </td>
                        <td style={{ padding: '10px 6px', color: '#334155' }}>{compCount}</td>
                        <td style={{ padding: '10px 6px', color: '#334155' }}>{created}</td>
                        <td style={{ padding: '10px 6px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 12,
                              fontWeight: 500,
                              background: a.status === 'completed' ? '#dcfce7' : '#f1f5f9',
                              color: a.status === 'completed' ? '#166534' : '#475569',
                            }}
                          >
                            {a.status === 'completed' ? 'Completed' : a.status || 'Pending'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 6px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {a.status === 'completed' && (
                            <button
                              type="button"
                              onClick={onViewReports}
                              style={{ background: 'none', border: 'none', color: '#475569', fontWeight: 500, cursor: 'pointer', marginRight: 10 }}
                            >
                              Reports
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewAnalysis(a.id || a.analysisId)}
                            style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 500, cursor: 'pointer' }}
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel" style={{ padding: 18 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>Analysis Performance</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8, color: '#475569' }}>
              <span>Completed: <strong style={{ color: '#16a34a' }}>{completedCount}</strong></span>
              <span>Running: <strong style={{ color: '#2563eb' }}>{runningCount}</strong></span>
              <span>Failed: <strong style={{ color: '#dc2626' }}>{failedCount}</strong></span>
            </div>
            <div style={{ height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden', display: 'flex' }}>
              <div style={{ width: `${(completedCount / totalCount) * 100}%`, height: '100%', background: '#10b981' }} />
              <div style={{ width: `${(runningCount / totalCount) * 100}%`, height: '100%', background: '#3b82f6' }} />
              <div style={{ width: `${(failedCount / totalCount) * 100}%`, height: '100%', background: '#ef4444' }} />
            </div>
          </div>

          <div className="panel" style={{ padding: 18 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>Agent Health</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#334155' }}>
                <Sparkles size={14} color="#2563eb" /> SCI Analysis Backend
              </span>
              <span style={{ color: isBackendOnline ? '#16a34a' : '#dc2626', fontWeight: 600 }}>
                {isBackendOnline ? 'online' : 'unavailable'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 10 }}>
              <span style={{ color: '#334155' }}>MongoDB</span>
              <span style={{ color: isMongoConnected ? '#16a34a' : '#64748b', fontWeight: 600 }}>
                {isMongoConnected ? 'connected' : 'unknown'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>
              Research, AI analysis, scoring, PDF and Excel generation run through this backend. Provider credentials are not tested by this status check.
            </div>
          </div>
        </div>
      </div>

      {/* Intelligence Modules */}
      <div>
        <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>Intelligence Modules</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>Website Intelligence</span>
                <span style={{ fontSize: 11, color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 999 }}>
                  {completedCount > 0 ? 'Website data found' : 'Awaiting analysis'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Open an analysis to review target and competitor website research.</div>
            </div>
            <button type="button" onClick={openLatestOrList} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 13, fontWeight: 500, textAlign: 'left', padding: 0, cursor: 'pointer' }}>
              Open website research →
            </button>
          </div>

          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>SEO Comparison</span>
                <span style={{ fontSize: 11, color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 999 }}>
                  {completedCount > 0 ? 'SEO research found' : 'No SEO data'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Open an analysis to review SEO metrics and keyword findings.</div>
            </div>
            <button type="button" onClick={openLatestOrList} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 13, fontWeight: 500, textAlign: 'left', padding: 0, cursor: 'pointer' }}>
              Open SEO research →
            </button>
          </div>

          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>LinkedIn Intelligence</span>
                <span style={{ fontSize: 11, color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 999 }}>
                  {completedCount > 0 ? 'Provider status saved' : 'Awaiting research'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Open an analysis to review LinkedIn findings and source status.</div>
            </div>
            <button type="button" onClick={openLatestOrList} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 13, fontWeight: 500, textAlign: 'left', padding: 0, cursor: 'pointer' }}>
              Open LinkedIn research →
            </button>
          </div>

          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>Competitor Insights</span>
                <span style={{ fontSize: 11, color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 999 }}>
                  {companiesCompared > 0 ? `${companiesCompared} competitors recorded` : 'No competitors recorded'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Open the latest analysis with submitted competitor profiles and results.</div>
            </div>
            <button type="button" onClick={openLatestOrList} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 13, fontWeight: 500, textAlign: 'left', padding: 0, cursor: 'pointer' }}>
              Open competitor analysis →
            </button>
          </div>

          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>Reports and Exports</span>
                <span style={{ fontSize: 11, color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 999 }}>
                  {reportsGenerated > 0 ? `${reportsGenerated} analyses with files` : 'No files yet'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>View completed PDF and Excel reports and download available files.</div>
            </div>
            <button type="button" onClick={onViewReports} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 13, fontWeight: 500, textAlign: 'left', padding: 0, cursor: 'pointer' }}>
              Open reports →
            </button>
          </div>
        </div>
      </div>

      {/* Charts Row (Real Data from Analyses) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginBottom: 4 }}>Competitors Compared per Run</div>
          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 14 }}>Real competitor counts across recent analyses</div>
          {analyses.length === 0 ? (
            <div style={{ fontSize: 13, color: '#64748b', padding: '16px 0' }}>No analysis runs yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {analyses.slice(0, 5).map((a) => {
                const count = typeof a.competitorsCount === 'number' ? a.competitorsCount : (Array.isArray(a.competitors) ? a.competitors.length : 1);
                const maxComp = Math.max(
                  ...analyses.slice(0, 5).map((x) => (typeof x.competitorsCount === 'number' ? x.competitorsCount : (Array.isArray(x.competitors) ? x.competitors.length : 1))),
                  1
                );
                const pct = Math.round((count / maxComp) * 100);
                return (
                  <div key={a.id || a.analysisId}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                      <span style={{ fontWeight: 500, color: '#334155' }}>{a.companyName || a.targetDomain || 'Analysis'}</span>
                      <span style={{ fontWeight: 600, color: '#0f172a' }}>{count} competitor{count === 1 ? '' : 's'}</span>
                    </div>
                    <div style={{ height: 10, background: '#f1f5f9', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: '#2563eb', borderRadius: 999 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel" style={{ padding: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginBottom: 4 }}>Completion Rate</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 14 }}>Across {analyses.length} total run{analyses.length === 1 ? '' : 's'}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#475569' }}>
              <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#10b981', marginRight: 6 }} />Completed: <strong style={{ color: '#0f172a' }}>{completedCount}</strong></span>
              <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#3b82f6', marginRight: 6 }} />Running: <strong style={{ color: '#0f172a' }}>{runningCount}</strong></span>
              <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#ef4444', marginRight: 6 }} />Failed: <strong style={{ color: '#0f172a' }}>{failedCount}</strong></span>
            </div>
          </div>
          {(() => {
            const pct = analyses.length > 0 ? Math.round((completedCount / analyses.length) * 100) : 0;
            const r = 38;
            const c = 2 * Math.PI * r;
            const offset = c - (pct / 100) * c;
            return (
              <svg width="96" height="96" viewBox="0 0 96 96" style={{ flexShrink: 0 }}>
                <circle cx="48" cy="48" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
                <circle
                  cx="48"
                  cy="48"
                  r={r}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="10"
                  strokeDasharray={c}
                  strokeDashoffset={offset}
                  strokeLinecap="round"
                  transform="rotate(-90 48 48)"
                />
                <text x="48" y="52" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">
                  {pct}%
                </text>
              </svg>
            );
          })()}
        </div>
      </div>

      {/* Analysis Pipeline Overview */}
      <div className="panel" style={{ padding: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>Analysis Pipeline</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <div style={{ padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#2563eb', marginBottom: 4 }}>1. Target &amp; Competitors</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Submit your domain and 1–30 competitors (or auto-discover via SEO).</div>
          </div>
          <div style={{ padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#10b981', marginBottom: 4 }}>2. Multi-Source Crawl</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Collects website structure, SEO keyword rankings, and LinkedIn company data.</div>
          </div>
          <div style={{ padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#8b5cf6', marginBottom: 4 }}>3. AI Gap Analysis</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Scores strengths, weaknesses, and keyword opportunities against competitors.</div>
          </div>
          <div style={{ padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#f59e0b', marginBottom: 4 }}>4. PDF &amp; Excel Reports</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Generates executive PDF briefs and detailed Excel workbooks for download.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
