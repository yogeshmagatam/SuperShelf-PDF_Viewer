import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, List } from 'lucide-react';
import { fetchAnalyticsSessions } from '../../../lib/api';
import { Card, Empty, ErrorNote, Place, formatSeconds, periodOf } from './shared';

const when = iso => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Every reading session in the period, newest first: one row per opening of the viewer. */
export default function SessionsTab({ days, documentId }) {
  const [rows, setRows] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  // Which list is on screen: an answer to an older request must not be mixed into a newer one.
  const listRef = useRef(0);

  useEffect(() => {
    const list = ++listRef.current;
    setRows(null);
    setCursor(null);
    setError('');
    setLoadingMore(false);
    fetchAnalyticsSessions({ days, documentId })
      .then(page => {
        if (list !== listRef.current) return;
        setRows(page.sessions);
        setCursor(page.nextCursor);
      })
      .catch(e => list === listRef.current && setError(e.message || 'Could not load sessions.'));
  }, [days, documentId]);

  const loadMore = async () => {
    const list = listRef.current;
    setLoadingMore(true);
    setError('');
    try {
      const page = await fetchAnalyticsSessions({ days, documentId, cursor });
      if (list !== listRef.current) return;
      setRows(r => [...r, ...page.sessions]);
      setCursor(page.nextCursor);
    } catch (e) {
      if (list === listRef.current) setError(e.message || 'Could not load more sessions.');
    } finally {
      if (list === listRef.current) setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Card
        title="Reading sessions"
        subtitle={`${periodOf(days).past}, newest first. A session is one opening of the viewer; readers are not identified.`}
        icon={List}
      >
        {!rows ? (
          !error && <Empty>Loading sessions…</Empty>
        ) : rows.length === 0 ? (
          <Empty>No reading sessions in this period.</Empty>
        ) : (
          <>
            <div className="overflow-x-auto -mx-1">
              <table className="w-full min-w-[46rem] text-xs">
                <thead>
                  <tr className="text-muted text-left">
                    <th className="px-2 py-2 font-medium">Started</th>
                    <th className="px-2 py-2 font-medium">Document</th>
                    <th className="px-2 py-2 font-medium">Location</th>
                    <th className="px-2 py-2 font-medium">Device</th>
                    <th className="px-2 py-2 font-medium text-right">Pages read</th>
                    <th className="px-2 py-2 font-medium text-right">Reading time</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(s => (
                    <tr key={`${s.documentId}/${s.sessionId}`} className="border-t border-line">
                      <td className="px-2 py-3 whitespace-nowrap text-body tabular-nums">{when(s.startedAt)}</td>
                      <td className="px-2 py-3 max-w-[16rem]">
                        <div className="font-semibold text-ink truncate">{s.title}</div>
                      </td>
                      <td className="px-2 py-3 max-w-[14rem] text-body">
                        <Place country={s.country} city={s.city} />
                      </td>
                      <td className="px-2 py-3 text-body">{s.device || <span className="text-muted">Unknown</span>}</td>
                      <td className="px-2 py-3 text-right tabular-nums text-body whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {s.completed && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-primary" aria-label="Reached the last page" />
                          )}
                          {s.pagesRead} of {s.numPages}
                        </span>
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums font-semibold text-ink">
                        {formatSeconds(s.seconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {cursor && (
              <div className="text-center pt-1">
                <button
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="px-4 py-2 rounded-lg border border-line-strong bg-raised text-xs font-medium text-ink hover:bg-panel-hover disabled:opacity-60"
                >
                  {loadingMore ? 'Loading…' : 'Show more'}
                </button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
