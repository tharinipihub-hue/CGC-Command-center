'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FolderPlus,
  FolderOpen,
  ArrowLeft,
  Eye,
  Sparkles,
  FolderInput,
  Pencil,
  Trash2,
  Search,
  LayoutGrid,
  List,
  MoreHorizontal,
  Sparkles as SparkleIcon,
  Landmark,
  HeartPulse,
  Gift,
  Mail,
} from 'lucide-react';
import { api, QueueJob } from '@/lib/api';

interface FolderItem {
  _id: string;
  name: string;
  templateCount: number;
  createdAt?: string;
  updatedAt?: string;
}

interface TemplateItem {
  _id: string;
  name: string;
  folderId: string;
  campaignType: 'newsletter' | 'occasion';
  subject: string;
  headline: string;
  hero_body_1: string;
  hero_body_2: string;
  htmlEmail?: string;
  sourceStatus: 'DRAFT' | 'SENT';
  createdAt?: string;
}

interface TemplatesPageProps {
  canWrite: boolean;
  onToast: (type: 'success' | 'error', text: string) => void;
  onUseTemplate: (draftJob: QueueJob) => void;
}

type FolderColorKey = 'purple' | 'blue' | 'red' | 'green' | 'amber' | 'slate';
type FolderIconKey = 'folder' | 'ai' | 'bank' | 'health' | 'gift' | 'mail';

const FOLDER_PALETTES: Record<FolderColorKey, { bg: string; tab: string; border: string; text: string; iconBg: string }> = {
  purple: { bg: '#faf5ff', tab: '#e9d5ff', border: '#d8b4fe', text: '#6b21a8', iconBg: '#f3e8ff' },
  blue: { bg: '#eff6ff', tab: '#bfdbfe', border: '#93c5fd', text: '#1d4ed8', iconBg: '#dbeafe' },
  red: { bg: '#fef2f2', tab: '#fecaca', border: '#fca5a5', text: '#b91c1c', iconBg: '#fee2e2' },
  green: { bg: '#ecfdf5', tab: '#a7f3d0', border: '#6ee7b7', text: '#047857', iconBg: '#d1fae5' },
  amber: { bg: '#fffbeb', tab: '#fde68a', border: '#fcd34d', text: '#b45309', iconBg: '#fef3c7' },
  slate: { bg: '#f8fafc', tab: '#e2e8f0', border: '#cbd5e1', text: '#334155', iconBg: '#f1f5f9' },
};

function defaultFolderStyle(name: string): { color: FolderColorKey; icon: FolderIconKey } {
  const n = name.toLowerCase();
  if (/ai|agent|ml|tech/.test(n)) return { color: 'purple', icon: 'ai' };
  if (/bank|bfsi|fin/.test(n)) return { color: 'blue', icon: 'bank' };
  if (/christ|fest|holi|diwali|new year/.test(n)) return { color: 'red', icon: 'gift' };
  if (/health|med|care/.test(n)) return { color: 'green', icon: 'health' };
  return { color: 'blue', icon: 'folder' };
}

function renderFolderIcon(icon: FolderIconKey, color: string) {
  const props = { size: 17, color };
  if (icon === 'ai') return <SparkleIcon {...props} />;
  if (icon === 'bank') return <Landmark {...props} />;
  if (icon === 'health') return <HeartPulse {...props} />;
  if (icon === 'gift') return <Gift {...props} />;
  if (icon === 'mail') return <Mail {...props} />;
  return <FolderOpen {...props} />;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Recently updated';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Updated just now';
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `Updated ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export default function TemplatesPage({ canWrite, onToast, onUseTemplate }: TemplatesPageProps) {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [allTemplates, setAllTemplates] = useState<TemplateItem[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<FolderItem | null>(null);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [folderSearch, setFolderSearch] = useState('');
  const [folderSort, setFolderSort] = useState<'recent' | 'name' | 'count'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [hoveredFolderId, setHoveredFolderId] = useState<string | null>(null);
  const [openFolderMenuId, setOpenFolderMenuId] = useState<string | null>(null);
  const [openTplMenuId, setOpenTplMenuId] = useState<string | null>(null);

  const [folderPrefs, setFolderPrefs] = useState<Record<string, { color: FolderColorKey; icon: FolderIconKey }>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      return JSON.parse(window.localStorage.getItem('sns_folder_prefs') || '{}');
    } catch {
      return {};
    }
  });

  const saveFolderPref = (id: string, pref: { color: FolderColorKey; icon: FolderIconKey }) => {
    setFolderPrefs((prev) => {
      const next = { ...prev, [id]: pref };
      if (typeof window !== 'undefined') window.localStorage.setItem('sns_folder_prefs', JSON.stringify(next));
      return next;
    });
  };

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'newsletter' | 'occasion'>('all');

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState<FolderColorKey>('blue');
  const [newFolderIcon, setNewFolderIcon] = useState<FolderIconKey>('folder');

  const [renameFolderTarget, setRenameFolderTarget] = useState<FolderItem | null>(null);
  const [renameFolderName, setRenameFolderName] = useState('');
  const [renameFolderColor, setRenameFolderColor] = useState<FolderColorKey>('blue');
  const [renameFolderIcon, setRenameFolderIcon] = useState<FolderIconKey>('folder');

  const [previewTpl, setPreviewTpl] = useState<TemplateItem | null>(null);
  const [renameTplTarget, setRenameTplTarget] = useState<TemplateItem | null>(null);
  const [renameTplName, setRenameTplName] = useState('');
  const [moveTplTarget, setMoveTplTarget] = useState<TemplateItem | null>(null);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadFolders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [fRes, tRes] = await Promise.all([api.getTemplateFolders(), api.getSavedTemplates()]);
      setFolders(fRes.folders || []);
      setAllTemplates(tRes.templates || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load template folders.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTemplates = useCallback(async (folderId: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getSavedTemplates({ folderId, search: search.trim() || undefined, type: typeFilter });
      setTemplates(res.templates || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load templates.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter]);

  useEffect(() => {
    if (selectedFolder) {
      void loadTemplates(selectedFolder._id);
    } else {
      void loadFolders();
    }
  }, [selectedFolder, loadFolders, loadTemplates]);

  const visibleFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    const filtered = q ? folders.filter((f) => f.name.toLowerCase().includes(q)) : [...folders];
    return filtered.sort((a, b) => {
      if (folderSort === 'name') return a.name.localeCompare(b.name);
      if (folderSort === 'count') return b.templateCount - a.templateCount;
      return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
    });
  }, [folders, folderSearch, folderSort]);

  const totalTemplateCount = useMemo(
    () => folders.reduce((sum, f) => sum + (f.templateCount || 0), 0),
    [folders]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <section style={{ padding: '22px 24px', borderRadius: 16, border: '1px solid #e2e8f0', background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', color: '#2563eb', textTransform: 'uppercase' }}>
            Digital Client Nurturing
          </div>
          <h1 style={{ margin: '4px 0 0', fontSize: 28, fontWeight: 750, color: '#0f172a', letterSpacing: '-.025em' }}>
            {selectedFolder ? selectedFolder.name : 'Templates'}
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: '#64748b' }}>
            {selectedFolder
              ? 'Reusable campaign templates saved from Drafts and Campaign Reports.'
              : 'Organize reusable email templates into folders by industry or campaign type.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {selectedFolder ? (
            <button type="button" className="btn btn-secondary" onClick={() => { setSelectedFolder(null); setSearch(''); setTypeFilter('all'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ArrowLeft size={15} /> Back to Folders
            </button>
          ) : (
            canWrite && (
              <button type="button" className="btn btn-primary" onClick={() => { setNewFolderName(''); setNewFolderColor('blue'); setNewFolderIcon('folder'); setNewFolderOpen(true); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <FolderPlus size={16} /> New Folder
              </button>
            )
          )}
        </div>
      </section>

      {error && (
        <div style={{ padding: 14, borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 13 }}>
          {error}
        </div>
      )}

      {!selectedFolder ? (
        <>
          {/* Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '12px 16px', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1 }}>
              <div style={{ position: 'relative', minWidth: 210 }}>
                <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  aria-label="Search folders"
                  value={folderSearch}
                  onChange={(e) => setFolderSearch(e.target.value)}
                  placeholder="Search folders…"
                  style={{ width: '100%', boxSizing: 'border-box', height: 36, padding: '0 10px 0 30px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5 }}
                />
              </div>
              <select
                aria-label="Sort folders"
                value={folderSort}
                onChange={(e) => setFolderSort(e.target.value as 'recent' | 'name' | 'count')}
                style={{ height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5, background: '#fff' }}
              >
                <option value="recent">Recently updated</option>
                <option value="name">Name</option>
                <option value="count">Most templates</option>
              </select>
              <span style={{ fontSize: 12.5, color: '#64748b', fontWeight: 500 }}>
                {folders.length} {folders.length === 1 ? 'folder' : 'folders'} · {totalTemplateCount} {totalTemplateCount === 1 ? 'template' : 'templates'}
              </span>
            </div>
            <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: 4, borderRadius: 10, gap: 4, border: '1px solid #e2e8f0' }}>
              <button type="button" aria-label="Grid view" onClick={() => setViewMode('grid')} style={{ width: 36, height: 32, border: 0, borderRadius: 7, background: viewMode === 'grid' ? '#fff' : 'transparent', color: viewMode === 'grid' ? '#2563eb' : '#64748b', boxShadow: viewMode === 'grid' ? '0 1px 3px rgba(15,23,42,0.12)' : 'none', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
                <LayoutGrid size={16} />
              </button>
              <button type="button" aria-label="List view" onClick={() => setViewMode('list')} style={{ width: 36, height: 32, border: 0, borderRadius: 7, background: viewMode === 'list' ? '#fff' : 'transparent', color: viewMode === 'list' ? '#2563eb' : '#64748b', boxShadow: viewMode === 'list' ? '0 1px 3px rgba(15,23,42,0.12)' : 'none', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
                <List size={16} />
              </button>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#64748b', background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0' }}>
              Loading template folders…
            </div>
          ) : viewMode === 'list' ? (
            <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              {visibleFolders.map((folder) => {
                const pref = folderPrefs[folder._id] || defaultFolderStyle(folder.name);
                const pal = FOLDER_PALETTES[pref.color] || FOLDER_PALETTES.blue;
                return (
                  <div
                    key={folder._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedFolder(folder)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedFolder(folder); } }}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ width: 36, height: 36, borderRadius: 9, background: pal.iconBg, display: 'grid', placeItems: 'center' }}>
                        {renderFolderIcon(pref.icon, pal.text)}
                      </span>
                      <div>
                        <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a' }}>{folder.name}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>
                          {folder.templateCount} {folder.templateCount === 1 ? 'template' : 'templates'} · {formatRelativeTime(folder.updatedAt || folder.createdAt)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
              {visibleFolders.map((folder) => {
                const pref = folderPrefs[folder._id] || defaultFolderStyle(folder.name);
                const pal = FOLDER_PALETTES[pref.color] || FOLDER_PALETTES.blue;
                const isHovered = hoveredFolderId === folder._id;
                const folderTpls = allTemplates.filter((t) => String(t.folderId) === String(folder._id)).slice(0, 3);
                return (
                  <div
                    key={folder._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedFolder(folder)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedFolder(folder); } }}
                    onMouseEnter={() => setHoveredFolderId(folder._id)}
                    onMouseLeave={() => setHoveredFolderId((prev) => (prev === folder._id ? null : prev))}
                    style={{ position: 'relative', cursor: 'pointer', transition: 'transform 150ms ease', transform: isHovered ? 'translateY(-2px)' : 'none', outline: 'none' }}
                  >
                    {/* Folder Tab */}
                    <div style={{ width: 88, height: 12, background: pal.tab, borderTopLeftRadius: 8, borderTopRightRadius: 8, marginLeft: 10 }} />
                    {/* Folder Body */}
                    <div style={{ padding: 16, borderRadius: 14, borderTopLeftRadius: 4, background: pal.bg, border: `1.5px solid ${isHovered ? pal.text : pal.border}`, boxShadow: isHovered ? '0 8px 20px rgba(15,23,42,.08)' : '0 2px 6px rgba(15,23,42,.03)', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 160, justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ width: 36, height: 36, borderRadius: 10, background: pal.iconBg, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                            {renderFolderIcon(pref.icon, pal.text)}
                          </span>
                          <div>
                            <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>{folder.name}</div>
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              {folder.templateCount} {folder.templateCount === 1 ? 'template' : 'templates'}
                            </div>
                          </div>
                        </div>
                        {canWrite && (
                          <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              aria-label={`Folder actions for ${folder.name}`}
                              onClick={() => setOpenFolderMenuId((prev) => (prev === folder._id ? null : folder._id))}
                              style={{ border: 0, background: 'transparent', padding: 4, borderRadius: 6, cursor: 'pointer', color: '#475569', display: 'grid', placeItems: 'center' }}
                            >
                              <MoreHorizontal size={16} />
                            </button>
                            {openFolderMenuId === folder._id && (
                              <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, minWidth: 130, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, boxShadow: '0 10px 25px rgba(15,23,42,0.12)', zIndex: 30, padding: 4, display: 'flex', flexDirection: 'column' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenFolderMenuId(null);
                                    setRenameFolderTarget(folder);
                                    setRenameFolderName(folder.name);
                                    setRenameFolderColor(pref.color);
                                    setRenameFolderIcon(pref.icon);
                                  }}
                                  style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a' }}
                                >
                                  Rename / Style
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === folder._id}
                                  onClick={async () => {
                                    setOpenFolderMenuId(null);
                                    if (folder.templateCount > 0) {
                                      onToast('error', 'Cannot delete a folder that still has templates.');
                                      return;
                                    }
                                    if (!window.confirm(`Delete folder "${folder.name}"?`)) return;
                                    setBusyId(folder._id);
                                    try {
                                      await api.deleteTemplateFolder(folder._id);
                                      await loadFolders();
                                      onToast('success', `Deleted folder "${folder.name}".`);
                                    } catch (err: any) {
                                      onToast('error', err?.message || 'Failed to delete folder.');
                                    } finally {
                                      setBusyId(null);
                                    }
                                  }}
                                  style={{ textAlign: 'left', padding: '7px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#dc2626' }}
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Mini Previews */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                        {folderTpls.length === 0 ? (
                          <div style={{ gridColumn: '1 / -1', fontSize: 12, color: '#94a3b8', fontStyle: 'italic' }}>No templates yet</div>
                        ) : (
                          folderTpls.map((t) => (
                            <div key={t._id} title={t.name} style={{ height: 48, borderRadius: 6, border: '1px solid #e2e8f0', background: '#fff', overflow: 'hidden', position: 'relative' }}>
                              {t.htmlEmail ? (
                                <iframe
                                  title={t.name}
                                  sandbox=""
                                  srcDoc={t.htmlEmail}
                                  style={{ width: '400%', height: 192, border: 0, transform: 'scale(0.25)', transformOrigin: 'top left', pointerEvents: 'none' }}
                                />
                              ) : (
                                <div style={{ padding: 4, fontSize: 8.5, color: '#475569', lineHeight: 1.25, overflow: 'hidden' }}>
                                  {t.name}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>

                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {formatRelativeTime(folder.updatedAt || folder.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Dashed + New Folder Card */}
              {canWrite && (
                <button
                  type="button"
                  onClick={() => { setNewFolderName(''); setNewFolderColor('blue'); setNewFolderIcon('folder'); setNewFolderOpen(true); }}
                  style={{ width: '100%', marginTop: 12, height: 'calc(100% - 12px)', minHeight: 160, borderRadius: 14, border: '2px dashed #cbd5e1', background: '#f8fafc', color: '#475569', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13.5, fontWeight: 650, textAlign: 'center' }}
                >
                  <FolderPlus size={22} color="#2563eb" />
                  <span>New Folder</span>
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        /* Inside Folder: Card Grid */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ padding: '12px 16px', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ position: 'relative', minWidth: 230 }}>
              <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search templates…"
                style={{ width: '100%', boxSizing: 'border-box', height: 36, padding: '0 10px 0 30px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5 }}
              />
            </div>
            <select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'newsletter' | 'occasion')}
              style={{ height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5, background: '#fff' }}
            >
              <option value="all">All types</option>
              <option value="newsletter">Newsletter</option>
              <option value="occasion">Occasion</option>
            </select>
          </div>

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#64748b', background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0' }}>Loading templates…</div>
          ) : templates.length === 0 ? (
            <div style={{ padding: 44, textAlign: 'center', color: '#64748b', fontSize: 13, background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0' }}>
              No templates in this folder yet. Use <strong>Save as Template</strong> on any row in Drafts or Campaign Reports.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 16 }}>
              {templates.map((tpl) => (
                <div key={tpl._id} style={{ borderRadius: 14, border: '1px solid #e2e8f0', background: '#fff', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 2px 6px rgba(15,23,42,.03)' }}>
                  {/* Email Thumbnail */}
                  <div style={{ height: 150, background: '#f8fafc', borderBottom: '1px solid #edf2f7', overflow: 'hidden', position: 'relative' }}>
                    {tpl.htmlEmail ? (
                      <iframe
                        title={tpl.name}
                        sandbox=""
                        srcDoc={tpl.htmlEmail}
                        style={{ width: '200%', height: 300, border: 0, transform: 'scale(0.5)', transformOrigin: 'top left', pointerEvents: 'none' }}
                      />
                    ) : (
                      <div style={{ padding: 14, fontSize: 12, color: '#475569' }}>
                        <strong>{tpl.headline || tpl.subject}</strong>
                        <p style={{ margin: '6px 0 0', color: '#64748b' }}>{tpl.hero_body_1 || 'Saved email template'}</p>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, flex: 1, justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 650, background: '#eff6ff', color: '#1d4ed8', textTransform: 'capitalize' }}>
                            {tpl.campaignType}
                          </span>
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 650, background: tpl.sourceStatus === 'SENT' ? '#ecfdf5' : '#f5f3ff', color: tpl.sourceStatus === 'SENT' ? '#047857' : '#6d28d9' }}>
                            {tpl.sourceStatus === 'SENT' ? 'Sent' : 'Draft'}
                          </span>
                        </div>
                        {canWrite && (
                          <div style={{ position: 'relative' }}>
                            <button
                              type="button"
                              aria-label="Template actions"
                              onClick={() => setOpenTplMenuId((prev) => (prev === tpl._id ? null : tpl._id))}
                              style={{ border: 0, background: 'transparent', padding: 4, borderRadius: 6, cursor: 'pointer', color: '#64748b' }}
                            >
                              <MoreHorizontal size={15} />
                            </button>
                            {openTplMenuId === tpl._id && (
                              <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: 2, minWidth: 120, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, boxShadow: '0 10px 25px rgba(15,23,42,0.12)', zIndex: 30, padding: 4, display: 'flex', flexDirection: 'column' }}>
                                <button type="button" onClick={() => { setOpenTplMenuId(null); setMoveTplTarget(tpl); setMoveTargetFolderId(tpl.folderId); }} style={{ textAlign: 'left', padding: '6px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <FolderInput size={12} /> Move
                                </button>
                                <button type="button" onClick={() => { setOpenTplMenuId(null); setRenameTplTarget(tpl); setRenameTplName(tpl.name); }} style={{ textAlign: 'left', padding: '6px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <Pencil size={12} /> Rename
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setOpenTplMenuId(null);
                                    if (!window.confirm(`Delete template "${tpl.name}"?`)) return;
                                    setBusyId(tpl._id);
                                    try {
                                      await api.deleteSavedTemplate(tpl._id);
                                      await loadTemplates(selectedFolder._id);
                                      onToast('success', 'Template deleted.');
                                    } catch (err: any) {
                                      onToast('error', err?.message || 'Failed to delete template.');
                                    } finally {
                                      setBusyId(null);
                                    }
                                  }}
                                  style={{ textAlign: 'left', padding: '6px 10px', fontSize: 12.5, border: 0, background: 'transparent', borderRadius: 6, cursor: 'pointer', color: '#dc2626', display: 'flex', alignItems: 'center', gap: 6 }}
                                >
                                  <Trash2 size={12} /> Delete
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', lineHeight: 1.35 }}>{tpl.name}</div>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
                        {tpl.createdAt ? new Date(tpl.createdAt).toLocaleDateString() : '—'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, paddingTop: 8, borderTop: '1px solid #f1f5f9' }}>
                      <button type="button" onClick={() => setPreviewTpl(tpl)} style={{ flex: 1, padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#334155', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                        <Eye size={13} /> Preview
                      </button>
                      {canWrite && (
                        <button
                          type="button"
                          disabled={busyId === tpl._id}
                          onClick={async () => {
                            setBusyId(tpl._id);
                            try {
                              const res = await api.useSavedTemplate(tpl._id);
                              onToast('success', 'Created new editable draft from template.');
                              onUseTemplate(res.job);
                            } catch (err: any) {
                              onToast('error', err?.message || 'Failed to use template.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          style={{ flex: 1, padding: '7px 10px', border: 0, borderRadius: 8, background: '#2563eb', color: '#fff', fontSize: 12.5, fontWeight: 650, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                        >
                          <Sparkles size={13} /> Use Template
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Folder Modal */}
      {newFolderOpen && (
        <div role="presentation" onClick={() => setNewFolderOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newFolderName.trim()) return;
              try {
                const res = await api.createTemplateFolder(newFolderName.trim());
                saveFolderPref(res.folder._id, { color: newFolderColor, icon: newFolderIcon });
                setNewFolderOpen(false);
                await loadFolders();
                onToast('success', `Created folder "${newFolderName.trim()}".`);
              } catch (err: any) {
                onToast('error', err?.message || 'Failed to create folder.');
              }
            }}
            style={{ width: 'min(100%, 420px)', padding: 22, borderRadius: 14, background: '#fff' }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>Create Template Folder</h3>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Folder Name</label>
            <input autoFocus required value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="e.g. Healthcare, BFSI, AI" style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 12 }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Colour</label>
                <select value={newFolderColor} onChange={(e) => setNewFolderColor(e.target.value as FolderColorKey)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5, background: '#fff' }}>
                  <option value="blue">Blue</option>
                  <option value="purple">Purple</option>
                  <option value="red">Red</option>
                  <option value="green">Green</option>
                  <option value="amber">Amber</option>
                  <option value="slate">Slate</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Icon</label>
                <select value={newFolderIcon} onChange={(e) => setNewFolderIcon(e.target.value as FolderIconKey)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5, background: '#fff' }}>
                  <option value="folder">Folder</option>
                  <option value="ai">AI / Tech</option>
                  <option value="bank">Banking</option>
                  <option value="health">Healthcare</option>
                  <option value="gift">Festival / Gift</option>
                  <option value="mail">Newsletter</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setNewFolderOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Create</button>
            </div>
          </form>
        </div>
      )}

      {/* Rename / Style Folder Modal */}
      {renameFolderTarget && (
        <div role="presentation" onClick={() => setRenameFolderTarget(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renameFolderName.trim()) return;
              try {
                await api.renameTemplateFolder(renameFolderTarget._id, renameFolderName.trim());
                saveFolderPref(renameFolderTarget._id, { color: renameFolderColor, icon: renameFolderIcon });
                setRenameFolderTarget(null);
                await loadFolders();
                onToast('success', 'Folder updated.');
              } catch (err: any) {
                onToast('error', err?.message || 'Failed to update folder.');
              }
            }}
            style={{ width: 'min(100%, 420px)', padding: 22, borderRadius: 14, background: '#fff' }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>Rename &amp; Style Folder</h3>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Folder Name</label>
            <input autoFocus required value={renameFolderName} onChange={(e) => setRenameFolderName(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 12 }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Colour</label>
                <select value={renameFolderColor} onChange={(e) => setRenameFolderColor(e.target.value as FolderColorKey)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5, background: '#fff' }}>
                  <option value="blue">Blue</option>
                  <option value="purple">Purple</option>
                  <option value="red">Red</option>
                  <option value="green">Green</option>
                  <option value="amber">Amber</option>
                  <option value="slate">Slate</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Icon</label>
                <select value={renameFolderIcon} onChange={(e) => setRenameFolderIcon(e.target.value as FolderIconKey)} style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12.5, background: '#fff' }}>
                  <option value="folder">Folder</option>
                  <option value="ai">AI / Tech</option>
                  <option value="bank">Banking</option>
                  <option value="health">Healthcare</option>
                  <option value="gift">Festival / Gift</option>
                  <option value="mail">Newsletter</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setRenameFolderTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Template Modal */}
      {renameTplTarget && (
        <div role="presentation" onClick={() => setRenameTplTarget(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renameTplName.trim() || !selectedFolder) return;
              try {
                await api.updateSavedTemplate(renameTplTarget._id, { name: renameTplName.trim() });
                setRenameTplTarget(null);
                await loadTemplates(selectedFolder._id);
                onToast('success', 'Template renamed.');
              } catch (err: any) {
                onToast('error', err?.message || 'Failed to rename template.');
              }
            }}
            style={{ width: 'min(100%, 400px)', padding: 22, borderRadius: 14, background: '#fff' }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>Rename Template</h3>
            <input autoFocus required value={renameTplName} onChange={(e) => setRenameTplName(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 14 }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setRenameTplTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Move Template Modal */}
      {moveTplTarget && (
        <div role="presentation" onClick={() => setMoveTplTarget(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!moveTargetFolderId || !selectedFolder) return;
              try {
                await api.updateSavedTemplate(moveTplTarget._id, { folderId: moveTargetFolderId });
                setMoveTplTarget(null);
                await loadTemplates(selectedFolder._id);
                onToast('success', 'Template moved.');
              } catch (err: any) {
                onToast('error', err?.message || 'Failed to move template.');
              }
            }}
            style={{ width: 'min(100%, 400px)', padding: 22, borderRadius: 14, background: '#fff' }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>Move Template</h3>
            <select value={moveTargetFolderId} onChange={(e) => setMoveTargetFolderId(e.target.value)} style={{ width: '100%', padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, marginBottom: 14, background: '#fff' }}>
              {folders.map((f) => <option key={f._id} value={f._id}>{f.name}</option>)}
            </select>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setMoveTplTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Move</button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Template Modal */}
      {previewTpl && (
        <div role="presentation" onClick={() => setPreviewTpl(null)} style={{ position: 'fixed', inset: 0, zIndex: 1050, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15,23,42,.45)' }}>
          <section onClick={(e) => e.stopPropagation()} style={{ width: 'min(100%, 680px)', maxHeight: '90vh', overflowY: 'auto', padding: 22, borderRadius: 14, background: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{previewTpl.name}</h3>
              <button type="button" onClick={() => setPreviewTpl(null)} style={{ border: 0, background: 'transparent', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>×</button>
            </div>
            <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 12 }}>
              <strong>Subject:</strong> {previewTpl.subject}
            </div>
            {previewTpl.htmlEmail ? (
              <iframe title={previewTpl.name} sandbox="" srcDoc={previewTpl.htmlEmail} style={{ width: '100%', height: 420, border: '1px solid #e2e8f0', borderRadius: 8 }} />
            ) : (
              <div style={{ padding: 16, borderRadius: 8, background: '#f8fafc', fontSize: 13, color: '#334155', lineHeight: 1.6 }}>
                <p style={{ marginTop: 0 }}><strong>{previewTpl.headline || (previewTpl as any).generatedContent?.headline || previewTpl.subject}</strong></p>
                {(previewTpl.hero_body_1 || (previewTpl as any).generatedContent?.hero_body_1) && (
                  <p>{previewTpl.hero_body_1 || (previewTpl as any).generatedContent?.hero_body_1}</p>
                )}
                {(previewTpl.hero_body_2 || (previewTpl as any).generatedContent?.hero_body_2) && (
                  <p>{previewTpl.hero_body_2 || (previewTpl as any).generatedContent?.hero_body_2}</p>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
