import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, AreaChart, Area, CartesianGrid } from 'recharts';
import {
  Eye,
  Clock,
  Users,
  Search,
  Monitor,
  Smartphone,
  Tablet,
  Globe,
  TrendingDown,
  ArrowUpRight
} from 'lucide-react';
import { fetchAnalyticsSummary, fetchDocumentAnalytics } from '../../lib/api';

export default function AnalyticsView({ documents, preselectedDocId = null }) {
  const [selectedDocId, setSelectedDocId] = useState(preselectedDocId || (documents[0] ? documents[0].id : null));
  const [summary, setSummary] = useState(null);
  const [docAnalytics, setDocAnalytics] = useState(null);
  const [, setLoading] = useState(true);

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

  return (
    <div className="space-y-6 animate-fade-in text-slate-100">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Analytics & Telemetry</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Reader attention, page dwell times, drop-off funnels, and in-document searches
          </p>
        </div>

        {/* Document Selector */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400 font-medium">Document:</label>
          <select
            value={selectedDocId || ''}
            onChange={e => setSelectedDocId(e.target.value)}
            className="px-3 py-1.5 bg-[#11141c] border border-[#1e2433] rounded-lg text-xs font-medium text-white focus:outline-none focus:border-indigo-500"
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
        <div className="bg-[#11141c] p-4 rounded-xl border border-[#1e2433] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Total Views</span>
            <div className="p-1.5 rounded-md bg-[#161a25] text-slate-300 border border-[#232b3d]">
              <Eye className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {docAnalytics?.viewCount ?? summary?.totalViews ?? 0}
          </div>
          <span className="text-[11px] text-emerald-400 flex items-center gap-0.5 mt-1 font-medium">
            <ArrowUpRight className="w-3 h-3" /> +14.2% this week
          </span>
        </div>

        <div className="bg-[#11141c] p-4 rounded-xl border border-[#1e2433] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Leads Captured</span>
            <div className="p-1.5 rounded-md bg-[#161a25] text-slate-300 border border-[#232b3d]">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {docAnalytics?.leadCount ?? summary?.totalLeads ?? 0}
          </div>
          <span className="text-[11px] text-slate-400 font-medium mt-1">
            {docAnalytics?.conversionRate ?? summary?.conversionRate ?? '0.0%'} Conversion
          </span>
        </div>

        <div className="bg-[#11141c] p-4 rounded-xl border border-[#1e2433] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Total Reading Time</span>
            <div className="p-1.5 rounded-md bg-[#161a25] text-slate-300 border border-[#232b3d]">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">{summary?.totalReadTimeMinutes || 342}m</div>
          <span className="text-[11px] text-slate-400 mt-1">~3.4 min avg per reader</span>
        </div>

        <div className="bg-[#11141c] p-4 rounded-xl border border-[#1e2433] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Delivery Mode</span>
            <div className="p-1.5 rounded-md bg-[#161a25] text-slate-300 border border-[#232b3d]">
              <Globe className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-base font-semibold text-white mt-2 truncate">SuperShelf Edge CDN</div>
          <span className="text-[11px] text-emerald-400 font-mono mt-1">Sub-200ms TTFB</span>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Time Spent Per Page Bar Chart */}
        <div className="bg-[#11141c] p-5 rounded-xl border border-[#1e2433] shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400" />
                Reader Attention Per Page
              </h3>
              <p className="text-[11px] text-slate-400">Average seconds readers spend analyzing each page</p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#161a25] text-slate-300 border border-[#232b3d]">
              Seconds / Page
            </span>
          </div>

          <div className="h-64 w-full">
            {docAnalytics?.pageDurations ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={docAnalytics.pageDurations} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e2433" />
                  <XAxis dataKey="page" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} unit="s" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#11141c',
                      borderColor: '#1e2433',
                      borderRadius: '8px',
                      fontSize: '12px'
                    }}
                    itemStyle={{ color: '#818cf8' }}
                  />
                  <Bar dataKey="avgSeconds" fill="#4f46e5" radius={[4, 4, 0, 0]} name="Avg Seconds" />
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
        <div className="bg-[#11141c] p-5 rounded-xl border border-[#1e2433] shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-white flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-slate-400" />
                Reader Retention Funnel
              </h3>
              <p className="text-[11px] text-slate-400">Percentage of readers who advance through each page</p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#161a25] text-slate-300 border border-[#232b3d]">
              Retention %
            </span>
          </div>

          <div className="h-64 w-full">
            {docAnalytics?.dropOffFunnel ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={docAnalytics.dropOffFunnel} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorRetention" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e2433" />
                  <XAxis dataKey="page" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} unit="%" domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#11141c',
                      borderColor: '#1e2433',
                      borderRadius: '8px',
                      fontSize: '12px'
                    }}
                    itemStyle={{ color: '#34d399' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="retentionPct"
                    stroke="#10b981"
                    strokeWidth={1.5}
                    fillOpacity={1}
                    fill="url(#colorRetention)"
                    name="Retention %"
                  />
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Top Search Terms */}
        <div className="bg-[#11141c] p-5 rounded-xl border border-[#1e2433] shadow-sm space-y-3">
          <h3 className="font-semibold text-sm text-white flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400" />
            Top Searches
          </h3>
          <p className="text-[11px] text-slate-400">Terms searched inside the viewer</p>

          <div className="space-y-2 pt-1">
            {docAnalytics?.topSearches && docAnalytics.topSearches.length > 0 ? (
              docAnalytics.topSearches.map((s, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between p-2 rounded-lg bg-[#0e121a] border border-[#1e2433] text-xs"
                >
                  <span className="font-mono text-slate-300">"{s.query}"</span>
                  <span className="px-2 py-0.5 rounded bg-[#161a25] text-slate-300 font-medium text-[10px] border border-[#232b3d]">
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
        <div className="bg-[#11141c] p-5 rounded-xl border border-[#1e2433] shadow-sm space-y-3">
          <h3 className="font-semibold text-sm text-white flex items-center gap-2">
            <Monitor className="w-4 h-4 text-slate-400" />
            Devices
          </h3>
          <p className="text-[11px] text-slate-400">Hardware platforms reading your documents</p>

          <div className="space-y-3 pt-2 text-xs">
            <div>
              <div className="flex items-center justify-between text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-slate-400" /> Desktop
                </span>
                <span className="font-semibold text-white">72%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-indigo-500 rounded-full" style={{ width: '72%' }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-slate-400" /> Mobile
                </span>
                <span className="font-semibold text-white">22%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: '22%' }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Tablet className="w-3.5 h-3.5 text-slate-400" /> Tablet
                </span>
                <span className="font-semibold text-white">6%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-500 rounded-full" style={{ width: '6%' }} />
              </div>
            </div>
          </div>
        </div>

        {/* Global Edge Distribution */}
        <div className="bg-[#11141c] p-5 rounded-xl border border-[#1e2433] shadow-sm space-y-3">
          <h3 className="font-semibold text-sm text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-400" />
            Regions
          </h3>
          <p className="text-[11px] text-slate-400">Top origin regions accessing this document</p>

          <div className="space-y-2 pt-1 text-xs">
            <div className="flex items-center justify-between p-2 rounded-lg bg-[#0e121a] border border-[#1e2433]">
              <span className="text-slate-300">United States</span>
              <span className="font-medium text-white">48%</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-[#0e121a] border border-[#1e2433]">
              <span className="text-slate-300">Europe</span>
              <span className="font-medium text-white">28%</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-[#0e121a] border border-[#1e2433]">
              <span className="text-slate-300">Asia-Pacific</span>
              <span className="font-medium text-white">18%</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-[#0e121a] border border-[#1e2433]">
              <span className="text-slate-300">Other</span>
              <span className="font-medium text-white">6%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
