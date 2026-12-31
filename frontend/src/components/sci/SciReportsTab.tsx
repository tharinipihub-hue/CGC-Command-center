'use client';

import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { sciApi, SciAnalysis } from '../../lib/sciApi';
import { isWithinDatePreset, Pagination, type DatePreset } from '../uiStates';

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
}

interface SciReportsTabProps {
  analyses: SciAnalysis[];
  onViewAnalyses?: () => void;
  onViewAnalysis?: (id: string) => void;
}

export default function SciReportsTab({ analyses, onViewAnalyses, onViewAnalysis }: SciReportsTabProps) {
  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);
  const [loadingExcelId, setLoadingExcelId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [page, setPage] = useState(1);
  const [downloadAllBusy, setDownloadAllBusy] = useState(false);
  const completedAnalyses = analyses.filter((a) => (a.status || '').toLowerCase() === 'completed');
  const allDownloadable = completedAnalyses.filter(
    (a) => Boolean(a.hasPdfReport || a.hasExcelReport)
  );
  const downloadable = allDownloadable.filter((a) => {
    const q = search.trim().toLowerCase();
    return (!q || [a.companyName, a.domain, a.targetDomain].some((value) => (value || '').toLowerCase().includes(q))) && isWithinDatePreset(a.completedAt || a.createdAt, datePreset);
  });
  const safePage = Math.min(page, Math.max(1, Math.ceil(downloadable.length / 25)));
  const visibleReports = downloadable.slice((safePage - 1) * 25, safePage * 25);
  const pdfCount = completedAnalyses.filter((a) => Boolean(a.hasPdfReport)).length;
  const excelCount = completedAnalyses.filter((a) => Boolean(a.hasExcelReport)).length;
  const withoutReportsCount = completedAnalyses.length - downloadable.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Reports &amp; Downloads</h3>
        <p style={{ margin: '4px 0 0 0', fontSize: 13, color: '#64748b' }}>
          Access, review and download reports generated from competitor intelligence analyses.
        </p>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        {[
          { label: 'Total Generated Reports', value: downloadable.length },
          { label: 'Available PDF Reports', value: pdfCount },
          { label: 'Available Excel Reports', value: excelCount },
          { label: 'Analyses Without Reports', value: withoutReportsCount },
        ].map((c) => (
          <div key={c.label} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>{c.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* Downloadable Reports */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        <h4 style={{ margin: '0 0 12px 0', fontSize: 14, fontWeight: 700, color: '#0f172a' }}>Available Reports</h4>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <input aria-label="Search reports by company or domain" placeholder="Search company or domain" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 7, fontSize: 12 }} />
          <select aria-label="Filter reports by date" value={datePreset} onChange={(event) => { setDatePreset(event.target.value as DatePreset); setPage(1); }} style={{ padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 7, fontSize: 12 }}><option value="all">All dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
          <button type="button" disabled={downloadAllBusy || !downloadable.length} className="btn btn-secondary" onClick={async () => { setDownloadError('The browser may ask permission for multiple downloads.'); setDownloadAllBusy(true); try { for (const analysis of downloadable) { const id = analysis.analysisId || analysis._id || analysis.id; if (!id) continue; if (analysis.hasPdfReport) { const blob = await sciApi.getPdfBlob(id); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${analysis.domain || analysis.targetDomain || id}-report.pdf`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); } if (analysis.hasExcelReport) { const blob = await sciApi.getExcelBlob(id); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${analysis.domain || analysis.targetDomain || id}-report.xlsx`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); } } } catch (error) { setDownloadError(error instanceof Error ? error.message : 'One or more report downloads failed.'); } finally { setDownloadAllBusy(false); } }}>{downloadAllBusy ? 'Downloading…' : 'Download all visible'}</button>
        </div>
        {downloadError && <div role="alert" style={{ marginBottom: 10, padding: 10, borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: 12 }}>{downloadError}</div>}
        {downloadable.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', background: '#f8fafc', borderRadius: 8, border: '1px dashed #cbd5e1' }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a', marginBottom: 4 }}>No reports available yet</div>
            <p style={{ margin: '0 0 12px 0', fontSize: 12.5, color: '#64748b' }}>
              Report files will appear after a workflow successfully returns report assets.
            </p>
            {onViewAnalyses && (
              <button type="button" className="btn btn-primary" style={{ fontSize: 12 }} onClick={onViewAnalyses}>
                View Analyses
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibleReports.map((a) => {
              const id = a.analysisId || a._id || a.id || '';
              const domain = a.domain || a.targetDomain || '—';
              const company = a.companyName || domain;
              const title = `${company} – Competitor Intelligence Report`;
              const compCount = a.selectedCompetitorsCount ?? a.competitorsCount ?? (Array.isArray(a.competitors) ? a.competitors.length : null);
              const dateStr = formatDate(a.completedAt || a.createdAt);

              return (
                <div key={id || domain} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, border: '1px solid #a7f3d0', background: '#f0fdf4', borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>{title}</div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      {company} ({domain}) · {compCount ?? '—'} competitors · {dateStr} ·{' '}
                      <span style={{ fontWeight: 600, color: '#047857', textTransform: 'capitalize' }}>{a.status}</span>
                    </div>
                  </div>
                  {id && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {a.hasPdfReport && (
                        <button
                          type="button"
                          disabled={loadingPdfId === id}
                          className="btn btn-secondary"
                          style={{ fontSize: 12, padding: '5px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          onClick={async () => {
                            setDownloadError('');
                            setLoadingPdfId(id);
                            try {
                              const blob = await sciApi.getPdfBlob(id);
                              const url = URL.createObjectURL(blob);
                              const link = document.createElement('a');
                              link.href = url;
                              link.download = `${domain}-competitor-report.pdf`;
                              link.click();
                              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                            } catch (err: any) {
                              setDownloadError(err?.message || 'Could not download the PDF report.');
                            } finally {
                              setLoadingPdfId(null);
                            }
                          }}
                        >
                          <FileText size={13} /> {loadingPdfId === id ? 'Loading PDF…' : 'Download PDF'}
                        </button>
                      )}
                      {a.hasExcelReport && (
                        <button
                          type="button"
                          disabled={loadingExcelId === id}
                          className="btn btn-secondary"
                          style={{ fontSize: 12, padding: '5px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          onClick={async () => {
                            setDownloadError('');
                            setLoadingExcelId(id);
                            try {
                              const blob = await sciApi.getExcelBlob(id);
                              const url = URL.createObjectURL(blob);
                              const link = document.createElement('a');
                              link.href = url;
                              link.download = `${domain}-competitor-report.xlsx`;
                              link.click();
                              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                            } catch (err: any) {
                              setDownloadError(err?.message || 'Could not download the Excel report.');
                            } finally {
                              setLoadingExcelId(null);
                            }
                          }}
                        >
                          <FileSpreadsheet size={13} /> {loadingExcelId === id ? 'Loading Excel…' : 'Download Excel'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        onClick={async () => {
                          const rep = await sciApi.getReports(id);
                          if (!rep || !Object.keys(rep).length) { setDownloadError('The API returned no JSON report data for this analysis.'); return; }
                          const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const link = document.createElement('a');
                          link.href = url;
                          link.download = `${domain}-report.json`;
                          link.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        <FileSpreadsheet size={13} /> Download JSON
                      </button>
                      {onViewAnalysis && (
                        <button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => onViewAnalysis(id)}>
                          View Details
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <Pagination page={safePage} total={downloadable.length} onPageChange={setPage} />
      </div>

    </div>
  );
}
