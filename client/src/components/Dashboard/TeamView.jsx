import React, { useEffect, useState, useCallback } from 'react';
import { Users, Webhook, History, Plus, Trash2, Send, Copy, Check, ChevronDown, ChevronRight } from 'lucide-react';
import {
  fetchMembers,
  addMember,
  changeMemberRole,
  removeMember,
  fetchWebhooks,
  fetchWebhookEvents,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  testWebhook,
  fetchWebhookDeliveries,
  fetchAudit
} from '../../lib/api';

const card = 'bg-panel p-6 rounded-xl border border-line space-y-4';
const input =
  'px-3 py-1.5 text-xs bg-sunken border border-line rounded-lg text-white placeholder-muted focus:outline-none focus:border-cerulean';
const primaryBtn =
  'flex items-center gap-1.5 px-3.5 py-1.5 bg-cerulean hover:bg-malibu disabled:opacity-40 text-smoke rounded-lg text-xs font-medium transition';
const ghostBtn =
  'px-2.5 py-1 bg-raised hover:bg-line text-chalice border border-line-strong rounded-lg text-xs transition';

function SectionTitle({ icon: Icon, title, subtitle }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="p-2 rounded-lg bg-raised text-cerulean border border-line-strong">
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <h2 className="font-semibold text-base text-white">{title}</h2>
        <p className="text-xs text-chalice">{subtitle}</p>
      </div>
    </div>
  );
}

function ErrorLine({ message }) {
  return message ? (
    <div className="text-xs text-cerise-soft bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">{message}</div>
  ) : null;
}

// ---------------------------------------------------------------- Members

function Members({ currentUser }) {
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ email: '', role: 'member' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setMembers(await fetchMembers());
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async fn => {
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleAdd = async e => {
    e.preventDefault();
    setBusy(true);
    await run(async () => {
      await addMember({ email: form.email.trim(), role: form.role });
      setForm({ email: '', role: 'member' });
    });
    setBusy(false);
  };

  return (
    <div className={card}>
      <SectionTitle
        icon={Users}
        title="Team"
        subtitle="People who can sign in to this organization. New people sign in with Google using the email you add."
      />
      <ErrorLine message={error} />

      <div className="divide-y divide-line border border-line rounded-lg overflow-hidden bg-sunken">
        {members.map(m => (
          <div key={m.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-white">{m.name || m.email}</div>
              <div className="text-chalice">
                {m.email}
                {m.id === currentUser?.id ? ' (you)' : ''}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={m.role}
                disabled={m.id === currentUser?.id}
                onChange={e => run(() => changeMemberRole(m.id, e.target.value))}
                className={input}
              >
                <option value="admin">Admin</option>
                <option value="member">Member</option>
              </select>
              <button
                disabled={m.id === currentUser?.id}
                onClick={() =>
                  confirm(`Remove ${m.email}? They will be signed out immediately.`) && run(() => removeMember(m.id))
                }
                className="p-1 text-muted hover:text-cerise disabled:opacity-30 disabled:hover:text-muted transition"
                title="Remove from organization"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2">
        <input
          type="email"
          required
          placeholder="person@company.com"
          value={form.email}
          onChange={e => setForm({ ...form, email: e.target.value })}
          className={`${input} w-64`}
        />
        <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} className={input}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <button type="submit" disabled={busy || !form.email} className={primaryBtn}>
          <Plus className="w-3.5 h-3.5" />
          <span>Add person</span>
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- Webhooks

const STATUS_STYLE = {
  delivered: 'text-cerulean',
  retrying: 'text-malibu',
  failed: 'text-cerise',
  pending: 'text-chalice',
  cancelled: 'text-muted'
};

function Deliveries({ hookId }) {
  const [rows, setRows] = useState(null);
  const load = useCallback(
    () =>
      fetchWebhookDeliveries(hookId)
        .then(setRows)
        .catch(() => setRows([])),
    [hookId]
  );
  useEffect(() => {
    load();
  }, [load]);
  if (!rows) return <div className="text-xs text-muted p-3">Loading…</div>;
  return (
    <div className="p-3 space-y-1.5 bg-smoke">
      <div className="flex items-center justify-between text-[11px] text-muted">
        <span>Recent deliveries</span>
        <button onClick={load} className="hover:text-chalice">
          Refresh
        </button>
      </div>
      {rows.length === 0 && <div className="text-xs text-muted">Nothing sent yet. Use “Send test”.</div>}
      {rows.map(d => (
        <div key={d.id} className="flex flex-wrap items-center gap-x-3 text-[11px] font-mono">
          <span className={STATUS_STYLE[d.status] || 'text-chalice'}>{d.status}</span>
          <span className="text-chalice">{d.event}</span>
          <span className="text-muted">{new Date(d.createdAt).toLocaleString()}</span>
          {d.responseStatus && <span className="text-muted">HTTP {d.responseStatus}</span>}
          {d.lastError && d.status !== 'delivered' && <span className="text-cerise-soft/80">{d.lastError}</span>}
        </div>
      ))}
    </div>
  );
}

function Webhooks() {
  const [hooks, setHooks] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ url: '', events: ['lead.captured'] });
  const [secret, setSecret] = useState(null);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setHooks(await fetchWebhooks());
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    fetchWebhookEvents()
      .then(setEvents)
      .catch(() => {});
  }, [load]);

  const run = async fn => {
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleCreate = e => {
    e.preventDefault();
    run(async () => {
      const hook = await createWebhook({ url: form.url.trim(), events: form.events });
      setSecret({ url: hook.url, value: hook.secret });
      setForm({ url: '', events: ['lead.captured'] });
    });
  };

  const toggleEvent = name =>
    setForm(f => ({ ...f, events: f.events.includes(name) ? f.events.filter(x => x !== name) : [...f.events, name] }));

  return (
    <div className={card}>
      <SectionTitle
        icon={Webhook}
        title="Webhooks"
        subtitle="Send new leads and document events to your CRM or automation tool. Each request is signed so you can verify it."
      />
      <ErrorLine message={error} />
      {notice && <div className="text-xs text-malibu">{notice}</div>}

      {secret && (
        <div className="p-4 rounded-lg border border-cerulean/20 bg-cerulean/20 space-y-2 text-xs">
          <div className="font-semibold text-malibu">
            Signing secret for {secret.url}. Copy it now: it will not be shown again.
          </div>
          <div className="flex items-center gap-2">
            <code className="font-mono text-malibu break-all flex-1">{secret.value}</code>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(secret.value);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className={`${ghostBtn} flex items-center gap-1`}
            >
              {copied ? <Check className="w-3 h-3 text-cerulean" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button onClick={() => setSecret(null)} className={ghostBtn}>
              Done
            </button>
          </div>
          <div className="text-chalice">
            Each request carries <code>X-SuperShelf-Signature: t=&lt;time&gt;,v1=&lt;hex&gt;</code>. Compute HMAC-SHA256
            of <code>"&lt;time&gt;.&lt;raw body&gt;"</code> with this secret and compare.
          </div>
        </div>
      )}

      <div className="divide-y divide-line border border-line rounded-lg overflow-hidden bg-sunken">
        {hooks.length === 0 && <div className="p-4 text-xs text-muted">No webhooks yet.</div>}
        {hooks.map(h => (
          <div key={h.id}>
            <div className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <button
                onClick={() => setOpen(open === h.id ? null : h.id)}
                className="flex items-center gap-2 text-left"
              >
                {open === h.id ? (
                  <ChevronDown className="w-3.5 h-3.5 text-muted" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-muted" />
                )}
                <div>
                  <div className="font-mono text-white break-all">{h.url}</div>
                  <div className="text-chalice">
                    {h.events.join(', ')}
                    {h.active ? '' : ' · paused'}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-2">
                <button
                  className={`${ghostBtn} flex items-center gap-1`}
                  onClick={() =>
                    run(async () => {
                      await testWebhook(h.id);
                      setNotice('Test event queued. Open the webhook to see the result.');
                      setTimeout(() => setNotice(''), 4000);
                    })
                  }
                >
                  <Send className="w-3 h-3" />
                  <span>Send test</span>
                </button>
                <button className={ghostBtn} onClick={() => run(() => updateWebhook(h.id, { active: !h.active }))}>
                  {h.active ? 'Pause' : 'Resume'}
                </button>
                <button
                  className="p-1 text-muted hover:text-cerise transition"
                  title="Delete webhook"
                  onClick={() =>
                    confirm('Delete this webhook? Pending deliveries are cancelled.') && run(() => deleteWebhook(h.id))
                  }
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            {open === h.id && <Deliveries hookId={h.id} />}
          </div>
        ))}
      </div>

      <form onSubmit={handleCreate} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            required
            placeholder="https://example.com/supershelf-webhook"
            value={form.url}
            onChange={e => setForm({ ...form, url: e.target.value })}
            className={`${input} flex-1 min-w-64`}
          />
          <button type="submit" disabled={!form.url || form.events.length === 0} className={primaryBtn}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add webhook</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-chalice">
          <span className="text-muted">Send:</span>
          {events.map(name => (
            <label key={name} className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.events.includes(name)} onChange={() => toggleEvent(name)} />
              <span className="font-mono">{name}</span>
            </label>
          ))}
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- Activity

const ACTION_LABELS = {
  'auth.login': 'Signed in',
  'document.upload': 'Uploaded a document',
  'document.update': 'Changed document settings',
  'document.delete': 'Deleted a document',
  'apikey.create': 'Created an API key',
  'apikey.revoke': 'Revoked an API key',
  'member.add': 'Added a team member',
  'member.remove': 'Removed a team member',
  'member.role_change': 'Changed a role',
  'webhook.create': 'Created a webhook',
  'webhook.update': 'Changed a webhook',
  'webhook.delete': 'Deleted a webhook'
};

function describe(entry) {
  const m = entry.meta || {};
  const bits = [];
  if (m.title) bits.push(`“${m.title}”`);
  if (m.name) bits.push(`“${m.name}”`);
  if (m.email) bits.push(m.email);
  if (m.role) bits.push(`as ${m.role}`);
  if (m.method) bits.push(`via ${m.method}`);
  if (m.url) bits.push(m.url);
  if (m.fields) bits.push(m.fields.join(', '));
  if (m.scopes) bits.push(m.scopes.join(', '));
  return bits.join(' · ');
}

function Activity() {
  const [entries, setEntries] = useState([]);
  const [next, setNext] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (before = null) => {
    setLoading(true);
    try {
      const page = await fetchAudit({ limit: 25, before });
      setEntries(prev => (before ? [...prev, ...page.entries] : page.entries));
      setNext(page.next);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className={card}>
      <SectionTitle icon={History} title="Activity" subtitle="Who did what in this organization, newest first." />
      <ErrorLine message={error} />
      <div className="divide-y divide-line border border-line rounded-lg overflow-hidden bg-sunken">
        {!loading && entries.length === 0 && <div className="p-4 text-xs text-muted">No activity yet.</div>}
        {entries.map(e => (
          <div key={e.id} className="p-3 flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <div>
              <span className="text-white font-medium">{ACTION_LABELS[e.action] || e.action}</span>
              {describe(e) && <span className="text-chalice"> · {describe(e)}</span>}
              <div className="text-muted">
                {e.actorLabel}
                {e.ip ? ` · ${e.ip}` : ''}
              </div>
            </div>
            <div className="text-muted font-mono">{new Date(e.createdAt).toLocaleString()}</div>
          </div>
        ))}
      </div>
      {next && (
        <button onClick={() => load(next)} disabled={loading} className={ghostBtn}>
          {loading ? 'Loading…' : 'Load older activity'}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Page

export default function TeamView({ user }) {
  return (
    <div className="space-y-8 animate-fade-in text-white">
      <div>
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Team & Activity</h1>
        <p className="text-xs text-chalice mt-0.5">
          Manage who has access, connect other tools, and review what has changed
        </p>
      </div>
      <Members currentUser={user} />
      <Webhooks />
      <Activity />
    </div>
  );
}
