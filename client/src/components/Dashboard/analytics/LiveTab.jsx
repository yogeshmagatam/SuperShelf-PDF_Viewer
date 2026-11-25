import React, { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { fetchLiveVisitors } from '../../../lib/api';
import { Card, Empty, ErrorNote, Place, formatSeconds, num } from './shared';

const REFRESH_MS = 10_000;

/** Who has a document open right now. Refreshes itself while this browser tab is visible. */
export default function LiveTab() {
  const [visitors, setVisitors] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const v = await fetchLiveVisitors();
        if (!live) return;
        setVisitors(v);
        setError('');
      } catch (e) {
        if (live) setError(e.message || 'Could not load live visitors.');
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  const count = visitors?.length || 0;
  return (
    <div className="space-y-4">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Card
        title="Live visitors"
        subtitle="Who has a document open right now. Updates every few seconds."
        icon={Radio}
        right={
          visitors && (
            <div className="flex items-center gap-2 text-xs text-body" aria-live="polite">
              <span
                className={`w-2 h-2 rounded-full ${count ? 'bg-cerulean animate-pulse motion-reduce:animate-none' : 'bg-chalice'}`}
                aria-hidden="true"
              />
              <span>
                <span className="font-semibold text-ink tabular-nums">{num(count)}</span> reading now
              </span>
            </div>
          )
        }
      >
        {!visitors ? (
          !error && <Empty>Loading live visitors…</Empty>
        ) : count === 0 ? (
          <Empty>Nobody is reading right now. A reader appears here within seconds of opening a document.</Empty>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[40rem] text-xs">
              <thead>
                <tr className="text-muted text-left">
                  <th className="px-2 py-2 font-medium">Document</th>
                  <th className="px-2 py-2 font-medium">Location</th>
                  <th className="px-2 py-2 font-medium">Device</th>
                  <th className="px-2 py-2 font-medium text-right">On page</th>
                  <th className="px-2 py-2 font-medium text-right">Open for</th>
                </tr>
              </thead>
              <tbody>
                {visitors.map(v => (
                  <tr key={`${v.documentId}/${v.sessionId}`} className="border-t border-line">
                    <td className="px-2 py-3 max-w-[18rem]">
                      <div className="font-semibold text-ink truncate">{v.title}</div>
                    </td>
                    <td className="px-2 py-3 max-w-[14rem] text-body">
                      <Place country={v.country} city={v.city} />
                    </td>
                    <td className="px-2 py-3 text-body">{v.device || <span className="text-muted">Unknown</span>}</td>
                    <td className="px-2 py-3 text-right tabular-nums text-body">
                      {v.page ? `${v.page} of ${v.numPages}` : '–'}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums font-semibold text-ink">
                      {formatSeconds(v.readingSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
