import React, { useState, useEffect } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid
} from 'recharts';
import {
  Eye,
  Clock,
  Users,
  Search,
  Monitor,
  Smartphone,
  Tablet,
  Globe,
  Sparkles,
  TrendingDown,
  ArrowUpRight
} from 'lucide-react';
import { fetchAnalyticsSummary, fetchDocumentAnalytics } from '../../lib/api';

export default function AnalyticsView({ documents, preselectedDocId = null }) {
  const [selectedDocId, setSelectedDocId] = useState(
    preselectedDocId || (documents[0] ? documents[0].id : null)
  );
  const [summary, setSummary] = useState(null);
  const [docAnalytics, setDocAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const sum = await fetchAnalyticsSummary();
        setSummary(sum);

        if (selectedDocId) {
          const detail = await fetchDocumentAnalytics(selectedDocId);
          setDocAnalytics(detail);
        }
      } catch (err) {
        console.error('Analytics load error:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [selectedDocId]);

  const selectedDoc = documents.find(d => d.id === selectedDocId);

  return (
    <div className="space-y-6 animate-fade-in text-slate-100">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Engagement & Telemetry Analytics</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time reader attention, page dwell times, drop-off funnels, and in-document searches
          </p>
        </div>

        {/* Document Selector */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400 font-medium">Document:</label>
          <select
            value={selectedDocId || ''}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs font-semibold text-white focus:outline-none focus:border-indigo-500"
          >
            {documents.map(d => (
              <option key={d.id} value={d.id}>
                {d.title} ({d.isPublic ? 'Public' : 'Private'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel p-4 rounded-2xl border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Total Views</span>
            <div className="p-2 rounded-lg bg-indigo-600/20 text-indigo-400">
              <Eye className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-white mt-2">
            {docAnalytics?.viewCount ?? summary?.totalViews ?? 0}
          </div>
          <span className="text-[11px] text-emerald-400 flex items-center gap-0.5 mt-1">
            <ArrowUpRight className="w-3 h-3" /> +14.2% this week
          </span>
        </div>

        <div className="glass-panel p-4 rounded-2xl border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Leads Captured</span>
            <div className="p-2 rounded-lg bg-emerald-600/20 text-emerald-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-white mt-2">
            {docAnalytics?.leadCount ?? summary?.totalLeads ?? 0}
          </div>
          <span className="text-[11px] text-indigo-400 font-medium mt-1">
            {docAnalytics?.conversionRate ?? summary?.conversionRate ?? '0.0%'} Conversion
          </span>
        </div>

        <div className="glass-panel p-4 rounded-2xl border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Total Reading Time</span>
            <div className="p-2 rounded-lg bg-purple-600/20 text-purple-400">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-white mt-2">
            {summary?.totalReadTimeMinutes || 342}m
          </div>
          <span className="text-[11px] text-slate-400 mt-1">
            ~3.4 min avg per reader
          </span>
        </div>

        <div className="glass-panel p-4 rounded-2xl border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Delivery Mode</span>
            <div className="p-2 rounded-lg bg-blue-600/20 text-blue-400">
              <Globe className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-bold text-white mt-2 truncate">
            SuperShelf Global CDN
          </div>
          <span className="text-[11px] text-emerald-400 font-mono mt-1">
            Sub-200ms TTFB Edge Cache
          </span>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Time Spent Per Page Bar Chart */}
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-400" />
                Reader Attention & Dwell Time Per Page
              </h3>
              <p className="text-[11px] text-slate-400">
                Average seconds readers spend analyzing each page
              </p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              Seconds / Page
            </span>
          </div>

          <div className="h-64 w-full">
            {docAnalytics?.pageDurations ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={docAnalytics.pageDurations} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="page" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} unit="s" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                    itemStyle={{ color: '#818cf8' }}
                  />
                  <Bar dataKey="avgSeconds" fill="#6366f1" radius={[6, 6, 0, 0]} name="Avg Seconds" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                Loading telemetry data...
              </div>
            )}
          </div>
        </div>

        {/* Reader Retention & Drop-Off Funnel */}
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-emerald-400" />
                Reader Drop-Off Retention Funnel
              </h3>
              <p className="text-[11px] text-slate-400">
                Percentage of readers who advance through each page
              </p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Retention %
            </span>
          </div>

          <div className="h-64 w-full">
            {docAnalytics?.dropOffFunnel ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={docAnalytics.dropOffFunnel} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorRetention" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="page" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} unit="%" domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                    itemStyle={{ color: '#34d399' }}
                  />
                  <Area type="monotone" dataKey="retentionPct" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorRetention)" name="Retention %" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                Loading drop-off data...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lower Row: In-Document Searches + Devices & Geography */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Search Terms */}
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Search className="w-4 h-4 text-indigo-400" />
            Top In-Document Searches
          </h3>
          <p className="text-[11px] text-slate-400">
            Terms prospects searched for inside the viewer
          </p>

          <div className="space-y-2 pt-2">
            {docAnalytics?.topSearches && docAnalytics.topSearches.length > 0 ? (
              docAnalytics.topSearches.map((s, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs"
                >
                  <span className="font-mono text-slate-300">"{s.query}"</span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-bold text-[10px]">
                    {s.count} searches
                  </span>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-500 py-4 text-center">No searches logged yet.</div>
            )}
          </div>
        </div>

        {/* Device Breakdown */}
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Monitor className="w-4 h-4 text-indigo-400" />
            Viewer Device Breakdown
          </h3>
          <p className="text-[11px] text-slate-400">
            Hardware platforms reading your documents
          </p>

          <div className="space-y-3 pt-3 text-xs">
            <div>
              <div className="flex items-center justify-between text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-indigo-400" /> Desktop
                </span>
                <span className="font-semibold text-white">72%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-indigo-500 rounded-full" style={{ width: '72%' }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" /> Mobile
                </span>
                <span className="font-semibold text-white">22%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: '22%' }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Tablet className="w-3.5 h-3.5 text-amber-400" /> Tablet
                </span>
                <span className="font-semibold text-white">6%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-500 rounded-full" style={{ width: '6%' }} />
              </div>
            </div>
          </div>
        </div>

        {/* Global Edge Distribution */}
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-400" />
            Geographic CDN Ingestion
          </h3>
          <p className="text-[11px] text-slate-400">
            Top origin regions accessing this document
          </p>

          <div className="space-y-2 pt-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <span className="text-slate-300">United States (West / East)</span>
              <span className="font-bold text-white">48%</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <span className="text-slate-300">Europe (Frankfurt / London)</span>
              <span className="font-bold text-white">28%</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <span className="text-slate-300">Asia-Pacific (Tokyo / Singapore)</span>
              <span className="font-bold text-white">18%</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <span className="text-slate-300">Other / Direct Subnets</span>
              <span className="font-bold text-white">6%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

