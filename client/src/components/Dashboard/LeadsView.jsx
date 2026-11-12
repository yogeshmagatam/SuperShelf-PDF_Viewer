import React, { useState, useEffect } from 'react';
import { Users, Download, Mail, Building, FileText, Copy, Check } from 'lucide-react';
import { fetchLeads } from '../../lib/api';

export default function LeadsView({ documents }) {
  const [leads, setLeads] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const data = await fetchLeads(selectedDocId || null);
        setLeads(data);
      } catch (err) {
        console.error('Failed to load leads:', err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [selectedDocId]);

  const handleCopy = (email, id) => {
    navigator.clipboard.writeText(email);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleExportCsv = () => {
    const url = selectedDocId
      ? `/api/v1/leads/export?documentId=${encodeURIComponent(selectedDocId)}`
      : `/api/v1/leads/export`;
    window.open(url, '_blank');
  };

  return (
    <div className="space-y-6 animate-fade-in text-white">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Captured Leads</h1>
          <p className="text-xs text-chalice mt-0.5">Prospect contact details collected via document lead gates</p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={selectedDocId}
            onChange={e => setSelectedDocId(e.target.value)}
            className="px-3 py-1.5 bg-panel border border-line rounded-lg text-xs font-medium text-white focus:outline-none focus:border-cerulean"
          >
            <option value="">All Documents ({documents.length})</option>
            {documents.map(d => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-cerulean hover:bg-malibu text-smoke rounded-lg text-xs font-medium transition shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Leads Table */}
      <div className="bg-panel rounded-xl border border-line overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-sunken border-b border-line text-chalice font-medium uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-5 py-3">Prospect</th>
                <th className="px-5 py-3">Company & Role</th>
                <th className="px-5 py-3">Document</th>
                <th className="px-5 py-3">Gate Point</th>
                <th className="px-5 py-3">Captured</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-muted">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <div>No leads captured yet for this selection.</div>
                  </td>
                </tr>
              ) : (
                leads.map(lead => (
                  <tr key={lead.id} className="hover:bg-panel transition duration-150">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-white text-xs">{lead.name || 'Anonymous Reader'}</div>
                      <div className="text-[11px] text-chalice font-mono flex items-center gap-1 mt-0.5">
                        <Mail className="w-3 h-3 text-chalice" />
                        <span>{lead.email}</span>
                      </div>
                    </td>

                    <td className="px-5 py-3.5">
                      <div className="text-white font-medium flex items-center gap-1">
                        <Building className="w-3 h-3 text-muted" />
                        <span>{lead.company || 'Not Specified'}</span>
                      </div>
                      <div className="text-[11px] text-chalice mt-0.5">{lead.role || 'Visitor'}</div>
                    </td>

                    <td className="px-5 py-3.5">
                      <div className="text-chalice font-medium flex items-center gap-1 truncate max-w-xs">
                        <FileText className="w-3 h-3 text-cerulean shrink-0" />
                        <span className="truncate">{lead.documentTitle}</span>
                      </div>
                      <div className="text-[10px] font-mono text-muted mt-0.5">ID: {lead.documentId}</div>
                    </td>

                    <td className="px-5 py-3.5">
                      <span className="px-2 py-0.5 rounded bg-malibu/10 text-malibu border border-malibu/20 font-mono text-[10px]">
                        Page {lead.capturedAtPage}
                      </span>
                    </td>

                    <td className="px-5 py-3.5 text-chalice font-mono text-[11px]">
                      {new Date(lead.createdAt).toLocaleDateString()}{' '}
                      {new Date(lead.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleCopy(lead.email, lead.id)}
                        className="px-2.5 py-1 rounded-lg border border-line-strong bg-raised hover:bg-panel-hover text-chalice text-[11px] inline-flex items-center gap-1 transition"
                        title="Copy Email"
                      >
                        {copiedId === lead.id ? (
                          <>
                            <Check className="w-3 h-3 text-cerulean" />
                            <span className="text-cerulean">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3 text-chalice" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
