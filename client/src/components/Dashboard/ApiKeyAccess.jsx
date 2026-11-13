import React, { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { createApiKey, deleteApiKey, fetchApiKeyActivity, fetchApiKeyAudit, updateApiKey } from '../../lib/api';

const REFRESH_MS = 60_000;

const STATUS = {
  active: { label: 'Connected', cls: 'bg-cerulean/15 text-link border-cerulean/40' },
  idle: { label: 'Idle', cls: 'bg-raised text-body border-line-strong' },
  never_used: { label: 'Never used', cls: 'bg-raised text-muted border-line-strong' }
};

/** "3 min ago", "2 h ago", "5 d ago". */
function ago(value) {
  if (!value) return 'never';
  const s = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function Tile({ label, value, hint }) {
  return (
    <div className="rounded-lg border border-line bg-sunken px-4 py-3">
      <div className="text-[11px] text-body">{label}</div>
      <div className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{value}</div>
      {hint && <div className="text-[10px] text-muted mt-0.5">{hint}</div>}
    </div>
  );
}

/** Create a client key, or edit one's name and permissions. */
function KeyDialog({ mode, apiKey, scopeInfo, onClose, onSaved }) {
  const [name, setName] = useState(apiKey?.name || '');
  const [scopes, setScopes] = useState(apiKey?.scopes || scopeInfo.map(s => s.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toggle = id => setScopes(cur => (cur.includes(id) ? cur.filter(s => s !== id) : [...cur, id]));

  const submit = async e => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Enter the client’s name.');
    if (scopes.length === 0) return setError('Choose at least one permission.');
    try {
      setBusy(true);
      const saved =
        mode === 'create'
          ? await createApiKey(name.trim(), scopes)
          : await updateApiKey(apiKey.id, { name: name.trim(), scopes });
      onSaved(saved, mode);
    } catch (err) {
      setError(err.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-smoke/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={submit}
        className="w-full max-w-md bg-panel border border-line rounded-xl shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-base font-bold text-ink">
              {mode === 'create' ? 'Add a client key' : 'Edit client access'}
            </h3>
            <p className="text-xs text-body mt-1">
              {mode === 'create'
                ? 'One key per client. It gets only the permissions you tick.'
                : 'Changes apply to the client’s very next request. The client cannot change these itself.'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-muted hover:text-ink" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="block text-xs font-medium text-body">
          Client name
          <input
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={100}
            placeholder="e.g. University LMS"
            className="mt-1 w-full px-3 py-2 bg-sunken border border-line rounded-lg text-sm text-ink placeholder-muted focus:outline-none focus:border-cerulean"
          />
        </label>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-body mb-1">Permissions</legend>
          {scopeInfo.map(s => (
            <label
              key={s.id}
              className="flex items-start gap-2.5 p-3 rounded-lg border border-line bg-sunken cursor-pointer"
            >
              <input
                type="checkbox"
                checked={scopes.includes(s.id)}
                onChange={() => toggle(s.id)}
                className="mt-0.5 rounded border-line text-cerulean focus:ring-0"
              />
              <span>
                <span className="block text-sm font-semibold text-ink">
                  {s.label} <span className="font-mono text-[11px] text-muted font-normal">{s.id}</span>
                </span>
                <span className="block text-xs text-body mt-0.5">{s.description}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {error && (
          <div className="text-xs text-danger bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">{error}</div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-body border border-line-strong rounded-lg hover:text-ink"
          >
            Cancel
          </button>
          <button
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold bg-primary hover:bg-primary-hover text-on-primary rounded-lg disabled:opacity-50"
          >
            {busy ? 'Saving…' : mode === 'create' ? 'Create key' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Where one client connects from, and what it asked for. */
function KeyDetails({ keyId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetchApiKeyActivity(keyId)
      .then(d => live && setData(d))
      .catch(e => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [keyId]);

  if (error) return <div className="p-4 text-xs text-danger">{error}</div>;
  if (!data) return <div className="p-4 text-xs text-muted">Loading…</div>;
  return (
    <div className="p-4 space-y-4 bg-panel border-t border-line">
      <div>
        <div className="text-[11px] font-semibold text-body mb-1.5">
          Connections in the last 30 days ({data.sources.length})
        </div>
        {data.sources.length === 0 ? (
          <div className="text-xs text-muted">No requests yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left">
              <thead className="text-muted">
                <tr>
                  <th className="py-1 pr-3 font-medium">IP address</th>
                  <th className="py-1 pr-3 font-medium">Software</th>
                  <th className="py-1 pr-3 font-medium">First seen</th>
                  <th className="py-1 pr-3 font-medium">Last seen</th>
                  <th className="py-1 pr-3 font-medium text-right">Requests</th>
                  <th className="py-1 font-medium text-right">Refused</th>
                </tr>
              </thead>
              <tbody className="text-body">
                {data.sources.map(s => (
                  <tr key={`${s.ip}|${s.userAgent}`} className="border-t border-line">
                    <td className="py-1.5 pr-3 font-mono">{s.ip || 'unknown'}</td>
                    <td className="py-1.5 pr-3 max-w-[16rem] truncate" title={s.userAgent}>
                      {s.userAgent || 'unknown'}
                    </td>
                    <td className="py-1.5 pr-3">{ago(s.firstSeen)}</td>
                    <td className="py-1.5 pr-3">{ago(s.lastSeen)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{s.requests}</td>
                    <td className={`py-1.5 text-right tabular-nums ${s.denied ? 'text-danger font-semibold' : ''}`}>
                      {s.denied}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <div className="text-[11px] font-semibold text-body mb-1.5">Recent requests</div>
        {data.requests.length === 0 ? (
          <div className="text-xs text-muted">Nothing yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left">
              <tbody className="text-body">
                {data.requests.map((r, i) => (
                  <tr key={i} className="border-t border-line first:border-0">
                    <td className="py-1.5 pr-3 whitespace-nowrap text-muted">{new Date(r.at).toLocaleString()}</td>
                    <td className="py-1.5 pr-3 font-mono">
                      {r.method} {r.path}
                    </td>
                    <td className={`py-1.5 pr-3 font-mono ${r.status >= 400 ? 'text-danger font-semibold' : ''}`}>
                      {r.status}
                    </td>
                    <td className="py-1.5 font-mono text-muted">{r.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ApiKeyAccess({ user = null }) {
  const isAdmin = user?.role === 'admin';
  const [audit, setAudit] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState(null); // { mode, apiKey }
  const [newKey, setNewKey] = useState(null); // the full key, shown once
  const [copied, setCopied] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try {
      setAudit(await fetchApiKeyAudit());
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Could not load the access audit.');
    }
  }, []);

  // Fresh numbers: on open, every minute, and when the tab is shown again.
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const onSaved = async (saved, mode) => {
    setDialog(null);
    if (mode === 'create') setNewKey(saved);
    await load();
  };

  const revoke = async k => {
    if (
      !confirm(
        `Revoke the key for “${k.name}”? That client is disconnected immediately and cannot be reconnected with this key.`
      )
    )
      return;
    try {
      await deleteApiKey(k.id);
      if (openId === k.id) setOpenId(null);
      await load();
    } catch (err) {
      alert(err.message || 'Failed to revoke key');
    }
  };

  const copy = text => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const scopeInfo = audit?.availableScopes || [];
  const scopeLabel = id => scopeInfo.find(s => s.id === id)?.label || id;
  const summary = audit?.summary;

  return (
    <div className="bg-panel p-6 rounded-xl border border-line space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-raised text-link border border-line-strong">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-base text-ink">API Keys & Client Access</h2>
            <p className="text-xs text-body">
              One key per client, each with its own permissions. Only administrators here can change them; a client
              cannot.
            </p>
          </div>
        </div>
        {isAdmin ? (
          <button
            onClick={() => setDialog({ mode: 'create' })}
            disabled={!audit}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded-lg text-xs font-medium transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add client key</span>
          </button>
        ) : (
          <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-raised text-body border border-line-strong">
            Admin Privilege Required
          </span>
        )}
      </div>

      {loadError && (
        <div className="text-xs text-danger bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">{loadError}</div>
      )}

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Tile label="Keys issued" value={summary.keys} hint="one per client" />
          <Tile
            label="Clients connected"
            value={summary.clientsConnected}
            hint={`used in the last ${audit.window.activeHours} h`}
          />
          <Tile label="Never used" value={summary.neverUsedKeys} hint="issued, no request yet" />
          <Tile label="Refused requests" value={summary.denied30d} hint="last 30 days: bad key or no permission" />
        </div>
      )}

      {newKey && (
        <div className="p-4 rounded-lg border border-cerulean/40 bg-cerulean/10 space-y-2 text-xs">
          <div className="font-semibold text-link">
            Key for “{newKey.name}” created. Copy it now and give it to that client: it will not be shown again.
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <code className="font-mono text-ink break-all flex-1">{newKey.key}</code>
            <div className="flex gap-2">
              <button
                onClick={() => copy(newKey.key)}
                className="px-2.5 py-1 bg-raised hover:bg-line text-body border border-line-strong rounded-lg text-xs flex items-center gap-1 transition"
              >
                {copied ? <Check className="w-3 h-3 text-link" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy Key'}</span>
              </button>
              <button
                onClick={() => setNewKey(null)}
                className="px-2.5 py-1 text-body hover:text-ink border border-line-strong rounded-lg text-xs transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="divide-y divide-line border border-line rounded-lg overflow-hidden bg-sunken">
        {audit && audit.keys.length === 0 && (
          <div className="p-4 text-xs text-muted">
            No client keys yet. Add one for each system that connects to SuperShelf.
          </div>
        )}
        {!audit && !loadError && <div className="p-4 text-xs text-muted">Loading…</div>}
        {(audit?.keys || []).map(k => {
          const st = STATUS[k.status];
          const open = openId === k.id;
          return (
            <div key={k.id}>
              <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink text-sm">{k.name}</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${st.cls}`}>
                      {st.label}
                    </span>
                    <span className="font-mono text-link">{k.keyPreview}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {k.scopes.map(s => (
                      <span
                        key={s}
                        className="px-1.5 py-0.5 rounded bg-raised border border-line-strong text-body"
                        title={s}
                      >
                        {scopeLabel(s)}
                      </span>
                    ))}
                  </div>
                  <div className="text-muted">
                    Last seen {ago(k.lastSeenAt)}
                    {k.status !== 'never_used' && (
                      <>
                        {' · '}
                        {k.requests24h} requests today · {k.requests30d} in 30 days · {k.sources30d} connection
                        {k.sources30d === 1 ? '' : 's'}
                        {k.denied30d > 0 && <span className="text-danger font-semibold"> · {k.denied30d} refused</span>}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setOpenId(open ? null : k.id)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-body border border-line-strong rounded-lg hover:text-ink hover:bg-raised"
                    aria-expanded={open}
                  >
                    Activity {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => setDialog({ mode: 'edit', apiKey: k })}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-body border border-line-strong rounded-lg hover:text-ink hover:bg-raised"
                      >
                        <Pencil className="w-3 h-3" /> Permissions
                      </button>
                      <button
                        onClick={() => revoke(k)}
                        className="p-1.5 text-muted hover:text-danger transition"
                        title="Revoke key"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              {open && <KeyDetails keyId={k.id} />}
            </div>
          );
        })}
      </div>

      {audit && (
        <p className="text-[11px] text-muted">
          “Connected” means the key made a request in the last {audit.window.activeHours} hours. A connection is one IP
          address plus one piece of software. Request history is kept for {audit.window.logDays} days.
        </p>
      )}

      {dialog && (
        <KeyDialog
          mode={dialog.mode}
          apiKey={dialog.apiKey}
          scopeInfo={scopeInfo}
          onClose={() => setDialog(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
