'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api, Role } from '@/lib/api';
import { downloadCSV, EmptyState, ErrorState, LoadingState, Pagination } from './uiStates';
import {
  User,
  Users,
  Shield,
  Eye,
  EyeOff,
  Search,
  CheckCircle2,
  KeyRound,
  UserPlus,
  Edit3,
} from 'lucide-react';

interface SettingsAdministrationProps {
  currentUser: { email: string; role: Role; name?: string; createdAt?: string; isActive?: boolean };
  onToast: (type: 'success' | 'error', text: string) => void;
  onProfileUpdated: (name: string) => void;
}

function getRoleBadgeStyle(role: string) {
  if (role === 'super_admin') return { bg: '#f3e8ff', color: '#7e22ce', label: 'SUPER ADMIN' };
  if (role === 'admin') return { bg: '#dbeafe', color: '#1d4ed8', label: 'ADMIN' };
  return { bg: '#dcfce7', color: '#15803d', label: 'USER' };
}

function getPasswordStrength(pw: string): { label: string; color: string } {
  if (!pw) return { label: '', color: '#64748b' };
  if (pw.length < 8) return { label: 'Weak (min 8 characters)', color: '#dc2626' };
  const hasUpper = /[A-Z]/.test(pw);
  const hasNum = /\d/.test(pw);
  const hasSpec = /[^A-Za-z0-9]/.test(pw);
  if (hasUpper && hasNum && hasSpec && pw.length >= 10) return { label: 'Strong', color: '#059669' };
  return { label: 'Moderate', color: '#d97706' };
}

export default function SettingsAdministration({
  currentUser,
  onToast,
  onProfileUpdated,
}: SettingsAdministrationProps) {
  const isAdminOrSuper = currentUser.role === 'super_admin' || currentUser.role === 'admin';
  const [activeTab, setActiveTab] = useState<'profile' | 'users' | 'security' | 'audit' | 'integrations'>('profile');
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, any>>>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [auditQuery, setAuditQuery] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [domainDraft, setDomainDraft] = useState('');
  const [domainsLoading, setDomainsLoading] = useState(false);
  const [domainsSaving, setDomainsSaving] = useState(false);
  const [domainsError, setDomainsError] = useState('');
  const [health, setHealth] = useState<{ service?: string; version?: string; mongodbConnected?: boolean } | null>(null);

  // Users list
  const [users, setUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Profile edit
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(currentUser.name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Create User (strictly empty, never prefilled)
  const [createName, setCreateName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<Role>('user');
  const [showCreatePw, setShowCreatePw] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);

  // Table filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserRole, setEditUserRole] = useState<Role>('user');

  const loadUsers = React.useCallback(async () => {
    if (!isAdminOrSuper) return;
    setLoadingUsers(true);
    try {
      const res = await api.getUsers();
      setUsers(res.users || []);
    } catch {
      // Ignore
    } finally {
      setLoadingUsers(false);
    }
  }, [isAdminOrSuper]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const loadAuditLogs = async () => {
    setAuditLoading(true); setAuditError('');
    try { const result = await api.getAuditLogs(); setAuditLogs(result.logs || []); }
    catch (error) { setAuditError(error instanceof Error ? error.message : 'Could not load audit logs.'); }
    finally { setAuditLoading(false); }
  };

  const loadIntegrations = async () => {
    setDomainsLoading(true); setDomainsError('');
    try {
      const [domainResponse, healthResponse] = await Promise.all([api.getAllowedDomains(), api.health()]);
      setAllowedDomains(domainResponse.domains || []); setHealth(healthResponse);
    } catch (error) { setDomainsError(error instanceof Error ? error.message : 'Could not load integration settings.'); }
    finally { setDomainsLoading(false); }
  };

  useEffect(() => {
    if (activeTab === 'audit' && isAdminOrSuper) void loadAuditLogs();
    if (activeTab === 'integrations' && isAdminOrSuper) void loadIntegrations();
  }, [activeTab, isAdminOrSuper]);

  const filteredAuditLogs = useMemo(() => {
    const query = auditQuery.trim().toLowerCase();
    return auditLogs.filter((log) => !query || [log.actorEmail, log.actorRole, log.action, log.details].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [auditLogs, auditQuery]);
  const safeAuditPage = Math.min(auditPage, Math.max(1, Math.ceil(filteredAuditLogs.length / 25)));
  const visibleAuditLogs = filteredAuditLogs.slice((safeAuditPage - 1) * 25, safeAuditPage * 25);

  const superAdminCount = users.filter((u) => u.role === 'super_admin').length;
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const userCount = users.filter((u) => u.role === 'user').length;
  const activeCount = users.filter((u) => u.isActive !== false).length;

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const matchesQ =
        !q ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q);
      const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
      const isAct = u.isActive !== false;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && isAct) ||
        (statusFilter === 'DEACTIVATED' && !isAct);
      return matchesQ && matchesRole && matchesStatus;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const pwStrength = getPasswordStrength(createPassword);
  const myBadge = getRoleBadgeStyle(currentUser.role);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    setSavingProfile(true);
    try {
      await api.updateProfile(profileName.trim());
      onProfileUpdated(profileName.trim());
      setEditingProfile(false);
      onToast('success', 'Profile updated.');
    } catch (err: any) {
      onToast('error', err.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onToast('error', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast('error', 'New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onToast('success', 'Password updated successfully.');
    } catch (err: any) {
      onToast('error', err.message || 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !createEmail.trim().includes('@') || createPassword.length < 8) {
      onToast('error', 'Name, valid email, and password (min 8 chars) are required.');
      return;
    }
    setCreatingUser(true);
    try {
      await api.createUser({
        name: createName.trim(),
        email: createEmail.trim(),
        password: createPassword,
        role: createRole,
      });
      setCreateName('');
      setCreateEmail('');
      setCreatePassword('');
      setCreateRole('user');
      await loadUsers();
      onToast('success', 'User account created.');
    } catch (err: any) {
      onToast('error', err.message || 'Failed to create user.');
    } finally {
      setCreatingUser(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header + Tabs */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '20px 24px 0' }}>
        <div style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#0f172a' }}>Settings &amp; Administration</h2>
          <p style={{ margin: '4px 0 0 0', fontSize: 13, color: '#64748b' }}>Manage your profile, team accounts and security.</p>
        </div>
        <div style={{ display: 'flex', gap: 20, overflowX: 'auto', borderTop: '1px solid #f1f5f9', paddingTop: 2 }}>
          {[
            { id: 'profile', label: 'Profile', icon: <User size={14} />, show: true },
            { id: 'users', label: 'User Management', icon: <Users size={14} />, show: isAdminOrSuper },
            { id: 'security', label: 'Security', icon: <Shield size={14} />, show: true },
            { id: 'audit', label: 'Audit Logs', icon: null, show: isAdminOrSuper },
            { id: 'integrations', label: 'Integrations & Access', icon: null, show: isAdminOrSuper },
          ]
            .filter((t) => t.show)
            .map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '10px 2px',
                    border: 0,
                    borderBottom: active ? '2px solid #0176d3' : '2px solid transparent',
                    background: 'transparent',
                    color: active ? '#0176d3' : '#64748b',
                    fontSize: 13,
                    fontWeight: active ? 700 : 500,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  {t.icon}
                  {t.label}
                </button>
              );
            })}
        </div>
      </div>

      {/* Summary Cards (User Management tab only) */}
      {isAdminOrSuper && activeTab === 'users' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
          {[
            { label: 'Total Super Admins', val: superAdminCount, color: '#7e22ce', bg: '#f3e8ff' },
            { label: 'Total Admins', val: adminCount, color: '#1d4ed8', bg: '#dbeafe' },
            { label: 'Total Users', val: userCount, color: '#15803d', bg: '#dcfce7' },
            { label: 'Active Accounts', val: activeCount, color: '#0f172a', bg: '#f1f5f9' },
          ].map((c) => (
            <div key={c.label} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b' }}>{c.label}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: c.color, marginTop: 6 }}>{c.val}</div>
            </div>
          ))}
        </div>
      )}

      {/* PROFILE TAB */}
      {activeTab === 'profile' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18, alignItems: 'start' }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 24, width: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, paddingBottom: 18, marginBottom: 18, borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 48, height: 48, borderRadius: 999, background: '#eef4ff', color: '#0176d3', display: 'grid', placeItems: 'center', fontSize: 18, fontWeight: 800, flexShrink: 0 }}>
                {(currentUser.name || currentUser.email || 'U').trim().charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>{currentUser.name || '—'}</h3>
                  <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: myBadge.bg, color: myBadge.color }}>{myBadge.label}</span>
                </div>
                <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{currentUser.email}</div>
              </div>
            </div>
            {!editingProfile && (
              <button type="button" className="btn btn-secondary" onClick={() => { setProfileName(currentUser.name || ''); setEditingProfile(true); }}>
                <Edit3 size={13} style={{ marginRight: 5 }} /> Edit Profile
              </button>
            )}
          </div>

          {editingProfile ? (
            <form onSubmit={handleSaveProfile} style={{ maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Full Name</label>
                <input required value={profileName} onChange={(e) => setProfileName(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Email</label>
                  <input disabled value={currentUser.email} style={{ width: '100%', padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, background: '#f8fafc', color: '#64748b' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Role</label>
                  <input disabled value={myBadge.label} style={{ width: '100%', padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, background: '#f8fafc', color: '#64748b' }} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={savingProfile}>{savingProfile ? 'Saving...' : 'Save Changes'}</button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingProfile(false)}>Cancel</button>
              </div>
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 14, marginTop: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>Update Password</span>
                  <a href="/forgot-password" style={{ fontSize: 12, fontWeight: 600, color: '#0176d3', textDecoration: 'none' }}>Forgot password?</a>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input type="password" placeholder="Current Password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                  <input type="password" placeholder="New Password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                  <input type="password" placeholder="Confirm New Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={savingPassword}
                    style={{ alignSelf: 'flex-start' }}
                    onClick={(e) => void handleChangePassword(e as unknown as React.FormEvent)}
                  >
                    {savingPassword ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5 }}>
              {[
                { label: 'Full Name', value: currentUser.name || '—' },
                { label: 'Email', value: currentUser.email },
                { label: 'Role', value: myBadge.label },
                { label: 'Status', value: 'Active', color: '#059669' },
                { label: 'Agent Access', value: 'Digital Client Nurturing, SEO Competitor Intelligence' },
              ].map((row) => (
                <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingBottom: 10, borderBottom: '1px solid #f8fafc' }}>
                  <span style={{ fontSize: 12.5, color: '#64748b' }}>{row.label}</span>
                  <strong style={{ color: row.color || '#0f172a' }}>{row.value}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Quick Actions &amp; Security</h3>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>Jump directly to account security or admin tools.</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('security')} style={{ justifyContent: 'flex-start', textAlign: 'left' }}>
              Change Password →
            </button>
            {isAdminOrSuper && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('users')} style={{ justifyContent: 'flex-start', textAlign: 'left' }}>
                  Manage Team Users →
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('audit')} style={{ justifyContent: 'flex-start', textAlign: 'left' }}>
                  View Audit Logs →
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('integrations')} style={{ justifyContent: 'flex-start', textAlign: 'left' }}>
              Integrations &amp; Access →
            </button>
          </div>
        </div>
        </div>
      )}

      {/* USER MANAGEMENT TAB */}
      {activeTab === 'users' && isAdminOrSuper && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, alignItems: 'start' }}>
          {/* Create User Form */}
          <form onSubmit={handleCreateUser} autoComplete="off" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <UserPlus size={17} color="#2563eb" />
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Create User</h3>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Full Name</label>
              <input required autoComplete="off" placeholder="Enter full name" value={createName} onChange={(e) => setCreateName(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Email Address</label>
              <input required type="email" autoComplete="off" name="new_user_email_field" placeholder="user@snssquare.com" value={createEmail} onChange={(e) => setCreateEmail(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Temporary Password</label>
              <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #cbd5e1', borderRadius: 6, paddingRight: 8 }}>
                <input required type={showCreatePw ? 'text' : 'password'} autoComplete="new-password" name="new_user_pw_field" placeholder="Min 8 characters" value={createPassword} onChange={(e) => setCreatePassword(e.target.value)} style={{ flex: 1, padding: '8px 10px', border: 'none', outline: 'none', fontSize: 13 }} />
                <button type="button" onClick={() => setShowCreatePw((p) => !p)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748b' }}>
                  {showCreatePw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {pwStrength.label && <div style={{ fontSize: 11, color: pwStrength.color, marginTop: 4 }}>{pwStrength.label}</div>}
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Role</label>
              <select value={createRole} onChange={(e) => setCreateRole(e.target.value as Role)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, background: '#fff' }}>
                <option value="user">User</option>
                {currentUser.role === 'super_admin' && <option value="admin">Admin</option>}
                {currentUser.role === 'super_admin' && <option value="super_admin">Super Admin</option>}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={creatingUser}>{creatingUser ? 'Creating...' : 'Create Account'}</button>
          </form>

          {/* Team Accounts Table */}
          <div style={{ gridColumn: 'span 2', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 24, overflowX: 'auto' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Team Accounts ({filteredUsers.length})</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ position: 'relative' }}>
                  <Search size={13} color="#64748b" style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)' }} />
                  <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search name or email" style={{ padding: '6px 10px 6px 28px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 6 }} />
                </div>
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }}>
                  <option value="ALL">All Roles</option>
                  <option value="super_admin">Super Admin</option>
                  <option value="admin">Admin</option>
                  <option value="user">User</option>
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }}>
                  <option value="ALL">All Status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="DEACTIVATED">Deactivated</option>
                </select>
              </div>
            </div>

            {loadingUsers ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>Loading accounts...</p>
            ) : (
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: '8px 0' }}>User</th>
                    <th style={{ padding: '8px 0' }}>Email</th>
                    <th style={{ padding: '8px 0' }}>Role</th>
                    <th style={{ padding: '8px 0' }}>Status</th>
                    <th style={{ padding: '8px 0', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const rb = getRoleBadgeStyle(u.role);
                    const isAct = u.isActive !== false;
                    const canManageTarget = currentUser.role === 'super_admin' || (currentUser.role === 'admin' && u.role === 'user');
                    return (
                      <tr key={u._id || u.email} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '10px 0', fontWeight: 600 }}>{u.name || '—'}</td>
                        <td style={{ padding: '10px 0', color: '#475569' }}>{u.email}</td>
                        <td style={{ padding: '10px 0' }}>
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: rb.bg, color: rb.color }}>{rb.label}</span>
                        </td>
                        <td style={{ padding: '10px 0' }}>
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: isAct ? '#dcfce7' : '#f1f5f9', color: isAct ? '#15803d' : '#64748b' }}>
                            {isAct ? 'Active' : 'Deactivated'}
                          </span>
                          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                            {u.role === 'super_admin' || u.role === 'admin' ? (
                              <span style={{ fontSize: 10.5, color: '#0369a1', background: '#e0f2fe', padding: '1px 6px', borderRadius: 4, fontWeight: 600 }}>
                                All Agents
                              </span>
                            ) : (
                              <>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#334155', cursor: canManageTarget ? 'pointer' : 'default' }}>
                                  <input
                                    type="checkbox"
                                    disabled={!canManageTarget}
                                    checked={u.agentPermissions?.digitalNurturing !== false}
                                    onChange={async (e) => {
                                      try {
                                        await api.updateUser(u._id, {
                                          agentPermissions: {
                                            digitalNurturing: e.target.checked,
                                            competitorIntelligence: u.agentPermissions?.competitorIntelligence === true,
                                          },
                                        });
                                        await loadUsers();
                                        onToast('success', `Updated agent access for ${u.email}.`);
                                      } catch (err: any) {
                                        onToast('error', err.message || 'Failed to update permissions.');
                                      }
                                    }}
                                  />
                                  Nurturing
                                </label>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#334155', cursor: canManageTarget ? 'pointer' : 'default' }}>
                                  <input
                                    type="checkbox"
                                    disabled={!canManageTarget}
                                    checked={u.agentPermissions?.competitorIntelligence === true}
                                    onChange={async (e) => {
                                      try {
                                        await api.updateUser(u._id, {
                                          agentPermissions: {
                                            digitalNurturing: u.agentPermissions?.digitalNurturing !== false,
                                            competitorIntelligence: e.target.checked,
                                          },
                                        });
                                        await loadUsers();
                                        onToast('success', `Updated agent access for ${u.email}.`);
                                      } catch (err: any) {
                                        onToast('error', err.message || 'Failed to update permissions.');
                                      }
                                    }}
                                  />
                                  Competitor Intel
                                </label>
                              </>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '10px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {canManageTarget && (
                            <>
                              <button type="button" className="btn btn-secondary" style={{ padding: '4px 8px', fontSize: 11, marginRight: 6 }} onClick={() => { setEditingUser(u); setEditUserName(u.name || ''); setEditUserRole(u.role); }}>
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 8px', fontSize: 11 }}
                                onClick={async () => {
                                  try {
                                    await api.updateUser(u._id, { isActive: !isAct });
                                    await loadUsers();
                                    onToast('success', `${u.email} ${isAct ? 'deactivated' : 'activated'}.`);
                                  } catch (err: any) {
                                    onToast('error', err.message || 'Action failed.');
                                  }
                                }}
                              >
                                {isAct ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SECURITY TAB */}
      {activeTab === 'security' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <form onSubmit={handleChangePassword} autoComplete="off" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={17} color="#2563eb" />
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Change Password</h3>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Current Password</label>
              <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>New Password</label>
              <input required type="password" autoComplete="new-password" placeholder="Min 8 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Confirm New Password</label>
              <input required type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>{savingPassword ? 'Updating...' : 'Update Password'}</button>
          </form>

          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 24 }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Account Security</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, color: '#475569' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={15} color="#059669" /> Passwords hashed with Node.js <code>scrypt</code></div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={15} color="#059669" /> 3-Level RBAC enforced on every API route</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={15} color="#059669" /> Signed JWT session tokens (12h expiry)</div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'audit' && isAdminOrSuper && (
        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: 18, borderBottom: '1px solid #e2e8f0' }}>
            <div><h3 style={{ margin: 0, fontSize: 16, color: '#0f172a' }}>Audit Logs</h3><p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 12 }}>Records returned by the existing audit-log endpoint.</p></div>
            <div style={{ display: 'flex', gap: 8 }}><input aria-label="Search audit logs" placeholder="Search actor, action, details" value={auditQuery} onChange={(event) => { setAuditQuery(event.target.value); setAuditPage(1); }} style={{ padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 7, fontSize: 12 }} /><button type="button" className="btn btn-secondary" onClick={() => downloadCSV('audit-logs.csv', filteredAuditLogs, ['actorEmail', 'actorRole', 'action', 'details', 'createdAt'])}>Export CSV</button></div>
          </div>
          {auditLoading ? <LoadingState label="Loading audit logs…" /> : auditError ? <div style={{ padding: 16 }}><ErrorState message={auditError} onRetry={() => void loadAuditLogs()} /></div> : filteredAuditLogs.length === 0 ? <EmptyState title="No audit logs found" detail="No returned records match this search." /> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 700, borderCollapse: 'collapse', fontSize: 12.5 }}><thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['Actor', 'Role', 'Action', 'Details', 'Timestamp'].map((label) => <th key={label} style={{ padding: 11 }}>{label}</th>)}</tr></thead><tbody>{visibleAuditLogs.map((log, index) => <tr key={log._id || index} style={{ borderTop: '1px solid #edf2f7' }}><td style={{ padding: 11 }}>{log.actorEmail ?? '—'}</td><td style={{ padding: 11 }}>{log.actorRole ?? '—'}</td><td style={{ padding: 11 }}>{log.action ?? '—'}</td><td style={{ padding: 11, maxWidth: 480, overflowWrap: 'anywhere' }}>{log.details ?? '—'}</td><td style={{ padding: 11, whiteSpace: 'nowrap' }}>{log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}</td></tr>)}</tbody></table></div>}
          {!auditLoading && !auditError && <Pagination page={safeAuditPage} total={filteredAuditLogs.length} onPageChange={setAuditPage} />}
        </section>
      )}

      {activeTab === 'integrations' && isAdminOrSuper && (
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
          <div style={{ padding: 20, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, color: '#0f172a' }}>Allowed Domains</h3><p style={{ margin: '0 0 14px', color: '#64748b', fontSize: 12 }}>Domain allowlist from the existing server settings.</p>
            {domainsLoading ? <LoadingState label="Loading domains…" /> : domainsError ? <ErrorState message={domainsError} onRetry={() => void loadIntegrations()} /> : <>
              <div style={{ display: 'flex', gap: 8 }}><input aria-label="Add allowed domain" placeholder="example.com" value={domainDraft} onChange={(event) => setDomainDraft(event.target.value)} style={{ flex: 1, minWidth: 0, padding: 9, border: '1px solid #cbd5e1', borderRadius: 7 }} /><button type="button" className="btn btn-secondary" onClick={() => { const domain = domainDraft.trim().toLowerCase(); if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) { onToast('error', 'Enter a valid domain name.'); return; } if (allowedDomains.includes(domain)) { onToast('error', 'That domain is already listed.'); return; } setAllowedDomains((previous) => [...previous, domain]); setDomainDraft(''); }}>Add</button></div>
              <div style={{ display: 'grid', gap: 7, marginTop: 14 }}>{allowedDomains.map((domain) => <div key={domain} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', border: '1px solid #edf2f7', borderRadius: 7, color: '#334155', fontSize: 12.5 }}><span>{domain}</span><button type="button" aria-label={`Remove ${domain}`} onClick={() => setAllowedDomains((previous) => previous.filter((item) => item !== domain))} style={{ border: 0, background: 'transparent', color: '#b91c1c', cursor: 'pointer' }}>Remove</button></div>)}</div>
              <button type="button" className="btn btn-primary" disabled={domainsSaving} onClick={async () => { if (!window.confirm('Save this allowed-domain list to server settings?')) return; setDomainsSaving(true); try { const result = await api.updateAllowedDomains(allowedDomains); setAllowedDomains(result.domains || []); onToast('success', 'Allowed domains saved.'); } catch (error) { onToast('error', error instanceof Error ? error.message : 'Could not save allowed domains.'); } finally { setDomainsSaving(false); } }} style={{ marginTop: 14 }}>{domainsSaving ? 'Saving…' : 'Save allowed domains'}</button>
            </>}
          </div>
          <div style={{ padding: 20, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14 }}><h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0f172a' }}>API Health</h3>{domainsLoading ? <LoadingState label="Checking API health…" /> : domainsError ? <ErrorState message={domainsError} onRetry={() => void loadIntegrations()} /> : <div style={{ display: 'grid', gap: 10, color: '#475569', fontSize: 13 }}>{health?.service !== undefined && <div><strong>Service:</strong> {health.service}</div>}{health?.version !== undefined && <div><strong>Version:</strong> {health.version}</div>}{health?.mongodbConnected !== undefined && <div><strong>MongoDB:</strong> {health.mongodbConnected ? 'Connected' : 'Not connected'}</div>}{!health && <div>Health information is unavailable.</div>}</div>}</div>
        </section>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.updateUser(editingUser._id, { name: editUserName.trim(), role: editUserRole });
                setEditingUser(null);
                await loadUsers();
                onToast('success', 'User updated.');
              } catch (err: any) {
                onToast('error', err.message || 'Failed to update user.');
              }
            }}
            style={{ background: '#fff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 400 }}
          >
            <h3 style={{ margin: '0 0 12px 0', fontSize: 16, fontWeight: 700 }}>Edit User ({editingUser.email})</h3>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Full Name</label>
            <input required value={editUserName} onChange={(e) => setEditUserName(e.target.value)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 10 }} />
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Role</label>
            <select value={editUserRole} onChange={(e) => setEditUserRole(e.target.value as Role)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, marginBottom: 16, background: '#fff' }}>
              <option value="user">User</option>
              {currentUser.role === 'super_admin' && <option value="admin">Admin</option>}
              {currentUser.role === 'super_admin' && <option value="super_admin">Super Admin</option>}
            </select>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
