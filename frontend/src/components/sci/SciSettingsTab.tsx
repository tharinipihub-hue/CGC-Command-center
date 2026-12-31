'use client';

import React, { useEffect, useState } from 'react';
import { Settings, ShieldCheck } from 'lucide-react';
import { sciApi, SciUser } from '../../lib/sciApi';

interface SciSettingsTabProps {
  sciUser: SciUser;
}

export default function SciSettingsTab({ sciUser }: SciSettingsTabProps) {
  const [healthStatus, setHealthStatus] = useState<{ status?: string; message?: string } | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState('');
  const [workbenchStatus, setWorkbenchStatus] = useState<{ state: 'configured' | 'not_configured'; message: string } | null>(null);
  const [workbenchLoading, setWorkbenchLoading] = useState(false);

  useEffect(() => {
    setHealthLoading(true);
    setHealthError('');
    sciApi
      .getHealth()
      .then((res) => {
        const database = res?.mongodbConnected === true ? 'MongoDB connected' : 'MongoDB unavailable';
        setHealthStatus({ status: 'online', message: `The shared Express backend responded. ${database}. Provider credentials are not tested here.` });
      })
      .catch((err: any) => {
        setHealthError(err?.message || 'Unable to reach Competitor Intelligence health endpoint.');
        setHealthStatus(null);
      })
      .finally(() => setHealthLoading(false));
  }, []);

  useEffect(() => {
    setWorkbenchLoading(true);
    sciApi.getWorkbenchStatus()
      .then(setWorkbenchStatus)
      .catch((err: any) => setWorkbenchStatus({ state: 'not_configured', message: err?.message || 'Unable to check the SNS Workbench configuration.' }))
      .finally(() => setWorkbenchLoading(false));
  }, []);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Settings size={16} className="text-emerald-600" />
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Agent &amp; Integration Status</h4>
        </div>
        {healthLoading ? (
          <div style={{ fontSize: 13, color: '#64748b' }}>Checking SCI backend status...</div>
        ) : healthError ? (
          <div style={{ padding: 10, borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: 12 }}>{healthError}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>SCI Analysis Backend</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: healthStatus?.status === 'online' ? '#ecfdf5' : '#fffbeb',
                  color: healthStatus?.status === 'online' ? '#047857' : '#b45309',
                }}
              >
                {healthStatus?.status || 'status unavailable'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>SNS Workbench URL</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: (healthStatus as any)?.workbenchStatus?.state === 'configured' || healthStatus?.status === 'online' ? '#ecfdf5' : '#fef2f2',
                  color: (healthStatus as any)?.workbenchStatus?.state === 'configured' || healthStatus?.status === 'online' ? '#047857' : '#b91c1c',
                }}
              >
                {(healthStatus as any)?.workbenchStatus?.state === 'configured' || healthStatus?.status === 'online' ? 'connected' : 'not connected'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>MongoDB URI</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: (healthStatus as any)?.mongodbConnected || healthStatus?.status === 'online' ? '#ecfdf5' : '#fef2f2',
                  color: (healthStatus as any)?.mongodbConnected || healthStatus?.status === 'online' ? '#047857' : '#b91c1c',
                }}
              >
                {(healthStatus as any)?.mongodbConnected || healthStatus?.status === 'online' ? 'connected' : 'not connected'}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
              {healthStatus?.message || 'Health status unavailable.'}
            </p>
          </div>
        )}
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Settings size={16} className="text-emerald-600" />
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>SNS Workbench Integration</h4>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>Analysis and report workflow</span>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: workbenchStatus?.state === 'configured' ? '#ecfdf5' : '#fef2f2', color: workbenchStatus?.state === 'configured' ? '#047857' : '#b91c1c' }}>
            {workbenchLoading ? 'checking…' : workbenchStatus?.state === 'configured' ? 'ready' : 'not configured'}
          </span>
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>{workbenchLoading ? 'Checking webhook and callback configuration…' : workbenchStatus?.message || 'SNS Workbench status unavailable.'}</p>
        <p style={{ margin: '8px 0 0', fontSize: 11, color: '#64748b' }}>SNS Workbench performs AI analysis and generates the PDF and Excel reports. Express collects research, stores results, and serves verified downloads.</p>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <ShieldCheck size={16} className="text-emerald-600" />
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Competitor Intelligence Account</h4>
        </div>
        <p style={{ fontSize: 12, color: '#64748b', marginTop: 0 }}>
          Signed in as <strong>{sciUser.email}</strong> ({sciUser.role}).
        </p>
        <p style={{ margin: '10px 0 0', fontSize: 12, color: '#64748b' }}>
          Sign-in, password, and account access are managed in Command Centre Settings &amp; Users. Use the Command Centre sign-out control to end your session.
        </p>
      </div>
    </div>
  );
}
