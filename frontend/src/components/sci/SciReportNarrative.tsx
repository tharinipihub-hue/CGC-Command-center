'use client';

import React from 'react';

type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const valueText = (value: unknown): string => value == null || value === '' ? '—' : typeof value === 'string' ? value : String(value);
const bullets = (values: unknown): string => list(values).length ? list(values).map(valueText).join('\n') : 'No evidence returned for this section.';

export default function SciReportNarrative({ results: rawResults }: { results: unknown }) {
  const results = record(rawResults);
  const comparison = list(results.companyComparison).map(record);
  const target = record(results.targetSummary);
  const recommendations = list(results.recommendations).map(record);
  const gaps = list(results.contentGaps).map(record);
  const keywords = list(results.keywordInsights).map(record);
  const seo = list(results.seoComparison).map(record);
  const technical = list(results.technicalSeo).map(record);
  const targetDomain = typeof target.domain === 'string' ? target.domain : '';
  const targetRow = comparison.find((company) => company.domain === targetDomain) || comparison[0];
  const competitorRows = comparison.filter((company) => company !== targetRow);
  const limitNotes = bullets(results.dataIntegrityLimitations);
  const sections: Array<{ title: string; content: React.ReactNode }> = [
    { title: '1. Executive Summary', content: valueText(results.executiveSummary) },
    { title: '2. Target Company Overview', content: <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>{[['Title', target.title], ['Meta description', target.metaDescription], ['Domain authority', target.domainAuthority], ['Organic keywords', target.organicKeywords], ['Estimated monthly traffic', target.estimatedMonthlyTraffic], ['Pages indexed', target.pagesIndexed]].filter(([, value]) => value !== undefined).map(([label, value]) => <div key={String(label)} style={{ padding: 9, background: '#f8fafc', borderRadius: 6 }}><div style={{ fontSize: 10.5, color: '#64748b' }}>{String(label)}</div><div style={{ marginTop: 2, fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{valueText(value)}</div></div>)}</div> },
    { title: '3. Competitor Overview', content: competitorRows.length ? competitorRows.map((company) => `${valueText(company.companyName)} (${valueText(company.domain)}`).join('\n') : 'No competitor overview returned.' },
    { title: '4. Competitive Positioning', content: comparison.map((company) => `${valueText(company.companyName || company.domain)}: ${valueText(company.positioning)}`).join('\n') || 'No positioning analysis returned.' },
    { title: '5. SEO Performance Comparison', content: seo.length ? <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 420, borderCollapse: 'collapse', fontSize: 11.5 }}><thead><tr>{['Metric', 'Target', 'Competitor average', 'Unit'].map((item) => <th key={item} style={{ textAlign: 'left', padding: 7, color: '#475569', background: '#f8fafc' }}>{item}</th>)}</tr></thead><tbody>{seo.map((item, index) => <tr key={`${valueText(item.label)}-${index}`}>{[item.label, item.targetValue, item.competitorAverage, item.unit].map((value, col) => <td key={col} style={{ borderTop: '1px solid #e2e8f0', padding: 7 }}>{valueText(value)}</td>)}</tr>)}</tbody></table></div> : 'No comparable SEO metrics returned.' },
    { title: '6. Organic Keyword Analysis', content: keywords.length ? <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 520, borderCollapse: 'collapse', fontSize: 11.5 }}><thead><tr>{['Keyword', 'Volume', 'Difficulty', 'Intent', 'Target rank', 'Top competitor'].map((item) => <th key={item} style={{ textAlign: 'left', padding: 7, color: '#475569', background: '#f8fafc' }}>{item}</th>)}</tr></thead><tbody>{keywords.map((item, index) => <tr key={`${valueText(item.keyword)}-${index}`}>{[item.keyword, item.searchVolume, item.difficulty, item.intent, item.targetRank, item.topCompetitor].map((value, col) => <td key={col} style={{ borderTop: '1px solid #e2e8f0', padding: 7 }}>{valueText(value)}</td>)}</tr>)}</tbody></table></div> : 'No keyword insights returned.' },
    { title: '7. Keyword Gap Analysis', content: bullets(keywords.filter((item) => item.topCompetitor || item.topCompetitorRank != null).map((item) => `${valueText(item.keyword)} — top competitor ${valueText(item.topCompetitor)} at rank ${valueText(item.topCompetitorRank)}`)) },
    { title: '8. Keyword Opportunities', content: bullets(results.opportunityAnalysis) },
    { title: '9. Website and Content Analysis', content: valueText(results.websiteAnalysis) },
    { title: '10. LinkedIn and Social Presence', content: valueText(results.linkedinAnalysis) },
    { title: '11. Content Gap Analysis', content: gaps.length ? gaps.map((item) => `${valueText(item.topic)} — ${valueText(item.opportunityLevel)}; competitors: ${valueText(item.competitorsCovering)}`).join('\n') : 'No content gaps returned.' },
    { title: '12. Technical SEO Findings', content: technical.length ? technical.map((item) => `${valueText(item.category)} / ${valueText(item.check)}: ${valueText(item.status)} — ${valueText(item.details)}`).join('\n') : 'No technical SEO findings returned.' },
    { title: '13. Competitive Strengths', content: comparison.map((company) => `${valueText(company.companyName || company.domain)}:\n${bullets(company.strengths)}`).join('\n\n') },
    { title: '14. Competitive Weaknesses', content: comparison.map((company) => `${valueText(company.companyName || company.domain)}:\n${bullets(company.weaknesses)}`).join('\n\n') },
    { title: '15. Market Opportunities', content: bullets(results.opportunityAnalysis) },
    { title: '16. Threats and Risks', content: limitNotes === 'No evidence returned for this section.' ? 'No specific threat evidence returned. Missing provider data is not treated as proof of risk or poor performance.' : `Research limitations to consider:\n${limitNotes}` },
    { title: '17. Competitor-by-Competitor Comparison', content: comparison.map((company) => `${valueText(company.companyName || company.domain)} (${valueText(company.domain)})\nPositioning: ${valueText(company.positioning)}\nStrengths: ${bullets(company.strengths)}\nWeaknesses: ${bullets(company.weaknesses)}`).join('\n\n') },
    { title: '18. Strategic Recommendations', content: recommendations.length ? recommendations.map((item) => `${valueText(item.priority)} — ${valueText(item.title)}\n${valueText(item.description)}`).join('\n\n') : 'No recommendations returned.' },
    { title: '19. Prioritized Action Plan', content: recommendations.slice().sort((a, b) => ['High', 'Medium', 'Low'].indexOf(String(a.priority)) - ['High', 'Medium', 'Low'].indexOf(String(b.priority))).map((item, index) => `${index + 1}. ${valueText(item.priority)} — ${valueText(item.title)}: ${valueText(item.description)}`).join('\n') || 'No prioritized actions returned.' },
    { title: '20. Data Sources and Limitations', content: limitNotes },
  ];

  return (
    <section aria-label="Competitor analysis report" style={{ marginBottom: 14, border: '1px solid #e2e8f0', borderRadius: 9, padding: 14, background: '#fff' }}>
      <h3 style={{ margin: '0 0 10px', fontSize: 14, color: '#0f172a' }}>Competitor Analysis</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 7 }}>
        {sections.map((section) => (
          <details key={section.title} open={section.title === '1. Executive Summary'} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '8px 10px' }}>
            <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#334155' }}>{section.title}</summary>
            <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 8, color: '#475569', fontSize: 11.5, lineHeight: 1.55 }}>{section.content}</div>
          </details>
        ))}
      </div>
    </section>
  );
}
