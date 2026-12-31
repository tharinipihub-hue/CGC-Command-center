'use client';

import { useEffect, useState } from 'react';
import { Users, UserCheck, Send, CheckCircle2, MailOpen, MousePointerClick } from 'lucide-react';
import { api } from '@/lib/api';

type Metrics = { totalClients: number; activeClients: number; emailsSent: number; deliveryRate: number | null; openRate: number | null; clickRate: number | null; clickToOpenRate: number | null };
const groups = [
  { title: 'Audience & Delivery', helper: 'Who you reach and what gets through', items: [
    { key: 'totalClients', label: 'Total Clients', caption: 'Synced & manual contacts', icon: Users, bg: '#eff6ff', fg: '#1d4ed8' },
    { key: 'activeClients', label: 'Active Clients', caption: 'Opted-in & reachable', icon: UserCheck, bg: '#ecfdf5', fg: '#047857' },
    { key: 'emailsSent', label: 'Emails Sent', caption: 'Dispatched via queue', icon: Send, bg: '#f5f3ff', fg: '#6d28d9' },
    { key: 'deliveryRate', label: 'Delivery Rate', caption: 'Brevo-confirmed deliveries', icon: CheckCircle2, bg: '#ecfeff', fg: '#0e7490' },
  ] },
  { title: 'Engagement', helper: 'How recipients respond', items: [
    { key: 'openRate', label: 'Open Rate', caption: 'Unique opens / accepted', icon: MailOpen, bg: '#fffbeb', fg: '#b45309' },
    { key: 'clickRate', label: 'Click Rate', caption: 'Unique clicks / accepted', icon: MousePointerClick, bg: '#fef2f2', fg: '#b91c1c' },
    { key: 'clickToOpenRate', label: 'Click-to-Open Rate', caption: 'Unique clicks / unique opens', icon: MousePointerClick, bg: '#f5f3ff', fg: '#6d28d9' },
  ] },
];

export default function KpiLayoutDemo() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    Promise.all([api.getDashboardOverview(), api.getContacts(), api.getQueue()]).then(([overview, contacts, queue]) => {
      if (!live) return;
      setMetrics({
        totalClients: contacts.contacts.length,
        activeClients: contacts.contacts.filter(c => !c.suppressed && c.optIn !== false).length,
        emailsSent: overview.kpis.emailsSent ?? queue.jobs.filter(j => ['SENT', 'DELIVERED'].includes(j.status)).length,
        deliveryRate: overview.kpis.deliveryRate, openRate: overview.kpis.openRate,
        clickRate: overview.kpis.clickRate, clickToOpenRate: overview.kpis.clickToOpenRate,
      });
    }).catch(e => { if (live) setError(e instanceof Error ? e.message : 'Could not load live dashboard metrics.'); });
    return () => { live = false; };
  }, []);

  return <main className="kpi-demo">
    <div className="kpi-demo-heading"><div><p>Campaign Dashboard · Layout preview</p><h1>KPI cards</h1><span>Preview uses current dashboard data; no dashboard changes have been applied.</span></div><a href="/">Back to dashboard</a></div>
    {error ? <div className="kpi-demo-state" role="alert">Couldn’t load live KPI data: {error}. Sign in to preview your current metrics.</div> : !metrics ? <div className="kpi-demo-state" aria-live="polite">Loading live dashboard metrics…</div> : groups.map(group => <section className="kpi-demo-group" key={group.title}>
      <div className="kpi-demo-group-heading"><h2>{group.title}</h2><p>{group.helper}</p></div>
      <div className={`kpi-demo-grid kpi-demo-grid-${group.items.length}`}>
        {group.items.map(item => { const Icon = item.icon; const raw = metrics[item.key as keyof Metrics]; const value = raw == null ? '—' : item.key.endsWith('Rate') ? `${raw}%` : raw; return <article className="kpi-demo-card" key={item.key}>
          <div className="kpi-demo-card-heading"><span className="kpi-demo-icon" style={{ background: item.bg, color: item.fg }}><Icon size={19} aria-hidden="true" /></span><span>{item.label}</span></div>
          <strong>{value}</strong><p>{item.caption}</p>
        </article>; })}
      </div>
    </section>)}
    <style jsx>{`
      .kpi-demo{max-width:1440px;margin:0 auto;padding:40px 32px;color:#0f172a;font-family:Inter,system-ui,sans-serif}
      .kpi-demo-heading{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:24px 28px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:32px}
      .kpi-demo-heading p{margin:0 0 6px;color:#0176d3;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}.kpi-demo-heading h1{margin:0 0 6px;font-size:26px}.kpi-demo-heading span{color:#64748b;font-size:13px}.kpi-demo-heading a{color:#0176d3;font-weight:600;text-decoration:none;white-space:nowrap}
      .kpi-demo-group+.kpi-demo-group{margin-top:28px}.kpi-demo-group-heading{display:flex;align-items:baseline;gap:14px;margin-bottom:12px}.kpi-demo-group-heading h2{margin:0;color:#334155;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}.kpi-demo-group-heading p{margin:0;color:#64748b;font-size:13px}
      .kpi-demo-grid{display:grid;gap:16px}.kpi-demo-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}.kpi-demo-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
      .kpi-demo-card{min-width:0;display:flex;flex-direction:column;gap:10px;padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px}.kpi-demo-card-heading{display:flex;align-items:center;gap:10px;color:#475569;font-size:14px;font-weight:500}.kpi-demo-icon{width:36px;height:36px;flex:0 0 36px;display:grid;place-items:center;border-radius:10px}.kpi-demo-card strong{font-size:34px;line-height:1.05;letter-spacing:-.04em}.kpi-demo-card p{margin:0;color:#64748b;font-size:13px;line-height:1.4}.kpi-demo-state{padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;color:#475569}
      @media(max-width:900px){.kpi-demo-grid-4,.kpi-demo-grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:560px){.kpi-demo{padding:20px 14px}.kpi-demo-grid-4,.kpi-demo-grid-3{grid-template-columns:1fr}.kpi-demo-heading,.kpi-demo-group-heading{align-items:flex-start;flex-direction:column}}
    `}</style>
  </main>;
}
