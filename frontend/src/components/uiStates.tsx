'use client';

import React from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, LoaderCircle, RefreshCw } from 'lucide-react';

export const PAGE_SIZE = 25;

export function Pagination({ page, total, onPageChange, pageSize = PAGE_SIZE }: {
  page: number; total: number; onPageChange: (page: number) => void; pageSize?: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pages);
  if (total <= pageSize) return null;
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);
  return <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 16px', borderTop: '1px solid #e2e8f0', color: '#64748b', fontSize: 12 }}>
    <span>Showing {from}–{to} of {total}</span>
    <div style={{ display: 'flex', gap: 6 }}>
      <button type="button" aria-label="Previous page" disabled={safePage <= 1} onClick={() => onPageChange(safePage - 1)} className="btn btn-secondary" style={{ padding: '5px 8px' }}><ChevronLeft size={15} /></button>
      <span style={{ display: 'inline-flex', alignItems: 'center', padding: '0 6px' }}>Page {safePage} of {pages}</span>
      <button type="button" aria-label="Next page" disabled={safePage >= pages} onClick={() => onPageChange(safePage + 1)} className="btn btn-secondary" style={{ padding: '5px 8px' }}><ChevronRight size={15} /></button>
    </div>
  </div>;
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return <div style={{ padding: '38px 20px', textAlign: 'center', color: '#64748b' }}><div style={{ fontWeight: 700, color: '#334155' }}>{title}</div>{detail && <div style={{ marginTop: 5, fontSize: 12.5 }}>{detail}</div>}</div>;
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '28px 16px', color: '#64748b', fontSize: 13 }}><LoaderCircle size={17} className="animate-spin" />{label}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 14, border: '1px solid #fecaca', borderRadius: 9, background: '#fef2f2', color: '#b91c1c', fontSize: 12.5 }}><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><AlertTriangle size={16} />{message}</span>{onRetry && <button type="button" onClick={onRetry} className="btn btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 9px' }}><RefreshCw size={13} />Retry</button>}</div>;
}

const statusColor: Record<string, { fg: string; bg: string }> = {
  SENT: { fg: '#047857', bg: '#ecfdf5' }, ACCEPTED: { fg: '#047857', bg: '#ecfdf5' }, DELIVERED: { fg: '#047857', bg: '#ecfdf5' },
  SCHEDULED: { fg: '#1d4ed8', bg: '#eff6ff' }, PENDING_APPROVAL: { fg: '#a16207', bg: '#fefce8' }, PROCESSING: { fg: '#1d4ed8', bg: '#eff6ff' },
  DRAFT: { fg: '#6d28d9', bg: '#f5f3ff' }, FAILED: { fg: '#b91c1c', bg: '#fef2f2' }, BOUNCED: { fg: '#b91c1c', bg: '#fef2f2' },
  OPENED: { fg: '#7c3aed', bg: '#f5f3ff' }, CLICKED: { fg: '#1d4ed8', bg: '#eff6ff' }, CANCELLED: { fg: '#64748b', bg: '#f1f5f9' },
  BLOCKED_SUPPRESSED: { fg: '#b91c1c', bg: '#fef2f2' }, UNKNOWN: { fg: '#475569', bg: '#f1f5f9' }, QUEUED: { fg: '#475569', bg: '#f1f5f9' },
};

export function StatusBadge({ status }: { status?: string | null }) {
  if (status == null || status === '') return <span>—</span>;
  const key = status.toUpperCase();
  const style = statusColor[key] || statusColor.UNKNOWN;
  return <span style={{ display: 'inline-flex', padding: '4px 8px', borderRadius: 999, color: style.fg, background: style.bg, fontSize: 11, fontWeight: 700 }}>{status.replace(/_/g, ' ')}</span>;
}

export function downloadCSV(filename: string, rows: Array<Record<string, unknown>>, columns: string[]) {
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((row) => row.map(escape).join(',')).join('\r\n');
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type DatePreset = 'all' | '7' | '30' | '90';

export function isWithinDatePreset(value: string | undefined, preset: DatePreset) {
  if (preset === 'all') return true;
  if (!value || Number.isNaN(new Date(value).getTime())) return false;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Number(preset));
  return new Date(value) >= cutoff;
}
