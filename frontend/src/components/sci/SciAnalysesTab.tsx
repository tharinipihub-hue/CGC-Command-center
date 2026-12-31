'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Eye, FileSpreadsheet, FileText, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { sciApi, SciAnalysis, SciUser } from '../../lib/sciApi';
import SciNewAnalysisForm from './SciNewAnalysisForm';
import SciReportNarrative from './SciReportNarrative';

type ChartItem = { domain?: string; companyName?: string | null; value?: number | null };
type ChartSeries = { key: string; title: string; explanation: string; unit: string; items: ChartItem[] };

function AnalysisComparisonChart({ series }: { series: ChartSeries }) {
  const values = series.items.filter((item) => typeof item.value === 'number' && Number.isFinite(item.value));
  if (!values.length) return <div style={{ padding: 14, color: '#64748b', fontSize: 12 }}>No measured values were returned for this chart.</div>;
  const max = Math.max(1, ...values.map((item) => item.value as number));
  const width = 640;
  const plotTop = 18;
  const plotBottom = 146;
  const barWidth = Math.min(62, Math.max(30, 360 / values.length));
  const gap = (width - values.length * barWidth) / (values.length + 1);
  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, background: '#fff' }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{series.title}</div>
      <p style={{ margin: '4px 0 8px', fontSize: 11.5, lineHeight: 1.4, color: '#64748b' }}>{series.explanation}</p>
      <div style={{ overflowX: 'auto' }}>
        <svg role="img" aria-label={`${series.title} by company`} viewBox={`0 0 ${width} 190`} style={{ display: 'block', width: '100%', minWidth: Math.max(360, values.length * 95), height: 'auto' }}>
          {[0, 0.5, 1].map((fraction) => {
            const y = plotBottom - fraction * (plotBottom - plotTop);
            return <g key={fraction}><line x1="24" x2={width - 16} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 5" /><text x="3" y={y + 4} fontSize="10" fill="#64748b">{Math.round(max * fraction)}</text></g>;
          })}
          {values.map((item, index) => {
            const value = item.value as number;
            const x = gap + index * (barWidth + gap);
            const height = Math.max(2, (value / max) * (plotBottom - plotTop));
            const name = item.companyName || item.domain || `Company ${index + 1}`;
            return <g key={`${item.domain}-${index}`}><title>{`${name}: ${value} ${series.unit}`}</title><rect x={x} y={plotBottom - height} width={barWidth} height={height} rx="5" fill="#0176d3" /><text x={x + barWidth / 2} y={plotBottom - height - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill="#0f172a">{value}</text><text x={x + barWidth / 2} y="165" textAnchor="middle" fontSize="10" fill="#475569">{name.length > 13 ? `${name.slice(0, 12)}…` : name}</text></g>;
          })}
        </svg>
      </div>
      <div style={{ fontSize: 10.5, color: '#64748b' }}>Unit: {series.unit}</div>
    </div>
  );
}
import { Pagination } from '../uiStates';

interface WorkbookSheetPreview {
  name: string;
  headers: string[];
  rows: string[][];
}

function SciPdfPreview({ url }: { url: string }) {
  const pagesRef = useRef<HTMLDivElement | null>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(80);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    setDocument(null);
    setPageCount(0);
    setZoom(80);
    setLoading(true);
    setError('');

    import('pdfjs-dist').then(async (pdfjs) => {
      if (cancelled) return;
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      loadingTask = pdfjs.getDocument(url);
      const loadedDocument = await loadingTask.promise;
      if (cancelled) {
        await loadedDocument.destroy();
        return;
      }
      setDocument(loadedDocument);
      setPageCount(loadedDocument.numPages);
      setLoading(false);
    }).catch((reason: unknown) => {
      if (!cancelled) {
        setError(reason instanceof Error ? reason.message : 'The PDF preview could not be rendered.');
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    const pagesContainer = pagesRef.current;
    if (!document || !pagesContainer) return;
    let cancelled = false;
    const renderTasks: Array<{ cancel: () => void }> = [];
    setRendering(true);

    const renderPages = async () => {
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        if (cancelled) return;
        const canvas = pagesContainer.querySelector<HTMLCanvasElement>(`canvas[data-page-number="${pageNumber}"]`);
        if (!canvas) continue;
        const page = await document.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: zoom / 100 });
        const outputScale = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const context = canvas.getContext('2d');
        if (!context) throw new Error(`Could not create the preview canvas for page ${pageNumber}.`);
        const renderTask = page.render({
          canvasContext: context,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        });
        renderTasks.push(renderTask);
        await renderTask.promise;
      }
    };

    renderPages().catch((reason: unknown) => {
      if (!cancelled && !(reason instanceof Error && reason.name === 'RenderingCancelledException')) {
        setError(reason instanceof Error ? reason.message : 'A PDF page could not be rendered.');
      }
    }).finally(() => {
      if (!cancelled) setRendering(false);
    });

    return () => {
      cancelled = true;
      renderTasks.forEach((task) => task.cancel());
    };
  }, [document, pageCount, zoom]);

  return (
    <div style={{ marginTop: 10, border: '1px solid #cbd5e1', borderRadius: 8, background: '#e2e8f0' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '9px 12px', borderBottom: '1px solid #cbd5e1', borderRadius: '8px 8px 0 0', background: '#fff', color: '#334155', fontSize: 12 }}>
        <button type="button" className="btn btn-secondary" aria-label="Zoom out" disabled={loading || zoom <= 50} onClick={() => setZoom((value) => Math.max(50, value - 10))}>−</button>
        <input aria-label="PDF preview zoom" type="range" min="50" max="150" step="10" value={zoom} disabled={loading} onChange={(event) => setZoom(Number(event.target.value))} style={{ width: 160, accentColor: '#0176d3' }} />
        <span aria-live="polite" style={{ minWidth: 42, textAlign: 'center', fontWeight: 700 }}>{zoom}%</span>
        <button type="button" className="btn btn-secondary" aria-label="Zoom in" disabled={loading || zoom >= 150} onClick={() => setZoom((value) => Math.min(150, value + 10))}>+</button>
        <span style={{ color: '#64748b' }}>{loading ? 'Loading PDF…' : error ? 'Preview unavailable' : `${pageCount} pages${rendering ? ' · Rendering…' : ''}`}</span>
      </div>
      {error ? (
        <div role="alert" style={{ padding: 16, color: '#991b1b', background: '#fef2f2', fontSize: 12.5 }}>{error}</div>
      ) : (
        <div style={{ height: 'min(75vh, 900px)', minHeight: 380, overflow: 'auto', padding: 18, overscrollBehavior: 'contain' }}>
          <div ref={pagesRef} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, minWidth: 'max-content', margin: '0 auto' }}>
            {Array.from({ length: pageCount }, (_, index) => (
              <canvas key={`${url}-${index + 1}`} data-page-number={index + 1} aria-label={`PDF page ${index + 1} at ${zoom} percent zoom`} style={{ maxWidth: '100%', height: 'auto', background: '#fff', boxShadow: '0 2px 8px rgba(15, 23, 42, .18)' }} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

async function readWorkbookPreview(blob: Blob): Promise<WorkbookSheetPreview[]> {
  const XLSX = await import('@e965/xlsx');
  const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array' });

  return workbook.SheetNames.map((name) => {
    const worksheet = workbook.Sheets[name];
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: false,
      defval: '',
    });
    const columnCount = rawRows.reduce((count, row) => Math.max(count, row.length), 0);
    const rows = rawRows.map((row) =>
      Array.from({ length: columnCount }, (_, index) => String(row[index] ?? ''))
    );
    const firstRow = rows[0] || [];
    const hasHeader = rows.length > 1 && firstRow.filter((value) => value.trim()).length > 1;

    return {
      name,
      headers: hasHeader
        ? firstRow.map((value, index) => value.trim() || `Column ${index + 1}`)
        : Array.from({ length: columnCount }, (_, index) => `Column ${index + 1}`),
      rows: hasHeader ? rows.slice(1) : rows,
    };
  });
}

interface SciAnalysesTabProps {
  analyses: SciAnalysis[];
  sciUser: SciUser | null;
  initialShowNew?: boolean;
  initialNewDomain?: string;
  initialAnalysisId?: string | null;
  onRefreshData: () => Promise<void>;
  onUnauthorized: () => void;
}

function expandJsonSheet(sheet: WorkbookSheetPreview | undefined): WorkbookSheetPreview | undefined {
  if (!sheet || sheet.rows.length === 0) return sheet;
  for (const row of sheet.rows) {
    for (const cell of row) {
      const trimmed = typeof cell === 'string' ? cell.trim() : '';
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
            const headers = Array.from(new Set(parsed.flatMap((item: Record<string, unknown>) => Object.keys(item))));
            const rows = parsed.map((item: Record<string, unknown>) =>
              headers.map((h) => {
                const v = item[h];
                return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
              })
            );
            return { ...sheet, headers, rows };
          }
        } catch {
          // Not valid JSON; fall through to raw sheet
        }
      }
    }
  }
  return sheet;
}

export default function SciAnalysesTab({
  analyses,
  sciUser,
  initialShowNew = false,
  initialNewDomain = '',
  initialAnalysisId = null,
  onRefreshData,
  onUnauthorized,
}: SciAnalysesTabProps) {
  const [showNewForm, setShowNewForm] = useState(initialShowNew);
  const [selectedAnalysis, setSelectedAnalysis] = useState<SciAnalysis | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'created' | 'company' | 'competitors'>('created');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [error, setError] = useState('');
  const [bulkDeleteMessage, setBulkDeleteMessage] = useState('');
  const [runningAgainId, setRunningAgainId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfPreviewAttempt, setPdfPreviewAttempt] = useState(0);
  const [excelError, setExcelError] = useState('');
  const [excelPreviewError, setExcelPreviewError] = useState('');
  const [excelPreviewLoading, setExcelPreviewLoading] = useState(false);
  const [excelSheets, setExcelSheets] = useState<WorkbookSheetPreview[]>([]);
  const [excelFile, setExcelFile] = useState<Blob | null>(null);
  const [activeReportTab, setActiveReportTab] = useState<'excel' | 'pdf'>('excel');
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [analysisPage, setAnalysisPage] = useState(1);
  const [selectedDeleteIds, setSelectedDeleteIds] = useState<string[]>([]);
  const [excelPreviewAttempt, setExcelPreviewAttempt] = useState(0);
  const [loadingExcelId, setLoadingExcelId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);
  const selectPageCheckboxRef = useRef<HTMLInputElement | null>(null);

  const selectedId = selectedAnalysis?.analysisId || selectedAnalysis?._id || selectedAnalysis?.id;
  const canDeleteAnalyses = ['super_admin', 'admin', 'user'].includes((sciUser?.role || '').toLowerCase());
  const hasPdf = Boolean(selectedAnalysis?.hasPdfReport);
  const hasExcelFile = Boolean(selectedAnalysis?.hasExcelReport);
  const reportResults = selectedAnalysis?.results && typeof selectedAnalysis.results === 'object' ? selectedAnalysis.results as Record<string, unknown> : {};
  const competitiveScores = reportResults.competitiveScores && typeof reportResults.competitiveScores === 'object'
    ? reportResults.competitiveScores as { formula?: string; companies?: Array<{ domain: string; companyName?: string | null; overallScore: number | null; confidence: string; dimensions: Array<{ key: string; label: string; score: number | null; evidence: string }> }> }
    : null;
  const chartData = Array.isArray(reportResults.chartData) ? reportResults.chartData as ChartSeries[] : [];

  useEffect(() => {
    if (!selectedId || !hasPdf) {
      setPdfUrl(null);
      setPdfError('');
      setPdfLoading(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setPdfUrl(null);
    setPdfError('');
    setPdfLoading(true);
    sciApi.getPdfBlob(selectedId)
      .then((blob) => {
        if (cancelled) return;
        if (!blob.size) throw new Error('The PDF response was empty.');
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl(objectUrl);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPdfError(err instanceof Error ? err.message : 'Could not load the PDF response.');
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedId, hasPdf, pdfPreviewAttempt]);

  useEffect(() => {
    let cancelled = false;
    setExcelSheets([]);
    setExcelFile(null);
    setExcelPreviewError('');
    setActiveSheetIndex(0);

    if (!selectedId || !hasExcelFile) {
      setExcelPreviewLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setExcelPreviewLoading(true);
    sciApi.getExcelBlob(selectedId)
      .then(async (blob) => {
        const sheets = await readWorkbookPreview(blob);
        if (cancelled) return;
        setExcelFile(blob);
        setExcelSheets(sheets);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setExcelPreviewError(err instanceof Error ? err.message : 'Could not load the Excel workbook.');
        }
      })
      .finally(() => {
        if (!cancelled) setExcelPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, hasExcelFile, excelPreviewAttempt]);

  useEffect(() => {
    setActiveReportTab('excel');
  }, [selectedId]);

  useEffect(() => {
    setShowNewForm(initialShowNew);
  }, [initialShowNew]);

  useEffect(() => {
    if (!initialAnalysisId) return;
    let cancelled = false;
    sciApi.getAnalysis(initialAnalysisId).then((analysis) => {
      if (!cancelled) setSelectedAnalysis(analysis);
    }).catch((err: any) => {
      if (!cancelled) setError(err?.message || 'Could not load analysis details.');
    });
    return () => { cancelled = true; };
  }, [initialAnalysisId]);

  useEffect(() => {
    if (selectedAnalysis) detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selectedAnalysis]);

  // Refresh the selected detail even when the table row was loaded before another session requeued it.
  useEffect(() => {
    const id = selectedId;
    const st = (selectedAnalysis?.status || '').toLowerCase();
    const recoverableSavedFailure = st === 'failed' && selectedAnalysis?.hasSavedResearch === true;
    if (!id || (!['pending', 'running'].includes(st) && !recoverableSavedFailure)) return;
    let cancelled = false;
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await sciApi.getAnalysisStatus(id);
        const statusChanged = Boolean(res?.status && res.status.toLowerCase() !== st);
        const detailChanged = statusChanged || res?.processingMessage !== selectedAnalysis?.processingMessage || res?.errorMessage !== selectedAnalysis?.errorMessage;
        if (detailChanged) {
          const analysis = await sciApi.getAnalysis(id);
          if (!cancelled) {
            setSelectedAnalysis(analysis);
            if (statusChanged) await onRefreshData();
          }
        }
      } catch {
        // keep last known status
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [selectedId, selectedAnalysis?.status, selectedAnalysis?.hasSavedResearch, selectedAnalysis?.processingMessage, selectedAnalysis?.errorMessage, onRefreshData]);

  const normalizedDomains = useMemo(() => {
    const set = new Set<string>();
    analyses.forEach((a) => {
      const raw = (a.targetDomain || a.domain || a.companyName || '').toLowerCase().trim();
      const norm = raw.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
      if (norm) set.add(norm);
    });
    return Array.from(set).sort();
  }, [analyses]);

  const filteredAnalyses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = analyses.filter((a) => {
      const st = (a.status || '').toLowerCase();
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (companyFilter !== 'ALL') {
        const raw = (a.targetDomain || a.domain || a.companyName || '').toLowerCase().trim();
        const norm = raw.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
        if (norm !== companyFilter) return false;
      }
      if (!q) return true;
      const domain = (a.domain || a.targetDomain || '').toLowerCase();
      const company = (a.companyName || '').toLowerCase();
      return domain.includes(q) || company.includes(q);
    });
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'company') {
        cmp = (a.companyName || a.targetDomain || '').localeCompare(b.companyName || b.targetDomain || '');
      } else if (sortBy === 'competitors') {
        const ca = a.selectedCompetitorsCount ?? a.competitorsCount ?? (Array.isArray(a.competitors) ? a.competitors.length : 0);
        const cb = b.selectedCompetitorsCount ?? b.competitorsCount ?? (Array.isArray(b.competitors) ? b.competitors.length : 0);
        cmp = ca - cb;
      } else {
        cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [analyses, searchQuery, statusFilter, companyFilter, sortBy, sortDir]);
  const safeAnalysisPage = Math.min(analysisPage, Math.max(1, Math.ceil(filteredAnalyses.length / 25)));
  const visibleAnalyses = filteredAnalyses.slice((safeAnalysisPage - 1) * 25, safeAnalysisPage * 25);
  const deletableVisibleIds = visibleAnalyses
    .filter((analysis) => !['pending', 'running'].includes((analysis.status || '').toLowerCase()))
    .map((analysis) => analysis.analysisId || analysis._id || analysis.id || '')
    .filter(Boolean);
  const allVisibleSelected = deletableVisibleIds.length > 0 && deletableVisibleIds.every((id) => selectedDeleteIds.includes(id));
  const someVisibleSelected = deletableVisibleIds.some((id) => selectedDeleteIds.includes(id));
  useEffect(() => setAnalysisPage(1), [searchQuery, statusFilter]);
  useEffect(() => {
    if (selectPageCheckboxRef.current) {
      selectPageCheckboxRef.current.indeterminate = someVisibleSelected && !allVisibleSelected;
    }
  }, [someVisibleSelected, allVisibleSelected]);

  useEffect(() => {
    const running = analyses.filter((a) => ['pending', 'running'].includes((a.status || '').toLowerCase()));
    if (!running.length) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      let changed = false;
      for (const item of running) {
        const id = item.analysisId || item._id || item.id;
        if (!id) continue;
        try {
          const res = await sciApi.getAnalysisStatus(id);
          const statusChanged = Boolean(res?.status && res.status.toLowerCase() !== (item.status || '').toLowerCase());
          const selectedId = selectedAnalysis?.analysisId || selectedAnalysis?._id || selectedAnalysis?.id;
          const selectedNeedsDetails = selectedId === id && (statusChanged || res?.processingMessage !== selectedAnalysis?.processingMessage || res?.errorMessage !== selectedAnalysis?.errorMessage);
          if (statusChanged || selectedNeedsDetails) {
            changed = true;
            if (selectedNeedsDetails) {
              const detail = await sciApi.getAnalysis(id);
              if (!cancelled) setSelectedAnalysis(detail);
            }
          }
        } catch { /* keep last known status; next poll retries */ }
      }
      if (changed && !cancelled) await onRefreshData().catch(() => {});
    }, 10000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [analyses, onRefreshData, selectedAnalysis]);
  const activeWorkbookSheet = useMemo(() => expandJsonSheet(excelSheets[activeSheetIndex]), [excelSheets, activeSheetIndex]);
  const reportDate = selectedAnalysis?.completedAt || selectedAnalysis?.createdAt;
  const formattedReportDate =
    reportDate && !Number.isNaN(new Date(reportDate).getTime())
      ? new Date(reportDate).toLocaleString()
      : null;
  const competitorSummary = selectedAnalysis
    ? [
        selectedAnalysis.selectedCompetitorsCount != null
          ? `${selectedAnalysis.selectedCompetitorsCount} selected`
          : null,
        selectedAnalysis.competitorsCount != null
          ? `${selectedAnalysis.competitorsCount} returned`
          : null,
      ].filter(Boolean).join(' · ')
    : '';

  const handleRefreshStatus = async (id: string) => {
    setError('');
    try {
      const analysis = await sciApi.getAnalysis(id);
      if (analysis) setSelectedAnalysis(analysis);
      else setError('The analysis details response was empty.');
    } catch (err: any) {
      if (err?.status === 401) onUnauthorized();
      setError(err?.message || 'Failed to refresh status.');
    }
  };

  const handleRunAgain = async (analysis: SciAnalysis, id: string) => {
    setError('');
    setRunningAgainId(id);
    try {
      const detail: any = await sciApi.getAnalysis(id);
      const src = detail?.analysis || detail || analysis;
      const rawComps = src.selectedCompetitors || src.competitors || src.inputPayload?.competitors || analysis.competitors || [];
      const comps = rawComps.map((c: any) => ({
        company_name: c.company_name || c.name || c.companyName || '',
        domain: c.domain || c.website || c.websiteUrl || '',
        linkedin_company_url: c.linkedin_company_url || c.linkedinCompanyUrl || c.linkedinUrl || undefined,
        industry: c.industry || undefined,
        company_description: c.company_description || c.description || undefined,
      }));
      const created = await sciApi.createAnalysis({
        domain: src.targetDomain || src.domain || src.targetCompany?.domain || '',
        company_name: src.companyName || src.company_name || src.targetCompany?.name || '',
        linkedin_company_url: src.targetCompany?.linkedinUrl || src.linkedin_company_url || undefined,
        industry: src.targetCompany?.industry || src.industry || undefined,
        competitors: comps,
        language_code: src.languageCode || 'en',
        keyword_limit: src.keywordLimit || 50,
        competitor_limit: comps.length,
      });
      const newId = created?.analysisId || created?.id || created?.analysis?.analysisId || created?.analysis?._id;
      await onRefreshData();
      if (newId) {
        const newDetail: any = await sciApi.getAnalysis(newId);
        const newAnalysis = newDetail?.analysis || newDetail;
        if (newAnalysis) setSelectedAnalysis(newAnalysis);
      }
    } catch (err: any) {
      if (err?.status === 401) onUnauthorized();
      setError(err?.message || 'Failed to run the analysis again.');
    } finally {
      setRunningAgainId(null);
    }
  };

  const handleRecoverSavedResearch = async (id: string) => {
    setError('');
    setRunningAgainId(id);
    try {
      await sciApi.recoverSavedResearch(id);
      await onRefreshData();
      const detail = await sciApi.getAnalysis(id);
      setSelectedAnalysis(detail);
    } catch (err: any) {
      if (err?.status === 401) onUnauthorized();
      setError(err?.message || 'Could not queue local analysis from saved research.');
    } finally {
      setRunningAgainId(null);
    }
  };

  const handleDeleteAnalysis = async (analysis: SciAnalysis, id: string) => {
    const label = analysis.companyName || analysis.domain || analysis.targetDomain || id;
    if (!window.confirm(`Delete the analysis for ${label}? Its saved research, report, and downloads will be permanently removed.`)) return;
    setDeletingId(id);
    setError('');
    try {
      await sciApi.deleteAnalysis(id);
      if (selectedAnalysis && (selectedAnalysis.analysisId || selectedAnalysis._id || selectedAnalysis.id) === id) {
        setSelectedAnalysis(null);
      }
      setSelectedDeleteIds((current) => current.filter((value) => value !== id));
      await onRefreshData();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this analysis.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteSelected = async () => {
    const ids = [...selectedDeleteIds];
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} selected analyses? Their saved research and reports will be permanently removed. Pending or running analyses will be skipped.`)) return;
    setDeletingId('bulk');
    setError('');
    setBulkDeleteMessage('');
    try {
      const outcome = await sciApi.deleteAnalyses(ids);
      const deleted = new Set(outcome.deletedIds);
      if (selectedAnalysis) {
        const openId = selectedAnalysis.analysisId || selectedAnalysis._id || selectedAnalysis.id;
        if (openId && deleted.has(openId)) setSelectedAnalysis(null);
      }
      setSelectedDeleteIds([]);
      await onRefreshData();
      const skipped = outcome.inProgressIds.length;
      setBulkDeleteMessage(`Deleted ${outcome.deletedIds.length} ${outcome.deletedIds.length === 1 ? 'analysis' : 'analyses'}${skipped ? `; skipped ${skipped} still running` : ''}.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete the selected analyses.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadExcel = async () => {
    if (!selectedId) return;
    setExcelError('');
    setLoadingExcelId(selectedId);
    try {
      const blob = excelFile || await sciApi.getExcelBlob(selectedId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `competitor-report-${selectedId}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setExcelError(err instanceof Error ? err.message : 'Could not download the Excel report.');
    } finally {
      setLoadingExcelId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>Competitor Analyses</h4>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64748b' }}>Run, track, and inspect SEO &amp; competitor intelligence reports.</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {canDeleteAnalyses && selectedDeleteIds.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5, color: '#b91c1c' }}
              disabled={deletingId === 'bulk'}
              onClick={() => void handleDeleteSelected()}
            >
              <Trash2 size={14} /> {deletingId === 'bulk' ? 'Deleting…' : `Delete selected (${selectedDeleteIds.length})`}
            </button>
          )}
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', pointerEvents: 'none' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company or domain..."
              style={{ padding: '6px 10px 6px 32px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, minWidth: 210 }}
            />
          </div>
          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            style={{ padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, background: '#fff' }}
          >
            <option value="ALL">All companies ({normalizedDomains.length})</option>
            {normalizedDomains.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, background: '#fff' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="running">Running</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
          <button
            type="button"
            className="btn btn-primary"
            style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => setShowNewForm(!showNewForm)}
          >
            <Plus size={14} /> {showNewForm ? 'Close Form' : 'New Analysis'}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: 10, borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: 12 }}>{error}</div>
      )}
      {bulkDeleteMessage && (
        <div role="status" style={{ padding: 10, borderRadius: 6, background: '#ecfdf5', color: '#047857', fontSize: 12 }}>{bulkDeleteMessage}</div>
      )}

      {showNewForm ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" onClick={() => setShowNewForm(false)} className="btn btn-secondary" style={{ fontSize: 12 }}>
              ← Back to Analyses
            </button>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>New Competitor Analysis</h4>
          </div>
          <div style={{ width: '100%', maxWidth: 800, margin: '0 auto', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
            <SciNewAnalysisForm
              onUnauthorized={onUnauthorized}
              initialDomain={initialNewDomain}
              onCancel={() => setShowNewForm(false)}
              onCreated={async (newId) => {
                setShowNewForm(false);
                await onRefreshData();
                if (newId) {
                  const analysis = await sciApi.getAnalysis(newId).catch(() => null);
                  if (analysis) setSelectedAnalysis(analysis);
                }
              }}
            />
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>Total Runs</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>{analyses.length}</div>
            </div>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>Completed</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#059669', marginTop: 2 }}>{analyses.filter((a) => (a.status || '').toLowerCase() === 'completed').length}</div>
            </div>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>With Reports</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#2563eb', marginTop: 2 }}>{analyses.filter((a) => a.hasPdfReport || a.hasExcelReport).length}</div>
            </div>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>Latest Run</div>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', marginTop: 5 }}>{analyses[0]?.createdAt ? new Date(analyses[0].createdAt).toLocaleDateString() : '—'}</div>
            </div>
          </div>
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        {filteredAnalyses.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
            No analyses match your current filter.
          </div>
        ) : (
          <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: 11.5, background: '#f8fafc' }}>
                  <th style={{ padding: '8px 6px' }}>Analysis</th>
                  {canDeleteAnalyses && <th style={{ padding: '8px 6px' }}><label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}><input ref={selectPageCheckboxRef} type="checkbox" aria-label="Select all deletable analyses on this page" title="Select all deletable analyses on this page" checked={allVisibleSelected} disabled={deletableVisibleIds.length === 0} onChange={(event) => setSelectedDeleteIds((current) => event.target.checked ? Array.from(new Set([...current, ...deletableVisibleIds])) : current.filter((id) => !deletableVisibleIds.includes(id)))} /> Select</label></th>}
                  <th
                    style={{ padding: '8px 6px', cursor: 'pointer', userSelect: 'none' }}
                    onClick={() => {
                      if (sortBy === 'company') setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      else { setSortBy('company'); setSortDir('asc'); }
                    }}
                  >
                    Target Company {sortBy === 'company' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th style={{ padding: '8px 6px' }}>Target Domain</th>
                  <th
                    style={{ padding: '8px 6px', cursor: 'pointer', userSelect: 'none' }}
                    onClick={() => {
                      if (sortBy === 'competitors') setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      else { setSortBy('competitors'); setSortDir('desc'); }
                    }}
                  >
                    Competitors {sortBy === 'competitors' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th
                    style={{ padding: '8px 6px', cursor: 'pointer', userSelect: 'none' }}
                    onClick={() => {
                      if (sortBy === 'created') setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      else { setSortBy('created'); setSortDir('desc'); }
                    }}
                  >
                    Created {sortBy === 'created' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th style={{ padding: '8px 6px' }}>Status</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleAnalyses.map((a) => {
                  const id = a.analysisId || a._id || a.id || '';
                  const domain = a.domain || a.targetDomain || '—';
                  const company = a.companyName || domain;
                  const compCount = a.selectedCompetitorsCount ?? a.competitorsCount ?? (Array.isArray(a.competitors) ? a.competitors.length : null);
                  const dateStr = a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '—';
                  const st = (a.status || 'pending').toLowerCase();
                  return (
                    <tr
                      key={id || domain}
                      onClick={() => id && handleRefreshStatus(id)}
                      style={{ borderBottom: '1px solid #f1f5f9', cursor: id ? 'pointer' : 'default' }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = '#f8fafc'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <td style={{ padding: '8px 6px', fontWeight: 600, color: '#0f172a' }}>{id ? id.slice(0, 8) : '—'}</td>
                      {canDeleteAnalyses && <td style={{ padding: '8px 6px' }} onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${company} for deletion`} checked={selectedDeleteIds.includes(id)} disabled={!id || deletingId === 'bulk' || st === 'pending' || st === 'running'} onChange={(event) => setSelectedDeleteIds((current) => event.target.checked ? Array.from(new Set([...current, id])) : current.filter((value) => value !== id))} /></td>}
                      <td style={{ padding: '8px 6px', fontWeight: 600 }}>{company}</td>
                      <td style={{ padding: '8px 6px', color: '#475569' }}>{domain}</td>
                      <td style={{ padding: '8px 6px', color: '#475569' }}>{compCount ?? '—'}</td>
                      <td style={{ padding: '8px 6px', color: '#64748b' }}>{dateStr}</td>
                      <td style={{ padding: '8px 6px' }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            textTransform: 'capitalize',
                            background: st === 'completed' ? '#ecfdf5' : st === 'failed' ? '#fef2f2' : '#eff6ff',
                            color: st === 'completed' ? '#047857' : st === 'failed' ? '#b91c1c' : '#1d4ed8',
                          }}
                        >
                          {a.status}
                        </span>
                        {a.processingMessage && st !== 'completed' && st !== 'failed' && <div style={{ marginTop: 4, maxWidth: 230, color: '#64748b', fontSize: 10.5 }}>{a.processingMessage}</div>}
                      </td>
                      <td style={{ padding: '8px 6px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        {id && (
                          <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', position: 'relative' }}>
                            {st === 'failed' && a.hasSavedResearch && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ fontSize: 11, padding: '4px 8px' }}
                                disabled={runningAgainId === id}
                                title="Re-use saved research; does not call DataForSEO, Harvest, or Jina"
                                onClick={() => void handleRecoverSavedResearch(id)}
                              >
                                {runningAgainId === id ? 'Starting…' : 'Generate from saved research'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => handleRefreshStatus(id)}
                            >
                              <Eye size={12} /> View Details
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              aria-label="More actions"
                              style={{ fontSize: 12, padding: '4px 8px' }}
                              onClick={() => setOpenMenuId((cur) => (cur === id ? null : id))}
                            >
                              ⋯
                            </button>
                            {openMenuId === id && (
                              <div
                                style={{
                                  position: 'absolute',
                                  right: 0,
                                  top: '100%',
                                  marginTop: 4,
                                  background: '#fff',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: 8,
                                  boxShadow: '0 8px 20px rgba(15, 23, 42, 0.12)',
                                  zIndex: 20,
                                  minWidth: 160,
                                  padding: 4,
                                  display: 'flex',
                                  flexDirection: 'column',
                                }}
                              >
                                <button
                                  type="button"
                                  disabled={runningAgainId === id}
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    void handleRunAgain(a, id);
                                  }}
                                  style={{ background: 'none', border: 'none', textAlign: 'left', padding: '7px 10px', fontSize: 12, cursor: 'pointer', color: '#0f172a', borderRadius: 6 }}
                                >
                                  {runningAgainId === id ? 'Starting…' : 'New Research Run'}
                                </button>
                                {canDeleteAnalyses && (
                                  <button
                                    type="button"
                                    disabled={deletingId === id || st === 'pending' || st === 'running'}
                                    title={st === 'pending' || st === 'running' ? 'Wait until the analysis finishes before deleting it.' : 'Delete analysis'}
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      void handleDeleteAnalysis(a, id);
                                    }}
                                    style={{ background: 'none', border: 'none', textAlign: 'left', padding: '7px 10px', fontSize: 12, cursor: 'pointer', color: '#b91c1c', borderRadius: 6 }}
                                  >
                                    {deletingId === id ? 'Deleting…' : 'Delete'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        <Pagination page={safeAnalysisPage} total={filteredAnalyses.length} onPageChange={setAnalysisPage} />
          </div>
        </div>
      )}

      {selectedAnalysis && (
        <div ref={detailPanelRef} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <h5 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                  {selectedAnalysis.companyName || selectedAnalysis.domain || selectedAnalysis.targetDomain}
                </h5>
                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#ecfdf5', color: '#047857', textTransform: 'capitalize' }}>
                  {selectedAnalysis.status}
                </span>
              </div>
              <div style={{ marginTop: 4, fontSize: 12, color: '#64748b' }}>
                {[selectedAnalysis.domain || selectedAnalysis.targetDomain, competitorSummary, formattedReportDate].filter(Boolean).join(' · ')}
              </div>
              {selectedAnalysis.processingMessage && (selectedAnalysis.status || '').toLowerCase() !== 'completed' && (selectedAnalysis.status || '').toLowerCase() !== 'failed' && (
                <div role="status" style={{ marginTop: 7, fontSize: 12, color: '#1d4ed8' }}>{selectedAnalysis.processingMessage}</div>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {selectedId && (selectedAnalysis.status || '').toLowerCase() !== 'completed' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={() => void handleRefreshStatus(selectedId)}
                >
                  <RefreshCw size={14} /> Refresh status
                </button>
              )}
              {hasExcelFile && selectedId && (
                <button
                  type="button"
                  disabled={loadingExcelId === selectedId || excelPreviewLoading}
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={() => void handleDownloadExcel()}
                >
                  <Download size={14} /> {loadingExcelId === selectedId ? 'Loading Excel…' : 'Download Excel'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                onClick={() => setSelectedAnalysis(null)}
              >
                <ArrowLeft size={14} /> Back to analyses
              </button>
            </div>
          </div>

          {selectedAnalysis.providerStatuses && (() => {
            const companies = [selectedAnalysis.providerStatuses.target, ...(selectedAnalysis.providerStatuses.competitors ?? [])].filter(Boolean);
            const statuses = companies.flatMap((company) => [company?.seo, company?.linkedin, company?.website]).filter(Boolean);
            const partialCount = statuses.filter((source) => source?.status !== 'AVAILABLE').length;
            return partialCount > 0 ? (
              <div role="status" style={{ marginBottom: 12, padding: 10, border: '1px solid #fde68a', borderRadius: 8, background: '#fffbeb', color: '#92400e', fontSize: 12 }}>
                Partial research data: {partialCount} of {statuses.length} provider sources returned no data or failed. Missing values are not treated as zero.
              </div>
            ) : null;
          })()}

          {(selectedAnalysis.status || '').toLowerCase() === 'failed' && selectedAnalysis.errorMessage && (
            <div role="alert" style={{ marginBottom: 12, padding: 11, border: '1px solid #fecaca', borderRadius: 8, background: '#fef2f2', color: '#991b1b', fontSize: 12 }}>
              <strong>Analysis failed:</strong> {selectedAnalysis.errorMessage}
            </div>
          )}

          {(selectedAnalysis.status || '').toLowerCase() === 'completed' && !selectedAnalysis.results && (hasPdf || hasExcelFile) && (
            <div role="status" style={{ marginBottom: 12, padding: 11, border: '1px solid #bfdbfe', borderRadius: 8, background: '#eff6ff', color: '#1e40af', fontSize: 12 }}>
              SNS Workbench returned the generated report files without separate structured report JSON. Open the PDF or Excel tabs below to view the available analysis details.
            </div>
          )}

          {Boolean(selectedAnalysis.results) && <SciReportNarrative results={selectedAnalysis.results} />}

          {(competitiveScores || chartData.length > 0) && (
            <section aria-label="Evidence-based comparison" style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {competitiveScores && (
                <div style={{ border: '1px solid #dbeafe', borderRadius: 9, background: '#f8fbff', padding: 14 }}>
                  <h3 style={{ margin: '0 0 5px', fontSize: 14, color: '#0f172a' }}>Evidence-based competitive scores</h3>
                  <p style={{ margin: '0 0 12px', fontSize: 11.5, lineHeight: 1.45, color: '#64748b' }}>{competitiveScores.formula}</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
                    {(competitiveScores.companies || []).map((company) => (
                      <div key={company.domain} style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                          <strong style={{ fontSize: 12.5, color: '#0f172a' }}>{company.companyName || company.domain}</strong>
                          <span style={{ fontSize: 13, fontWeight: 800, color: company.overallScore == null ? '#64748b' : '#0176d3' }}>{company.overallScore == null ? '—' : `${company.overallScore}/100`}</span>
                        </div>
                        <div style={{ fontSize: 10.5, color: '#64748b', margin: '3px 0 8px' }}>{company.domain} · {company.confidence} confidence</div>
                        {(company.dimensions || []).map((dimension) => (
                          <div key={dimension.key} title={dimension.evidence} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0', borderTop: '1px solid #f1f5f9', fontSize: 11 }}>
                            <span style={{ color: '#475569' }}>{dimension.label}</span>
                            <span style={{ fontWeight: 700, color: dimension.score == null ? '#94a3b8' : '#0f172a' }}>{dimension.score == null ? 'Unavailable' : `${dimension.score}/100`}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {chartData.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 10 }}>{chartData.map((series) => <AnalysisComparisonChart key={series.key} series={series} />)}</div>}
            </section>
          )}

          {excelError && (
            <div role="alert" style={{ marginBottom: 10, padding: 10, borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: 12 }}>
              Excel response could not be downloaded: {excelError}
            </div>
          )}

          <div role="tablist" aria-label="Report preview" style={{ display: 'inline-flex', gap: 4, padding: 4, marginBottom: 12, background: '#f1f5f9', borderRadius: 8 }}>
            <button
              type="button"
              role="tab"
              aria-selected={activeReportTab === 'excel'}
              onClick={() => setActiveReportTab('excel')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', border: 'none', borderRadius: 6, background: activeReportTab === 'excel' ? '#fff' : 'transparent', color: activeReportTab === 'excel' ? '#0f172a' : '#64748b', fontSize: 12, fontWeight: 700, boxShadow: activeReportTab === 'excel' ? '0 1px 2px rgba(15, 23, 42, .12)' : 'none', cursor: 'pointer' }}
            >
              <FileSpreadsheet size={14} /> Excel workbook
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeReportTab === 'pdf'}
              onClick={() => setActiveReportTab('pdf')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', border: 'none', borderRadius: 6, background: activeReportTab === 'pdf' ? '#fff' : 'transparent', color: activeReportTab === 'pdf' ? '#0f172a' : '#64748b', fontSize: 12, fontWeight: 700, boxShadow: activeReportTab === 'pdf' ? '0 1px 2px rgba(15, 23, 42, .12)' : 'none', cursor: 'pointer' }}
            >
              <FileText size={14} /> PDF
            </button>
          </div>

          {activeReportTab === 'excel' ? (
            <div role="tabpanel" aria-label="Excel workbook preview">
              {excelPreviewLoading && (
                <div role="status" style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: 13, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  Loading workbook preview…
                </div>
              )}
              {excelPreviewError && (
                <div role="alert" style={{ padding: 16, border: '1px solid #fecaca', borderRadius: 8, background: '#fef2f2', color: '#991b1b', fontSize: 12.5 }}>
                  <div>Excel workbook preview could not be loaded: {excelPreviewError}</div>
                  <button type="button" className="btn btn-secondary" style={{ marginTop: 10, fontSize: 12 }} onClick={() => setExcelPreviewAttempt((attempt) => attempt + 1)}>
                    Retry preview
                  </button>
                </div>
              )}
              {!excelPreviewLoading && !excelPreviewError && !hasExcelFile && (
                <div style={{ padding: 24, textAlign: 'center', border: '1px dashed #cbd5e1', borderRadius: 8, background: '#f8fafc', color: '#64748b', fontSize: 13 }}>
                  No Excel workbook is available for this analysis.
                </div>
              )}
              {!excelPreviewLoading && !excelPreviewError && hasExcelFile && excelSheets.length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', border: '1px dashed #cbd5e1', borderRadius: 8, background: '#f8fafc', color: '#64748b', fontSize: 13 }}>
                  The Excel file contains no readable worksheets.
                </div>
              )}
              {!excelPreviewLoading && !excelPreviewError && activeWorkbookSheet && (
                <>
                  {excelSheets.length > 1 ? (
                    <div role="tablist" aria-label="Workbook sheets" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      {excelSheets.map((sheet, index) => (
                        <button
                          key={sheet.name}
                          type="button"
                          role="tab"
                          aria-selected={activeSheetIndex === index}
                          onClick={() => setActiveSheetIndex(index)}
                          style={{ padding: '6px 10px', border: `1px solid ${activeSheetIndex === index ? '#93c5fd' : '#e2e8f0'}`, borderRadius: 6, background: activeSheetIndex === index ? '#eff6ff' : '#fff', color: activeSheetIndex === index ? '#1d4ed8' : '#475569', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                        >
                          {sheet.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 700, color: '#475569' }}>{activeWorkbookSheet.name}</div>
                  )}
                  {activeWorkbookSheet.rows.length === 0 ? (
                    <div style={{ padding: 24, textAlign: 'center', border: '1px solid #e2e8f0', borderRadius: 8, color: '#64748b', fontSize: 13 }}>
                      This worksheet contains no report rows.
                    </div>
                  ) : (
                    <div style={{ maxHeight: '65vh', overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                      <table aria-label={`Workbook sheet ${activeWorkbookSheet.name}`} style={{ width: 'max-content', minWidth: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: '#f8fafc' }}>
                          <tr>
                            {activeWorkbookSheet.headers.map((header, index) => (
                              <th key={`${header}-${index}`} scope="col" style={{ padding: '9px 10px', borderBottom: '1px solid #e2e8f0', textAlign: 'left', whiteSpace: 'nowrap', color: '#334155', fontWeight: 700 }}>
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {activeWorkbookSheet.rows.map((row, rowIndex) => (
                            <tr key={rowIndex} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              {activeWorkbookSheet.headers.map((_, columnIndex) => (
                                <td key={columnIndex} style={{ padding: '8px 10px', color: '#475569', verticalAlign: 'top', whiteSpace: 'pre-wrap' }}>
                                  {row[columnIndex]}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div role="tabpanel" aria-label="PDF report preview">
              {!hasPdf && (
                <div style={{ padding: 24, textAlign: 'center', border: '1px dashed #cbd5e1', borderRadius: 8, background: '#f8fafc', color: '#64748b', fontSize: 13 }}>
                  No PDF report is available for this analysis.
                </div>
              )}
              {hasPdf && pdfLoading && (
                <div role="status" style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: 13, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  Loading PDF report…
                </div>
              )}
              {hasPdf && pdfError && (
                <div role="alert" style={{ padding: 16, border: '1px solid #fecaca', borderRadius: 8, background: '#fef2f2', color: '#991b1b', fontSize: 12.5 }}>
                  <div>PDF report could not be loaded: {pdfError}</div>
                  <button type="button" className="btn btn-secondary" style={{ marginTop: 10, fontSize: 12 }} onClick={() => setPdfPreviewAttempt((attempt) => attempt + 1)}>
                    Retry PDF
                  </button>
                </div>
              )}
              {hasPdf && pdfUrl && (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 18, border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc' }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>PDF report</div>
                      <div style={{ marginTop: 4, fontSize: 12, color: '#64748b' }}>Open the original PDF in a separate browser tab for its full page layout.</div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <a
                      href={`${pdfUrl}#zoom=100`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'none' }}
                    >
                      <FileText size={14} /> Open PDF in new tab
                    </a>
                    <a
                      href={pdfUrl}
                      download={`competitor-report-${selectedId || 'analysis'}.pdf`}
                      className="btn btn-secondary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'none' }}
                    >
                      <Download size={14} /> Download PDF
                    </a>
                    </div>
                  </div>
                  <SciPdfPreview url={pdfUrl} />
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
