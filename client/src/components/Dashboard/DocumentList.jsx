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
  Search,
  Plus
} from 'lucide-react';
import { deleteDocument } from '../../lib/api';

export default function DocumentList({
  documents,
  user = null,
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
    const matchesSearch =
      doc.title.toLowerCase().includes(search.toLowerCase()) || doc.id.toLowerCase().includes(search.toLowerCase());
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
          <h1 className="text-xl font-bold text-white tracking-tight">Documents</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage your hosted cloud documents, access policies, and lead gates
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search documents..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-[#11141c] border border-[#1e2433] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 w-44 sm:w-56"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex bg-[#11141c] p-1 rounded-lg border border-[#1e2433] text-xs">
            <button
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                filter === 'all' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('private')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                filter === 'private' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Private
            </button>
            <button
              onClick={() => setFilter('public')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                filter === 'public' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Public
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Documents */}
      {filteredDocs.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-[#1e2433] rounded-xl bg-[#11141c]">
          <FileText className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-white">No documents found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {search ? 'Try adjusting your search criteria.' : 'Upload your first PDF document to begin.'}
          </p>
          <button
            onClick={onOpenUpload}
            className="mt-4 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Upload Document</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map(doc => {
            const hasLeadGate = doc.settings?.leadGate?.enabled;
            const hasWatermark = doc.settings?.watermark?.enabled;

            return (
              <div
                key={doc.id}
                className="bg-[#11141c] hover:bg-[#141824] rounded-xl p-5 flex flex-col justify-between border border-[#1e2433] hover:border-[#2a3449] transition duration-150 shadow-sm relative overflow-hidden group"
              >
                {/* Top badges */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                        doc.isPublic
                          ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/40'
                          : 'bg-indigo-950/40 text-indigo-400 border border-indigo-800/40'
                      }`}
                    >
                      {doc.isPublic ? (
                        <>
                          <Globe className="w-3 h-3" />
                          <span>Public</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>Private</span>
                        </>
                      )}
                    </span>

                    <span className="text-[10px] font-mono text-slate-500">
                      {doc.numPages} {doc.numPages === 1 ? 'page' : 'pages'}
                    </span>
                  </div>

                  {/* Title & Document ID */}
                  <h3
                    className="font-semibold text-white text-sm leading-snug line-clamp-2 cursor-pointer group-hover:text-indigo-400 transition"
                    onClick={() => onOpenViewer(doc)}
                    title={doc.title}
                  >
                    {doc.title}
                  </h3>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">{doc.id}</div>

                  {/* Feature Tags */}
                  <div className="flex flex-wrap gap-1 mt-3">
                    {hasLeadGate && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#161a25] text-slate-300 border border-[#232b3d] font-medium">
                        Lead Gate (
                        {doc.settings.leadGate.gateType === 'upfront'
                          ? 'Upfront'
                          : `Page ${doc.settings.leadGate.pagesBeforeGate}+`}
                        )
                      </span>
                    )}
                    {hasWatermark && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#161a25] text-slate-300 border border-[#232b3d] font-medium">
                        Watermark
                      </span>
                    )}
                    {!doc.settings?.allowDownload ? (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#161a25] text-slate-400 border border-[#232b3d] font-medium">
                        No Download
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#161a25] text-emerald-400 border border-[#232b3d] font-medium">
                        Downloadable
                      </span>
                    )}
                    {doc.settings?.restrictScreenCapture && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#161a25] text-slate-300 border border-[#232b3d] font-medium">
                        Anti-Capture
                      </span>
                    )}
                  </div>
                </div>

                {/* Engagement Stats Banner */}
                <div className="my-3 py-2 px-3 rounded-lg bg-[#0e121a] border border-[#1e2433] grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <div className="font-semibold text-white flex items-center justify-center gap-1">
                      <Eye className="w-3 h-3 text-slate-400" />
                      <span>{doc.viewCount || 0}</span>
                    </div>
                    <span className="text-[10px] text-slate-500 uppercase">Views</span>
                  </div>
                  <div>
                    <div className="font-semibold text-white flex items-center justify-center gap-1">
                      <Users className="w-3 h-3 text-slate-400" />
                      <span>{doc.leadCount || 0}</span>
                    </div>
                    <span className="text-[10px] text-slate-500 uppercase">Leads</span>
                  </div>
                  <div>
                    <div className="font-semibold text-white">
                      {doc.viewCount > 0 ? (((doc.leadCount || 0) / doc.viewCount) * 100).toFixed(0) : 0}%
                    </div>
                    <span className="text-[10px] text-slate-500 uppercase">Conv.</span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#1e2433]">
                  <button
                    onClick={() => onOpenViewer(doc)}
                    className="flex-1 py-1.5 px-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition shadow-sm"
                    title="Open Secure Viewer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>

                  <button
                    onClick={() => onOpenAnalytics(doc.id)}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md border border-[#1e2433] transition"
                    title="Document Analytics"
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => onOpenDeveloperHub(doc.id)}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md border border-[#1e2433] transition"
                    title="Embed Snippets & Token Signer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                  </button>

                  {/* Admin Only: Document Settings & Deletion */}
                  {user?.role === 'admin' && (
                    <>
                      <button
                        onClick={() => onOpenSettings(doc)}
                        className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md border border-[#1e2433] transition"
                        title="Document Settings"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleDelete(doc.id, doc.title)}
                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-950/30 rounded-md border border-transparent hover:border-red-900/50 transition"
                        title="Delete Document"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
