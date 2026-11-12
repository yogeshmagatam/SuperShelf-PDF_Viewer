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
          <p className="text-xs text-chalice mt-0.5">
            Manage your hosted cloud documents, access policies, and lead gates
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search documents..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-panel border border-line rounded-lg text-white placeholder-muted focus:outline-none focus:border-cerulean w-44 sm:w-56"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex bg-panel p-1 rounded-lg border border-line text-xs">
            <button
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                filter === 'all' ? 'bg-cerulean text-smoke' : 'text-chalice hover:text-white'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('private')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                filter === 'private' ? 'bg-cerulean text-smoke' : 'text-chalice hover:text-white'
              }`}
            >
              Private
            </button>
            <button
              onClick={() => setFilter('public')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                filter === 'public' ? 'bg-cerulean text-smoke' : 'text-chalice hover:text-white'
              }`}
            >
              Public
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Documents */}
      {filteredDocs.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-line rounded-xl bg-panel">
          <FileText className="w-10 h-10 text-dove mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-white">No documents found</h3>
          <p className="text-xs text-muted mt-1 max-w-sm mx-auto">
            {search ? 'Try adjusting your search criteria.' : 'Upload your first PDF document to begin.'}
          </p>
          <button
            onClick={onOpenUpload}
            className="mt-4 px-3.5 py-1.5 bg-cerulean hover:bg-malibu text-smoke rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shadow-sm"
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
                className="bg-panel hover:bg-panel-hover rounded-xl p-5 flex flex-col justify-between border border-line hover:border-line-strong transition duration-150 shadow-sm relative overflow-hidden group"
              >
                {/* Top badges */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                        doc.isPublic
                          ? 'bg-cerulean/20 text-cerulean border border-cerulean/20'
                          : 'bg-regal/40 text-cerulean border border-regal'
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

                    <span className="text-[10px] font-mono text-muted">
                      {doc.numPages} {doc.numPages === 1 ? 'page' : 'pages'}
                    </span>
                  </div>

                  {/* Title & Document ID */}
                  <h3
                    className="font-semibold text-white text-sm leading-snug line-clamp-2 cursor-pointer group-hover:text-cerulean transition"
                    onClick={() => onOpenViewer(doc)}
                    title={doc.title}
                  >
                    {doc.title}
                  </h3>
                  <div className="text-[11px] font-mono text-muted mt-1">{doc.id}</div>

                  {/* Feature Tags */}
                  <div className="flex flex-wrap gap-1 mt-3">
                    {hasLeadGate && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-raised text-chalice border border-line-strong font-medium">
                        Lead Gate (
                        {doc.settings.leadGate.gateType === 'upfront'
                          ? 'Upfront'
                          : `Page ${doc.settings.leadGate.pagesBeforeGate}+`}
                        )
                      </span>
                    )}
                    {hasWatermark && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-raised text-chalice border border-line-strong font-medium">
                        Watermark
                      </span>
                    )}
                    {!doc.settings?.allowDownload ? (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-raised text-chalice border border-line-strong font-medium">
                        No Download
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-raised text-cerulean border border-line-strong font-medium">
                        Downloadable
                      </span>
                    )}
                    {doc.settings?.restrictScreenCapture && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-raised text-chalice border border-line-strong font-medium">
                        Anti-Capture
                      </span>
                    )}
                  </div>
                </div>

                {/* Engagement Stats Banner */}
                <div className="my-3 py-2 px-3 rounded-lg bg-sunken border border-line grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <div className="font-semibold text-white flex items-center justify-center gap-1">
                      <Eye className="w-3 h-3 text-chalice" />
                      <span>{doc.viewCount || 0}</span>
                    </div>
                    <span className="text-[10px] text-muted uppercase">Views</span>
                  </div>
                  <div>
                    <div className="font-semibold text-white flex items-center justify-center gap-1">
                      <Users className="w-3 h-3 text-chalice" />
                      <span>{doc.leadCount || 0}</span>
                    </div>
                    <span className="text-[10px] text-muted uppercase">Leads</span>
                  </div>
                  <div>
                    <div className="font-semibold text-white">
                      {doc.viewCount > 0 ? (((doc.leadCount || 0) / doc.viewCount) * 100).toFixed(0) : 0}%
                    </div>
                    <span className="text-[10px] text-muted uppercase">Conv.</span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-line">
                  <button
                    onClick={() => onOpenViewer(doc)}
                    className="flex-1 py-1.5 px-2 bg-cerulean hover:bg-malibu text-smoke rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition shadow-sm"
                    title="Open Secure Viewer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>

                  <button
                    onClick={() => onOpenAnalytics(doc.id)}
                    className="p-1.5 text-chalice hover:text-white hover:bg-raised rounded-md border border-line transition"
                    title="Document Analytics"
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => onOpenDeveloperHub(doc.id)}
                    className="p-1.5 text-chalice hover:text-white hover:bg-raised rounded-md border border-line transition"
                    title="Embed Snippets & API"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                  </button>

                  {/* Admin Only: Document Settings & Deletion */}
                  {user?.role === 'admin' && (
                    <>
                      <button
                        onClick={() => onOpenSettings(doc)}
                        className="p-1.5 text-chalice hover:text-white hover:bg-raised rounded-md border border-line transition"
                        title="Document Settings"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleDelete(doc.id, doc.title)}
                        className="p-1.5 text-muted hover:text-cerise hover:bg-cerise/10 rounded-md border border-transparent hover:border-cerise/30 transition"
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
