import React, { useEffect, useState, useCallback } from 'react';
import { Users, History, Plus, Trash2, KeyRound } from 'lucide-react';
import { fetchMembers, addMember, changeMemberRole, removeMember, setMemberPassword, fetchAudit } from '../../lib/api';

const MIN_PASSWORD = 12;

const card = 'bg-panel p-6 rounded-xl border border-line space-y-4';
const input =
  'px-3 py-1.5 text-xs bg-sunken border border-line rounded-lg text-ink placeholder-muted focus:outline-none focus:border-cerulean';
const primaryBtn =
  'flex items-center gap-1.5 px-3.5 py-1.5 bg-primary hover:bg-primary-hover disabled:opacity-40 text-on-primary rounded-lg text-xs font-medium transition';
const ghostBtn =
  'px-2.5 py-1 bg-raised hover:bg-line text-body border border-line-strong rounded-lg text-xs transition';

function SectionTitle({ icon: Icon, title, subtitle }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="p-2 rounded-lg bg-raised text-link border border-line-strong">
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <h2 className="font-semibold text-base text-ink">{title}</h2>
        <p className="text-xs text-body">{subtitle}</p>
      </div>
    </div>
  );
}

function ErrorLine({ message }) {
  return message ? (
    <div className="text-xs text-danger bg-cerise/10 border border-cerise/30 rounded-lg px-3 py-2">{message}</div>
  ) : null;
}

// ---------------------------------------------------------------- Members

function Members({ currentUser }) {
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ email: '', role: 'member', password: '' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  // The member whose "Set password" box is open, and what has been typed into it.
  const [pwFor, setPwFor] = useState(null);
  const [pwValue, setPwValue] = useState('');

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
    setNotice('');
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
      const email = form.email.trim();
      await addMember({ email, role: form.role, ...(form.password ? { password: form.password } : {}) });
      setForm({ email: '', role: 'member', password: '' });
      setNotice(
        form.password
          ? `Added ${email}. Share the password with them privately; they sign in with it.`
          : `Added ${email}. They sign in with their existing SuperShelf password.`
      );
    });
    setBusy(false);
  };

  const handleSetPassword = async (e, m) => {
    e.preventDefault();
    await run(async () => {
      await setMemberPassword(m.id, pwValue);
      setPwFor(null);
      setPwValue('');
      setNotice(`Password set for ${m.email}. They were signed out and can now sign in with it.`);
    });
  };

  return (
    <div className={card}>
      <SectionTitle
        icon={Users}
        title="Team"
        subtitle="People who can sign in to this organization with a password you set for them."
      />
      <ErrorLine message={error} />
      {notice && (
        <div className="text-xs border rounded-lg px-3 py-2 text-link bg-cerulean/20 border-cerulean/20">{notice}</div>
      )}

      <div className="divide-y divide-line border border-line rounded-lg overflow-hidden bg-sunken">
        {members.map(m => (
          <div key={m.id} className="p-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-ink">{m.name || m.email}</div>
                <div className="text-body">
                  {m.email}
                  {m.id === currentUser?.id ? ' (you)' : ''}
                </div>
                <div className="text-muted">
                  {m.hasPassword ? 'Password sign-in' : 'No password yet: set one so they can sign in'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {m.id !== currentUser?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setPwFor(pwFor === m.id ? null : m.id);
                      setPwValue('');
                    }}
                    className={`${ghostBtn} flex items-center gap-1`}
                    title="Set a password this person can sign in with"
                  >
                    <KeyRound className="w-3 h-3" />
                    {m.hasPassword ? 'Reset password' : 'Set password'}
                  </button>
                )}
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
                  className="p-1 text-muted hover:text-danger disabled:opacity-30 disabled:hover:text-muted transition"
                  title="Remove from organization"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            {pwFor === m.id && (
              <form onSubmit={e => handleSetPassword(e, m)} className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  autoComplete="new-password"
                  autoFocus
                  required
                  minLength={MIN_PASSWORD}
                  placeholder={`New password (at least ${MIN_PASSWORD} characters)`}
                  value={pwValue}
                  onChange={e => setPwValue(e.target.value)}
                  className={`${input} w-72`}
                />
                <button type="submit" disabled={pwValue.length < MIN_PASSWORD} className={primaryBtn}>
                  Save password
                </button>
                <button type="button" onClick={() => setPwFor(null)} className={ghostBtn}>
                  Cancel
                </button>
                <span className="text-muted basis-full">They will be signed out and must use the new password.</span>
              </form>
            )}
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
        <input
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          placeholder={`Initial password (${MIN_PASSWORD}+ characters)`}
          value={form.password}
          onChange={e => setForm({ ...form, password: e.target.value })}
          className={`${input} w-64`}
        />
        <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} className={input}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <button
          type="submit"
          disabled={busy || !form.email || (form.password.length > 0 && form.password.length < MIN_PASSWORD)}
          className={primaryBtn}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add person</span>
        </button>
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
  'document.move': 'Moved a document into this organization',
  'apikey.create': 'Created an API key',
  'apikey.revoke': 'Revoked an API key',
  'member.add': 'Added a team member',
  'member.remove': 'Removed a team member',
  'member.role_change': 'Changed a role',
  'member.password_set': 'Set a member’s password',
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
              <span className="text-ink font-medium">{ACTION_LABELS[e.action] || e.action}</span>
              {describe(e) && <span className="text-body"> · {describe(e)}</span>}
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
    <div className="space-y-8 animate-fade-in text-ink">
      <div>
        <h1 className="text-2xl font-extrabold text-ink tracking-tight">Team & Activity</h1>
        <p className="text-xs text-body mt-0.5">
          Manage who has access, connect other tools, and review what has changed
        </p>
      </div>
      <Members currentUser={user} />
      <Activity />
    </div>
  );
}
