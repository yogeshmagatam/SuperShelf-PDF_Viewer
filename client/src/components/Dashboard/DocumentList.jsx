import React, { useState } from 'react';
import {
  FileText,
  Lock,
  Globe,
  Eye,
  Users,
  BarChart2,
  Settings,
  Code2,
  Trash2,
  ExternalLink,
  Shield,
  Search,
  Plus
} from 'lucide-react';
import { deleteDocument } from '../../lib/api';

export default function DocumentList({
  documents,
  user = null,
  onSelectDocument,
  onOpenViewer,
  onOpenSettings,
  onOpenAnalytics,
  onOpenDeveloperHub,
  onOpenUpload,
  onDocumentDeleted
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all, public, private

  const filteredDocs = documents.filter(doc => {
    const matchesSearch = doc.title.toLowerCase().includes(search.toLowerCase()) || doc.id.toLowerCase().includes(search.toLowerCase());
    if (filter === 'public') return matchesSearch && doc.isPublic;
    if (filter === 'private') return matchesSearch && !doc.isPublic;
    return matchesSearch;
  });

  const handleDelete = async (id, title) => {
    if (window.confirm(`Are you sure you want to delete "${title}"? This cannot be undone.`)) {
      try {
        await deleteDocument(id);
        onDocumentDeleted(id);
      } catch (err) {
        alert(err.message || 'Failed to delete');
      }
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Hosted Documents</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage your secure cloud documents, viewer tokens, and lead gates
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search documents..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 w-44 sm:w-56"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filter === 'all' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('private')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filter === 'private' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Private
            </button>
            <button
              onClick={() => setFilter('public')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filter === 'public' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Public
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Documents */}
      {filteredDocs.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-950/40">
          <FileText className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-white">No documents found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {search ? 'Try adjusting your search criteria.' : 'Upload your first PDF document to experience SuperShelf hosted streaming.'}
          </p>
          <button
            onClick={onOpenUpload}
            className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-indigo-600/30"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDocs.map((doc) => {
            const hasLeadGate = doc.settings?.leadGate?.enabled;
            const hasWatermark = doc.settings?.watermark?.enabled;

            return (
              <div
                key={doc.id}
                className="glass-panel glass-panel-hover rounded-2xl p-5 flex flex-col justify-between border border-slate-800/80 shadow-xl relative overflow-hidden group"
              >
                {/* Top badges */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                        doc.isPublic
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'
                      }`}
                    >
                      {doc.isPublic ? (
                        <>
                          <Globe className="w-3 h-3" />
                          <span>Public Document</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>Private (Token Required)</span>
                        </>
                      )}
                    </span>

                    <span className="text-[10px] font-mono text-slate-500 uppercase">
                      {doc.numPages} {doc.numPages === 1 ? 'Page' : 'Pages'}
                    </span>
                  </div>

                  {/* Title & Document ID */}
                  <h3
                    className="font-bold text-white text-base leading-snug line-clamp-2 cursor-pointer group-hover:text-indigo-300 transition"
                    onClick={() => onOpenViewer(doc)}
                    title={doc.title}
                  >
                    {doc.title}
                  </h3>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    ID: {doc.id}
                  </div>

                  {/* Feature Tags */}
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {hasLeadGate && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-medium">
                        Lead Gate ({doc.settings.leadGate.gateType === 'upfront' ? 'Upfront' : `Page ${doc.settings.leadGate.pagesBeforeGate}+`})
                      </span>
                    )}
                    {hasWatermark && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 font-medium">
                        Watermark
                      </span>
                    )}
                    {!doc.settings?.allowDownload ? (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-red-500/10 text-red-300 border border-red-500/20 font-medium">
                        Download Blocked
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-medium">
                        Download Allowed
                      </span>
                    )}
                    {doc.settings?.restrictScreenCapture && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-medium">
                        Anti-Capture DRM
                      </span>
                    )}
                    {doc.settings?.allowedDomains && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-medium truncate max-w-[130px]" title={`Allowed domain: ${doc.settings.allowedDomains}`}>
                        {doc.settings.allowedDomains}
                      </span>
                    )}
                  </div>
                </div>

                {/* Engagement Stats Banner */}
                <div className="my-4 py-2.5 px-3 rounded-xl bg-slate-950/60 border border-slate-800/80 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-xs font-bold text-white flex items-center justify-center gap-1">
                      <Eye className="w-3 h-3 text-indigo-400" />
                      <span>{doc.viewCount || 0}</span>
                    </div>
                    <span className="text-[10px] text-slate-500 uppercase">Views</span>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center justify-center gap-1">
                      <Users className="w-3 h-3 text-emerald-400" />
                      <span>{doc.leadCount || 0}</span>
                    </div>
                    <span className="text-[10px] text-slate-500 uppercase">Leads</span>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      {doc.viewCount > 0 ? ((doc.leadCount || 0) / doc.viewCount * 100).toFixed(0) : 0}%
                    </div>
                    <span className="text-[10px] text-slate-500 uppercase">Conv.</span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-800/80">
                  <button
                    onClick={() => onOpenViewer(doc)}
                    className="flex-1 py-1.5 px-2 bg-indigo-600/15 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition"
                    title="Open Secure Viewer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>

                  <button
                    onClick={() => onOpenAnalytics(doc.id)}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg border border-slate-800 transition"
                    title="Document Analytics"
                  >
                    <BarChart2 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => onOpenDeveloperHub(doc.id)}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg border border-slate-800 transition"
                    title="Embed Snippets & Token Signer"
                  >
                    <Code2 className="w-4 h-4" />
                  </button>

                  {/* Admin Only: Document Settings & Deletion */}
                  {user?.role === 'admin' && (
                    <>
                      <button
                        onClick={() => onOpenSettings(doc)}
                        className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg border border-slate-800 transition"
                        title="Document Settings (Admin)"
                      >
                        <Settings className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => handleDelete(doc.id, doc.title)}
                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg border border-transparent hover:border-red-500/20 transition"
                        title="Delete Document (Admin)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

