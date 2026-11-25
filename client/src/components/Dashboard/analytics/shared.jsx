import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

/** The periods the dashboard offers, and how to name the equally long period before each. */
export const PERIODS = [
  { days: 7, label: '7 days', past: 'Past 7 days', before: 'the week before' },
  { days: 30, label: '30 days', past: 'Past 30 days', before: 'the 30 days before' },
  { days: 90, label: '90 days', past: 'Past 90 days', before: 'the 90 days before' },
  { days: 365, label: '12 months', past: 'Past 12 months', before: 'the 12 months before' }
];
export const periodOf = days => PERIODS.find(p => p.days === days);

/** 45 -> "45s", 183 -> "3m 3s", 3900 -> "1h 5m", null -> "No data". */
export function formatSeconds(s) {
  if (s == null) return 'No data';
  if (s < 60) return `${s}s`;
  const [big, small, units] =
    s < 3600 ? [Math.floor(s / 60), s % 60, 'ms'] : [Math.floor(s / 3600), Math.floor((s % 3600) / 60), 'hm'];
  return small ? `${big}${units[0]} ${small}${units[1]}` : `${big}${units[0]}`;
}

export const pct = v => (v == null ? 'No data' : `${v}%`);
export const num = v => (v == null ? '0' : Number(v).toLocaleString());
export const visits = n => `${num(n)} ${n === 1 ? 'visit' : 'visits'}`;

const regionNames = new Intl.DisplayNames(undefined, { type: 'region', fallback: 'code' });
export function countryName(code) {
  try {
    return regionNames.of(code);
  } catch {
    return code;
  }
}

/** "Hyderabad, India", "India", or null when the place is not known. */
export function placeName({ country, city }) {
  if (!country) return null;
  return city ? `${city}, ${countryName(country)}` : countryName(country);
}

/** Flags are images because Windows has no flag emoji. Always shown next to the country's name. */
export function Flag({ code }) {
  return (
    <img
      key={code}
      src={`/flags/${code}.svg`}
      alt=""
      width="20"
      height="14"
      loading="lazy"
      className="w-5 h-3.5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/10"
      onError={e => {
        e.currentTarget.style.visibility = 'hidden';
      }}
    />
  );
}

export function Place({ country, city }) {
  const name = placeName({ country, city });
  if (!name) return <span className="text-muted">Unknown</span>;
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <Flag code={country} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** How this period compares with the one before it. `null` means there was nothing before. */
export function Delta({ value, unit = '%', days }) {
  const { before } = periodOf(days);
  if (value == null) return <span className="text-[11px] text-muted">None {before}</span>;
  const tone = value === 0 ? 'text-muted' : value > 0 ? 'text-link' : 'text-danger';
  const Icon = value === 0 ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`text-[11px] font-medium inline-flex items-center gap-0.5 ${tone}`}>
      <Icon className="w-3 h-3" />
      {value > 0 ? '+' : ''}
      {value}
      {unit === 'pts' ? ' pts' : '%'} <span className="text-muted font-normal">vs {before}</span>
    </span>
  );
}

export function Kpi({ label, value, icon: Icon, children }) {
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

export function Card({ title, subtitle, icon: Icon, right, children, className = '' }) {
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

export function Empty({ children }) {
  return <div className="text-xs text-muted py-6 text-center">{children}</div>;
}

export function ErrorNote({ children }) {
  return (
    <div role="alert" className="text-xs text-danger bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">
      {children}
    </div>
  );
}

/**
 * A numbered list with a bar per row, longest first: items are { key, label, sessions, flag?, onClick? }.
 * Bars are relative to the first row.
 */
export function RankList({ items }) {
  const max = Math.max(1, ...items.map(i => i.sessions));
  return (
    <ol className="space-y-3 text-xs">
      {items.map((item, i) => (
        <li key={item.key} className="flex items-start gap-3">
          <span className="w-5 shrink-0 text-right text-muted tabular-nums">{i + 1}</span>
          {item.flag && <Flag code={item.flag} />}
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              {item.onClick ? (
                <button onClick={item.onClick} className="font-medium text-ink truncate hover:underline text-left">
                  {item.label}
                </button>
              ) : (
                <span className="font-medium text-ink truncate">{item.label}</span>
              )}
              <span className="shrink-0 text-[11px] text-body tabular-nums">{visits(item.sessions)}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-raised overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.max(2, (item.sessions / max) * 100)}%` }}
              />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
