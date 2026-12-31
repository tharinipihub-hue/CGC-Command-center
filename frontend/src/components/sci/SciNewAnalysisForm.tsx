'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { sciApi } from '../../lib/sciApi';

interface CompetitorFormEntry {
  companyName: string;
  website: string;
  linkedinUrl: string;
  industry: string;
  description: string;
}

const MAX_COMPETITORS = 30;
const emptyCompetitor = (): CompetitorFormEntry => ({
  companyName: '',
  website: '',
  linkedinUrl: '',
  industry: '',
  description: '',
});

function normalizedHost(value: string): string | null {
  const input = value.trim();
  if (!input) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password) {
      return null;
    }
    return url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  } catch {
    return null;
  }
}

interface SciNewAnalysisFormProps {
  onCreated: (analysisId?: string) => Promise<void> | void;
  onUnauthorized: () => void;
  onCancel?: () => void;
  initialDomain?: string;
}

export default function SciNewAnalysisForm({ onCreated, onUnauthorized, onCancel, initialDomain = '' }: SciNewAnalysisFormProps) {
  const idempotencyKey = useRef(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

  const [target, setTarget] = useState({
    companyName: '',
    website: initialDomain,
    linkedinUrl: '',
    industry: '',
    description: '',
    productsAndServices: '',
    targetMarket: '',
    targetAudience: '',
    locationCode: '',
  });
  const [keywordLimit, setKeywordLimit] = useState('50');
  const [competitors, setCompetitors] = useState<CompetitorFormEntry[]>(() => []);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const targetHost = useMemo(() => normalizedHost(target.website), [target.website]);
  const selectedHosts = competitors.map((c) => normalizedHost(c.website));

  const domainIssues = competitors.map((_entry, index) => {
    const host = selectedHosts[index];
    if (!host) return 'Enter a valid website URL or domain.';
    if (host === targetHost) return 'This is the same domain as the target company.';
    if (selectedHosts.slice(0, index).includes(host)) return 'This competitor domain is already in the list.';
    return '';
  });

  const updateTarget = (field: keyof typeof target, value: string) => {
    setTarget((prev) => ({ ...prev, [field]: value }));
  };

  const updateCompetitor = (index: number, field: keyof CompetitorFormEntry, value: string) => {
    setCompetitors((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const addCompetitor = () => {
    setCompetitors((prev) => (prev.length >= MAX_COMPETITORS ? prev : [...prev, emptyCompetitor()]));
  };

  const removeCompetitor = (index: number) => {
    setCompetitors((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');

    if ((!target.companyName.trim() && !targetHost) || (target.website.trim() && !targetHost)) {
      setMessage('Enter a company name or a valid website domain.');
      return;
    }

    const kw = Number(keywordLimit);
    if (!Number.isInteger(kw) || kw < 5 || kw > 500) {
      setMessage('Keyword limit must be a whole number from 5 to 500.');
      return;
    }

    if (competitors.length > MAX_COMPETITORS) {
      setMessage(`Select no more than ${MAX_COMPETITORS} competitors.`);
      return;
    }

    const hasCompetitorError = competitors.some((c, i) => !c.companyName.trim() || Boolean(domainIssues[i]));
    if (hasCompetitorError) {
      setMessage('Review the highlighted fields. Check required entries, URLs, duplicate domains, and the 1–30 competitor limit.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        domain: target.website.trim() || undefined,
        company_name: target.companyName.trim() || undefined,
        linkedin_company_url: target.linkedinUrl.trim() || undefined,
        industry: target.industry.trim() || undefined,
        company_description: target.description.trim() || undefined,
        products_and_services: target.productsAndServices.trim() || undefined,
        target_market: target.targetMarket.trim() || undefined,
        target_audience: target.targetAudience.trim() || undefined,
        location_code: target.locationCode.trim() ? Number(target.locationCode) : undefined,
        competitors: competitors.map((entry) => ({
          company_name: entry.companyName.trim(),
          domain: entry.website.trim(),
          linkedin_company_url: entry.linkedinUrl.trim() || undefined,
          industry: entry.industry.trim() || undefined,
          company_description: entry.description.trim() || undefined,
        })),
        language_code: 'en',
        competitor_limit: competitors.length || 5,
        keyword_limit: kw,
      };
      const result = await sciApi.createAnalysis(payload, idempotencyKey.current);
      await onCreated(result?.analysisId || result?.id);
    } catch (err: any) {
      if (err?.status === 401) {
        onUnauthorized();
      } else {
        setMessage(err?.message || 'The analysis could not be started.');
      }
    } finally {
      setBusy(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 10px',
    border: '1px solid #cbd5e1',
    borderRadius: 6,
    fontSize: 13,
  };

  return (
    <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* 1. Target Company */}
        <div>
          <h4 style={{ margin: '0 0 10px 0', fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>Target Company Profile</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Company name *</label>
              <input type="text" maxLength={160} value={target.companyName} onChange={(e) => updateTarget('companyName', e.target.value)} placeholder="e.g. SNS Square" style={inputStyle} />
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>Required unless Website domain is provided.</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Website domain</label>
              <input type="text" maxLength={253} value={target.website} onChange={(e) => updateTarget('website', e.target.value)} placeholder="e.g. snssquare.com" style={inputStyle} />
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>Optional; resolved from company name if empty.</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>LinkedIn company URL</label>
              <input type="text" maxLength={500} value={target.linkedinUrl} onChange={(e) => updateTarget('linkedinUrl', e.target.value)} placeholder="https://linkedin.com/company/..." style={inputStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Industry</label>
              <input type="text" maxLength={160} value={target.industry} onChange={(e) => updateTarget('industry', e.target.value)} placeholder="e.g. Cloud & AI Consulting" style={inputStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Target market / location</label>
              <input type="text" maxLength={300} value={target.targetMarket} onChange={(e) => updateTarget('targetMarket', e.target.value)} placeholder="e.g. United States, India" style={inputStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Target audience</label>
              <input type="text" maxLength={1000} value={target.targetAudience} onChange={(e) => updateTarget('targetAudience', e.target.value)} placeholder="e.g. Enterprise CTOs" style={inputStyle} />
            </div>
            <div className="sm:col-span-2">
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Products and services</label>
              <textarea rows={2} maxLength={2000} value={target.productsAndServices} onChange={(e) => updateTarget('productsAndServices', e.target.value)} placeholder="Key offerings" style={inputStyle} />
            </div>
            <div className="sm:col-span-2">
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Company description</label>
              <textarea rows={2} maxLength={2000} value={target.description} onChange={(e) => updateTarget('description', e.target.value)} placeholder="Brief context for the analysis" style={inputStyle} />
            </div>
          </div>
        </div>

        {/* 2. Advanced Settings (Collapsed by default) */}
        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            style={{ background: 'none', border: 'none', padding: 0, fontSize: 13, fontWeight: 600, color: '#334155', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <span>{advancedOpen ? '▾' : '▸'}</span> Advanced settings
          </button>
          {advancedOpen && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" style={{ marginTop: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Location code</label>
                <input type="number" value={target.locationCode} onChange={(e) => updateTarget('locationCode', e.target.value)} placeholder="e.g. 2840" style={inputStyle} />
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>Optional DataForSEO numeric location code.</div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Keyword limit (5–500) *</label>
                <input type="number" min={5} max={500} required value={keywordLimit} onChange={(e) => setKeywordLimit(e.target.value)} style={inputStyle} />
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>Whole number between 5 and 500.</div>
              </div>
            </div>
          )}
        </div>

      {/* 3. Manually Selected Competitors (1–30) */}
      <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0f172a' }}>Competitors ({competitors.length} / {MAX_COMPETITORS})</h4>
            <div style={{ marginTop: 4, fontSize: 11.5, color: '#64748b' }}>Add competitors manually, or leave this empty to request DataForSEO competitor discovery.</div>
          </div>
          <button type="button" onClick={addCompetitor} disabled={competitors.length >= MAX_COMPETITORS} className="btn btn-secondary" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Plus size={13} /> Add Competitor
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {competitors.length === 0 && (
          <div style={{ padding: 12, border: '1px dashed #cbd5e1', borderRadius: 7, color: '#64748b', fontSize: 12 }}>
            No manual competitors selected. The backend will attempt to discover competitors from available SEO data.
          </div>
        )}
        {competitors.map((entry, index) => (
            <div key={index} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, background: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>Competitor {index + 1}</span>
                <button type="button" onClick={() => removeCompetitor(index)} className="btn btn-secondary" style={{ fontSize: 11, padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Trash2 size={12} /> Remove
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 3 }}>Company name *</label>
                  <input type="text" required value={entry.companyName} onChange={(e) => updateCompetitor(index, 'companyName', e.target.value)} placeholder="Competitor name" style={inputStyle} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 3 }}>Website URL *</label>
                  <input type="text" required value={entry.website} onChange={(e) => updateCompetitor(index, 'website', e.target.value)} placeholder="https://competitor.example" style={inputStyle} />
                  {entry.website && domainIssues[index] && (
                    <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 3 }}>{domainIssues[index]}</div>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 3 }}>LinkedIn URL</label>
                  <input type="text" value={entry.linkedinUrl} onChange={(e) => updateCompetitor(index, 'linkedinUrl', e.target.value)} placeholder="Optional" style={inputStyle} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 3 }}>Industry</label>
                  <input type="text" value={entry.industry} onChange={(e) => updateCompetitor(index, 'industry', e.target.value)} placeholder="Optional" style={inputStyle} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      </div>

      {/* Fixed Footer */}
      <div style={{ borderTop: '1px solid #e2e8f0', padding: '12px 20px', background: '#fff', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {message && (
          <div role="alert" style={{ padding: 8, borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: 12 }}>
            {message}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            1 target + {competitors.length} competitor{competitors.length === 1 ? '' : 's'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {onCancel && (
              <button type="button" onClick={onCancel} className="btn btn-secondary" style={{ fontSize: 13 }}>
                Cancel
              </button>
            )}
            <button type="submit" disabled={busy} className="btn btn-primary" style={{ fontSize: 13 }}>
              {busy ? 'Submitting…' : 'Start Analysis'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
