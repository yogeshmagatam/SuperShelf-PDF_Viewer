import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  Clock,
  Eye,
  Globe,
  Lightbulb,
  Lock,
  Minus,
  Monitor,
  Search,
  Smartphone,
  Tablet,
  TrendingDown,
  UserCheck,
  Users
} from 'lucide-react';
import { fetchAnalyticsOverview, fetchDocumentAnalytics } from '../../lib/api';

const PERIODS = [7, 30, 90];

const GRID = 'rgb(var(--c-line))';
const AXIS = 'rgb(var(--c-muted))';
const tooltipStyle = {
  contentStyle: {
    backgroundColor: 'rgb(var(--c-panel))',
    borderColor: 'rgb(var(--c-line))',
    borderRadius: '8px',
    fontSize: '12px'
  },
  itemStyle: { color: 'rgb(var(--c-ink))' }
};

/** 75 -> "1m 15s", 45 -> "45s", null -> "No data". */
function formatSeconds(s) {
  if (s == null) return 'No data';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`;
}
const pct = v => (v == null ? 'No data' : `${v}%`);
const num = v => (v == null ? '0' : Number(v).toLocaleString());
const shortDate = iso =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** How this period compares with the one before it. `null` means there is nothing earlier to compare to. */
function Delta({ value, unit = '%', days }) {
  if (value == null) return <span className="text-[11px] text-muted">No earlier data to compare</span>;
  const tone = value === 0 ? 'text-muted' : value > 0 ? 'text-link' : 'text-danger';
  const Icon = value === 0 ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`text-[11px] font-medium inline-flex items-center gap-0.5 ${tone}`}>
      <Icon className="w-3 h-3" />
      {value > 0 ? '+' : ''}
      {value}
      {unit === 'pts' ? ' pts' : '%'} <span className="text-muted font-normal">vs previous {days} days</span>
    </span>
  );
}

function Kpi({ label, value, icon: Icon, children }) {
  return (
    <div className="bg-panel p-4 rounded-xl border border-line shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs text-body font-medium">{label}</span>
        <div className="p-1.5 rounded-md bg-raised text-body border border-line-strong">
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="text-2xl font-bold text-ink mt-2 tabular-nums">{value}</div>
      <div className="mt-1 min-h-[16px]">{children}</div>
    </div>
  );
}

function Card({ title, subtitle, icon: Icon, right, children, className = '' }) {
  return (
    <div className={`bg-panel p-5 rounded-xl border border-line shadow-sm space-y-4 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-sm text-ink flex items-center gap-2">
            {Icon && <Icon className="w-4 h-4 text-body" />}
            {title}
          </h3>
          {subtitle && <p className="text-[11px] text-body mt-0.5">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Empty({ children }) {
  return <div className="text-xs text-muted py-6 text-center">{children}</div>;
}

/** Everything about one document over the period: the drill-down from the overview. */
function DocumentDetail({ doc, days, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setData(null);
    setError('');
    fetchDocumentAnalytics(doc.id, days)
      .then(d => live && setData(d))
      .catch(e => live && setError(e.message || 'Could not load this document’s analytics.'));
    return () => {
      live = false;
    };
  }, [doc.id, days]);

  const conversion = data && data.sessions > 0 ? Math.round((data.leadsInPeriod / data.sessions) * 1000) / 10 : null;

  return (
    <div className="space-y-6">
      <div>
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-medium text-link hover:text-link-hover"
        >
          <ChevronLeft className="w-4 h-4" /> All documents
        </button>
        <h2 className="text-lg font-bold text-ink mt-2">{doc.title}</h2>
        <p className="text-[11px] text-muted font-mono">{doc.id}</p>
      </div>

      {error && (
        <div className="text-xs text-danger bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">{error}</div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Reading sessions" value={data ? num(data.sessions) : '…'} icon={Eye} />
        <Kpi
          label="Avg time per session"
          value={data ? formatSeconds(data.sessions ? data.avgSecondsPerSession : null) : '…'}
          icon={Clock}
        />
        <Kpi label="Reach the last page" value={data ? pct(data.completionRate) : '…'} icon={TrendingDown} />
        <Kpi label="Leads captured" value={data ? num(data.leadsInPeriod) : '…'} icon={Users}>
          <span className="text-[11px] text-body">{data ? `${pct(conversion)} of sessions` : ''}</span>
        </Kpi>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Time on each page" subtitle="Average seconds a reader spends on the page" icon={Clock}>
          <div className="h-64 w-full">
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.pageDurations} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="page" stroke={AXIS} fontSize={11} />
                  <YAxis stroke={AXIS} fontSize={11} unit="s" />
                  <Tooltip {...tooltipStyle} />
                  <Bar dataKey="avgSeconds" fill="rgb(var(--c-primary))" radius={[4, 4, 0, 0]} name="Avg seconds" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty>Loading…</Empty>
            )}
          </div>
        </Card>

        <Card
          title="Where readers drop off"
          subtitle="Share of readers who got as far as each page"
          icon={TrendingDown}
        >
          <div className="h-64 w-full">
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dropOffFunnel} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="retention" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#01b3ef" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#01b3ef" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="page" stroke={AXIS} fontSize={11} />
                  <YAxis stroke={AXIS} fontSize={11} unit="%" domain={[0, 100]} />
                  <Tooltip {...tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="retentionPct"
                    stroke="#01b3ef"
                    strokeWidth={2}
                    fill="url(#retention)"
                    name="Readers reaching it"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <Empty>Loading…</Empty>
            )}
          </div>
        </Card>
      </div>

      <Card title="What readers search for" subtitle="Terms searched inside this document" icon={Search}>
        {data?.topSearches?.length ? (
          <div className="space-y-2">
            {data.topSearches.map(s => (
              <div
                key={s.query}
                className="flex items-center justify-between p-2 rounded-lg bg-sunken border border-line text-xs"
              >
                <span className="font-mono text-body">“{s.query}”</span>
                <span className="px-2 py-0.5 rounded bg-raised text-body font-medium text-[10px] border border-line-strong">
                  {s.count} {s.count === 1 ? 'search' : 'searches'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty>{data ? 'No searches in this period.' : 'Loading…'}</Empty>
        )}
      </Card>
    </div>
  );
}

const COLUMNS = [
  { key: 'title', label: 'Document', align: 'left' },
  { key: 'sessions', label: 'Sessions', align: 'right' },
  { key: 'avgSeconds', label: 'Avg time', align: 'right' },
  { key: 'completionRate', label: 'Reach last page', align: 'left' },
  { key: 'leads', label: 'Leads', align: 'right' },
  { key: 'conversionRate', label: 'Conversion', align: 'right' }
];

export default function AnalyticsView({ documents, preselectedDocId = null }) {
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(preselectedDocId); // null: all documents
  const [sort, setSort] = useState({ key: 'sessions', dir: 'desc' });

  const load = useCallback(async () => {
    try {
      setOverview(await fetchAnalyticsOverview(days));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load analytics.');
    }
  }, [days]);

  useEffect(() => {
    setOverview(null);
    load();
  }, [load]);

  const rows = useMemo(() => {
    if (!overview) return [];
    const dir = sort.dir === 'asc' ? 1 : -1;
    // Documents without data sort last, whichever way the column is sorted.
    return [...overview.documents].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (x == null && y == null) return a.title.localeCompare(b.title);
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
    });
  }, [overview, sort]);

  const selectedDoc = selectedId ? documents.find(d => d.id === selectedId) : null;
  const toggleSort = key =>
    setSort(s =>
      s.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'title' ? 'asc' : 'desc' }
    );

  const t = overview?.totals;
  const ch = overview?.changes;
  const noActivity = overview && t.sessions === 0 && t.leads === 0;
  const devicesTotal = overview ? overview.devices.reduce((n, d) => n + d.sessions, 0) : 0;
  const deviceIcon = { Desktop: Monitor, Mobile: Smartphone, Tablet: Tablet };

  return (
    <div className="space-y-6 animate-fade-in text-ink">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Analytics</h1>
          <p className="text-xs text-body mt-0.5">
            {selectedDoc ? 'One document' : 'All your documents together'}
            {overview && ` · ${shortDate(overview.range.from)} to ${shortDate(overview.range.to)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Document"
            value={selectedId || ''}
            onChange={e => setSelectedId(e.target.value || null)}
            className="px-3 py-1.5 bg-panel border border-line rounded-lg text-xs font-medium text-ink focus:outline-none focus:border-cerulean max-w-[16rem]"
          >
            <option value="">All documents ({documents.length})</option>
            {documents.map(d => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <div
            className="flex bg-sunken p-1 rounded-lg border border-line text-xs font-medium"
            role="group"
            aria-label="Period"
          >
            {PERIODS.map(p => (
              <button
                key={p}
                onClick={() => setDays(p)}
                aria-pressed={days === p}
                className={`px-3 py-1 rounded-md transition ${days === p ? 'bg-primary text-on-primary' : 'text-body hover:text-ink'}`}
              >
                {p} days
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="text-xs text-danger bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">{error}</div>
      )}

      {selectedDoc ? (
        <DocumentDetail doc={selectedDoc} days={days} onBack={() => setSelectedId(null)} />
      ) : !overview && !error ? (
        <Empty>Loading analytics…</Empty>
      ) : overview ? (
        <>
          {noActivity && (
            <div className="rounded-xl border border-line bg-panel p-5 text-sm text-body">
              <div className="font-semibold text-ink">No reading activity in the last {days} days.</div>
              <p className="mt-1 text-xs">
                When someone opens a document through the viewer, their session, reading time and where they stop will
                show up here. Leads captured by a lead form appear as well.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <Kpi label="Reading sessions" value={num(t.sessions)} icon={Eye}>
              <Delta value={ch.sessions} days={days} />
            </Kpi>
            <Kpi label="Avg time per session" value={formatSeconds(t.avgSeconds)} icon={Clock}>
              <Delta value={ch.avgSeconds} days={days} />
            </Kpi>
            <Kpi label="Reach the last page" value={pct(t.completionRate)} icon={TrendingDown}>
              <Delta value={ch.completionPoints} unit="pts" days={days} />
            </Kpi>
            <Kpi label="Leads captured" value={num(t.leads)} icon={Users}>
              <Delta value={ch.leads} days={days} />
            </Kpi>
            <Kpi label="Lead conversion" value={pct(t.conversionRate)} icon={UserCheck}>
              <Delta value={ch.conversionPoints} unit="pts" days={days} />
            </Kpi>
          </div>

          <Card
            title="Readers and leads over time"
            subtitle="Reading sessions per day, and the leads captured each day"
            icon={Eye}
            right={
              <div className="flex items-center gap-3 text-[11px] text-body">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-cerulean" /> Sessions
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-cerise" /> Leads
                </span>
              </div>
            }
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={overview.daily} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sessionsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#01b3ef" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#01b3ef" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="date" stroke={AXIS} fontSize={11} tickFormatter={shortDate} minTickGap={24} />
                  <YAxis stroke={AXIS} fontSize={11} allowDecimals={false} />
                  <Tooltip {...tooltipStyle} labelFormatter={shortDate} />
                  <Area
                    type="monotone"
                    dataKey="sessions"
                    stroke="#01b3ef"
                    strokeWidth={2}
                    fill="url(#sessionsFill)"
                    name="Sessions"
                  />
                  <Line type="monotone" dataKey="leads" stroke="#e14177" strokeWidth={2} dot={false} name="Leads" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card
              title="Worth a look"
              subtitle="Things the numbers suggest acting on"
              icon={Lightbulb}
              className="lg:col-span-2"
            >
              {overview.insights.length === 0 ? (
                <Empty>Nothing stands out yet. Observations appear once a document has enough readers.</Empty>
              ) : (
                <ul className="space-y-2">
                  {overview.insights.map((i, n) => {
                    const Icon = i.severity === 'warn' ? AlertTriangle : Lightbulb;
                    const doc = i.documentId && documents.find(d => d.id === i.documentId);
                    return (
                      <li
                        key={n}
                        className="flex items-start gap-3 p-3 rounded-lg bg-sunken border border-line text-xs"
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 mt-0.5 ${i.severity === 'warn' ? 'text-danger' : 'text-link'}`}
                        />
                        <span className="flex-1 text-body leading-relaxed">{i.message}</span>
                        {doc && (
                          <button
                            onClick={() => setSelectedId(doc.id)}
                            className="shrink-0 font-medium text-link hover:text-link-hover"
                          >
                            Open
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card title="Lead form" subtitle="From seeing the form to leaving details" icon={UserCheck}>
              {overview.leadGate ? (
                <div className="space-y-3">
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-2xl font-bold text-ink tabular-nums">{pct(overview.leadGate.rate)}</div>
                      <div className="text-[11px] text-body">of readers who saw a form left their details</div>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-body">Saw the form</span>
                      <span className="font-semibold text-ink tabular-nums">{num(overview.leadGate.shown)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-body">Left their details</span>
                      <span className="font-semibold text-ink tabular-nums">{num(overview.leadGate.captured)}</span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-line space-y-2">
                    <div className="text-[11px] font-medium text-body">By document</div>
                    {rows
                      .filter(d => d.hasLeadGate)
                      .map(d => (
                        <button
                          key={d.id}
                          onClick={() => setSelectedId(d.id)}
                          className="w-full text-left p-2 rounded-lg bg-sunken border border-line hover:bg-panel-hover text-xs"
                        >
                          <div className="font-semibold text-ink truncate">{d.title}</div>
                          <div className="text-[11px] text-body mt-0.5">
                            {num(d.gateShown)} saw the form · {num(d.leads)} left details
                            {d.gateShown > 0 && ` (${Math.min(100, Math.round((d.leads / d.gateShown) * 1000) / 10)}%)`}
                          </div>
                        </button>
                      ))}
                  </div>
                </div>
              ) : (
                <Empty>No lead form activity in this period.</Empty>
              )}
            </Card>
          </div>

          <Card title="Your documents" subtitle="Click a document to see its pages, drop-off and searches" icon={Eye}>
            {rows.length === 0 ? (
              <Empty>You have no documents yet. Upload one to start measuring.</Empty>
            ) : (
              <div className="overflow-x-auto -mx-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-muted">
                      {COLUMNS.map(c => (
                        <th
                          key={c.key}
                          className={`px-2 py-2 font-medium ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                          aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                        >
                          <button
                            onClick={() => toggleSort(c.key)}
                            className="hover:text-ink inline-flex items-center gap-1"
                          >
                            {c.label}
                            {sort.key === c.key && <span aria-hidden="true">{sort.dir === 'asc' ? '↑' : '↓'}</span>}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(d => (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedId(d.id)}
                        className="border-t border-line hover:bg-panel-hover cursor-pointer"
                      >
                        <td className="px-2 py-3 max-w-[22rem]">
                          <div className="font-semibold text-ink truncate">{d.title}</div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-muted">
                            {d.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            {d.isPublic ? 'Public' : 'Private'}
                            {d.hasLeadGate && (
                              <span className="px-1 rounded bg-raised border border-line-strong">Lead form</span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums">
                          <span className="font-semibold text-ink">{num(d.sessions)}</span>
                          {d.previousSessions > 0 && (
                            <div className="text-[10px] text-muted">was {num(d.previousSessions)}</div>
                          )}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums text-body">
                          {d.avgSeconds == null ? '–' : formatSeconds(d.avgSeconds)}
                        </td>
                        <td className="px-2 py-3 w-40">
                          {d.completionRate == null ? (
                            <span className="text-muted">–</span>
                          ) : (
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-raised overflow-hidden">
                                <div
                                  className="h-full bg-cerulean rounded-full"
                                  style={{ width: `${d.completionRate}%` }}
                                />
                              </div>
                              <span className="w-10 text-right tabular-nums text-body">{d.completionRate}%</span>
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums font-semibold text-ink">{num(d.leads)}</td>
                        <td className="px-2 py-3 text-right tabular-nums text-body">
                          {d.conversionRate == null ? '–' : `${d.conversionRate}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title="What readers search for" subtitle="Terms searched inside any document" icon={Search}>
              {overview.topSearches.length === 0 ? (
                <Empty>No searches in this period.</Empty>
              ) : (
                <div className="space-y-2">
                  {overview.topSearches.map(s => (
                    <div
                      key={s.query}
                      className="flex items-center justify-between p-2 rounded-lg bg-sunken border border-line text-xs"
                    >
                      <span className="font-mono text-body truncate">“{s.query}”</span>
                      <span className="shrink-0 ml-3 text-[10px] text-body">
                        {s.searches} {s.searches === 1 ? 'search' : 'searches'} · {s.documents}{' '}
                        {s.documents === 1 ? 'document' : 'documents'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title="Devices" subtitle="What readers open your documents on" icon={Monitor}>
              {devicesTotal === 0 ? (
                <Empty>No sessions in this period.</Empty>
              ) : (
                <div className="space-y-3 text-xs">
                  {overview.devices
                    .filter(d => d.sessions > 0)
                    .map(d => {
                      const Icon = deviceIcon[d.device];
                      const share = Math.round((d.sessions / devicesTotal) * 100);
                      return (
                        <div key={d.device}>
                          <div className="flex items-center justify-between text-body mb-1">
                            <span className="flex items-center gap-1.5">
                              <Icon className="w-3.5 h-3.5" /> {d.device}
                            </span>
                            <span className="font-semibold text-ink tabular-nums">
                              {share}% <span className="text-muted font-normal">({num(d.sessions)})</span>
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-raised overflow-hidden">
                            <div className="h-full bg-cerulean rounded-full" style={{ width: `${share}%` }} />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
