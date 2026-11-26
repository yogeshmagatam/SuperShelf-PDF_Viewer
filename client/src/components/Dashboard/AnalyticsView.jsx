import React, { useEffect, useMemo, useState } from 'react';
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
  ChevronLeft,
  Clock,
  Eye,
  FileText,
  Globe,
  Hourglass,
  Lightbulb,
  Lock,
  MapPin,
  Monitor,
  Search,
  Smartphone,
  Tablet,
  TrendingDown,
  UserCheck,
  Users
} from 'lucide-react';
import { fetchAnalyticsOverview, fetchDocumentAnalytics } from '../../lib/api';
import LiveTab from './analytics/LiveTab';
import SessionsTab from './analytics/SessionsTab';
import WorldMap from './analytics/WorldMap';
import {
  Card,
  Delta,
  Empty,
  ErrorNote,
  Kpi,
  PERIODS,
  RankList,
  countryName,
  formatSeconds,
  num,
  pct,
  periodOf,
  placeName,
  visits
} from './analytics/shared';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'live', label: 'Live visitors' }
];

/** How many documents the short ranking lists; the table further down has them all. */
const TOP_DOCUMENTS = 5;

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

const shortDate = iso =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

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

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Visits" value={data ? num(data.sessions) : '…'} icon={Eye} />
        <Kpi
          label="Average reading time"
          value={data ? formatSeconds(data.sessions ? data.avgSecondsPerSession : null) : '…'}
          icon={Clock}
        />
        <Kpi label="Reach the last page" value={data ? pct(data.completionRate) : '…'} icon={TrendingDown} />
        <Kpi label="Leads captured" value={data ? num(data.leadsInPeriod) : '…'} icon={Users}>
          <span className="text-[11px] text-body">{data ? `${pct(conversion)} of visits` : ''}</span>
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
                      <stop offset="5%" stopColor="#4caf50" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#4caf50" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="page" stroke={AXIS} fontSize={11} />
                  <YAxis stroke={AXIS} fontSize={11} unit="%" domain={[0, 100]} />
                  <Tooltip {...tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="retentionPct"
                    stroke="#4caf50"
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

/** "3 visits without a known city", or null when every one has it. */
const unplaced = (n, what) => (n > 0 ? `${visits(n)} without a known ${what}` : null);

/** Where readers are: the busiest documents and cities, then the map with its list of countries. */
function Places({ overview, days, onOpenDocument }) {
  const { past } = periodOf(days);
  // An API from before this screen sends no places; show that nothing is known rather than fail.
  const places = overview.places || { countries: [], cities: [], unknownCountry: 0, unknownCity: 0 };
  const top = overview.documents.filter(d => d.sessions > 0).slice(0, TOP_DOCUMENTS);
  const noCity = unplaced(places.unknownCity, 'city');
  const noCountry = unplaced(places.unknownCountry, 'country');

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Top documents" subtitle={past} icon={FileText}>
          {top.length === 0 ? (
            <Empty>No visits in this period.</Empty>
          ) : (
            <RankList
              items={top.map(d => ({
                key: d.id,
                label: d.title,
                sessions: d.sessions,
                onClick: () => onOpenDocument(d.id)
              }))}
            />
          )}
        </Card>
        <Card title="Top cities" subtitle={past} icon={MapPin}>
          {places.cities.length === 0 ? (
            <Empty>No visits with a known city in this period.</Empty>
          ) : (
            <RankList
              items={places.cities.map(c => ({
                key: `${c.country}/${c.city}`,
                label: placeName(c),
                sessions: c.sessions,
                flag: c.country
              }))}
            />
          )}
          {noCity && <p className="text-[11px] text-muted">{noCity}</p>}
        </Card>
      </div>

      <Card title="Where readers are" subtitle={past} icon={Globe}>
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <div className="lg:col-span-3 min-w-0">
            <WorldMap countries={places.countries} />
          </div>
          <div className="lg:border-l lg:border-line lg:pl-5 space-y-3 lg:max-h-[26rem] lg:overflow-y-auto">
            {places.countries.length === 0 ? (
              <Empty>No visits with a known country in this period.</Empty>
            ) : (
              <RankList
                items={places.countries.map(c => ({
                  key: c.country,
                  label: countryName(c.country),
                  sessions: c.sessions,
                  flag: c.country
                }))}
              />
            )}
            {noCountry && <p className="text-[11px] text-muted">{noCountry}</p>}
          </div>
        </div>
      </Card>
    </>
  );
}

const COLUMNS = [
  { key: 'title', label: 'Document', align: 'left' },
  { key: 'sessions', label: 'Visits', align: 'right' },
  { key: 'avgSeconds', label: 'Avg time', align: 'right' },
  { key: 'completionRate', label: 'Reach last page', align: 'left' },
  { key: 'leads', label: 'Leads', align: 'right' },
  { key: 'conversionRate', label: 'Conversion', align: 'right' }
];

export default function AnalyticsView({ documents, preselectedDocId = null }) {
  const [tab, setTab] = useState('overview');
  const [days, setDays] = useState(7);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(preselectedDocId); // null: all documents
  const [sort, setSort] = useState({ key: 'sessions', dir: 'desc' });

  // Loaded on opening the Overview, and again on returning to it. Changing the period quickly must not
  // let a slower, older answer replace the newer one.
  useEffect(() => {
    if (tab !== 'overview') return;
    let live = true;
    setOverview(null);
    setError('');
    fetchAnalyticsOverview(days)
      .then(o => live && setOverview(o))
      .catch(err => live && setError(err.message || 'Could not load analytics.'));
    return () => {
      live = false;
    };
  }, [days, tab]);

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
            {tab === 'live' || !selectedDoc ? 'All your documents together' : 'One document'}
            {tab === 'overview' &&
              overview &&
              ` · ${shortDate(overview.range.from)} to ${shortDate(overview.range.to)}`}
          </p>
        </div>

        {/* Live visitors is about this moment, so the document and period filters do not apply to it. */}
        <div className={`flex flex-wrap items-center gap-3 ${tab === 'live' ? 'invisible' : ''}`}>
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
                key={p.days}
                onClick={() => setDays(p.days)}
                aria-pressed={days === p.days}
                className={`px-3 py-1 rounded-md transition ${days === p.days ? 'bg-primary text-on-primary' : 'text-body hover:text-ink'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-6 border-b border-line text-sm font-medium" role="tablist" aria-label="Analytics">
        {TABS.map(t => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px pb-2.5 border-b-2 transition ${tab === t.id ? 'border-primary text-ink' : 'border-transparent text-body hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && error && <ErrorNote>{error}</ErrorNote>}

      {tab === 'live' ? (
        <LiveTab />
      ) : tab === 'sessions' ? (
        <SessionsTab days={days} documentId={selectedId} />
      ) : selectedDoc ? (
        <DocumentDetail doc={selectedDoc} days={days} onBack={() => setSelectedId(null)} />
      ) : !overview && !error ? (
        <Empty>Loading analytics…</Empty>
      ) : overview ? (
        <>
          {noActivity && (
            <div className="rounded-xl border border-line bg-panel p-5 text-sm text-body">
              <div className="font-semibold text-ink">No reading activity in this period.</div>
              <p className="mt-1 text-xs">
                When someone opens a document through the viewer, their session, reading time and where they stop will
                show up here. Leads captured by a lead form appear as well.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Kpi label="Visits" value={num(t.sessions)} icon={Eye}>
              <Delta value={ch.sessions} days={days} />
            </Kpi>
            <Kpi label="Average reading time" value={formatSeconds(t.avgSeconds)} icon={Clock}>
              <Delta value={ch.avgSeconds} days={days} />
            </Kpi>
            <Kpi label="Total reading time" value={formatSeconds(t.totalSeconds)} icon={Hourglass}>
              <Delta value={ch.totalSeconds} days={days} />
            </Kpi>
          </div>

          <Places overview={overview} days={days} onOpenDocument={setSelectedId} />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
            title="Visits and leads over time"
            subtitle="Visits per day, and the leads captured each day"
            icon={Eye}
            right={
              <div className="flex items-center gap-3 text-[11px] text-body">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-cerulean" /> Visits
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
                      <stop offset="5%" stopColor="#4caf50" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#4caf50" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="date" stroke={AXIS} fontSize={11} tickFormatter={shortDate} minTickGap={24} />
                  <YAxis stroke={AXIS} fontSize={11} allowDecimals={false} />
                  <Tooltip {...tooltipStyle} labelFormatter={shortDate} />
                  <Area
                    type="monotone"
                    dataKey="sessions"
                    stroke="#4caf50"
                    strokeWidth={2}
                    fill="url(#sessionsFill)"
                    name="Visits"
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
                <Empty>No visits in this period.</Empty>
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
