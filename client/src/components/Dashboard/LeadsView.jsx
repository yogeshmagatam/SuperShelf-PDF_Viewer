import React, { useState, useEffect } from 'react';
import { Users, Download, Mail, Building, FileText, Calendar, Copy, Check } from 'lucide-react';
import { fetchLeads } from '../../lib/api';

export default function LeadsView({ documents }) {
  const [leads, setLeads] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [loading, setLoading] = useState(true);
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
    <div className="space-y-6 animate-fade-in text-slate-100">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Captured Leads</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Prospect contact details collected via SuperShelf upfront & preview lead gates
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-semibold text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">All Documents ({documents.length})</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/30 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Leads Table */}
      <div className="glass-panel rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-5 py-3.5">Prospect</th>
                <th className="px-5 py-3.5">Company & Role</th>
                <th className="px-5 py-3.5">Document</th>
                <th className="px-5 py-3.5">Gate Point</th>
                <th className="px-5 py-3.5">Captured</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <div>No leads captured yet for this selection.</div>
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-800/40 transition">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-white text-xs">{lead.name || 'Anonymous Reader'}</div>
                      <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                        <Mail className="w-3 h-3 text-indigo-400" />
                        <span>{lead.email}</span>
                      </div>
                    </td>

                    <td className="px-5 py-3.5">
                      <div className="text-slate-200 font-medium flex items-center gap-1">
                        <Building className="w-3 h-3 text-slate-500" />
                        <span>{lead.company || 'Not Specified'}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {lead.role || 'Visitor'}
                      </div>
                    </td>

                    <td className="px-5 py-3.5">
                      <div className="text-slate-300 font-medium flex items-center gap-1 truncate max-w-xs">
                        <FileText className="w-3 h-3 text-indigo-400 shrink-0" />
                        <span className="truncate">{lead.documentTitle}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                        ID: {lead.documentId}
                      </div>
                    </td>

                    <td className="px-5 py-3.5">
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono text-[10px]">
                        Page {lead.capturedAtPage}
                      </span>
                    </td>

                    <td className="px-5 py-3.5 text-slate-400 font-mono text-[11px]">
                      {new Date(lead.createdAt).toLocaleDateString()} {new Date(lead.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleCopy(lead.email, lead.id)}
                        className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] inline-flex items-center gap-1 transition"
                        title="Copy Email"
                      >
                        {copiedId === lead.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3 text-slate-400" />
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

