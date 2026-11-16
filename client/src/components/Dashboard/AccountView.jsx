import React, { useCallback, useEffect, useState } from 'react';
import { Download, ShieldCheck, Trash2, UserX } from 'lucide-react';
import {
  fetchOrganization,
  requestOrgDeletion,
  cancelOrgDeletion,
  eraseLeadsByEmail,
  ORG_EXPORT_URL
} from '../../lib/api';

const card = 'bg-panel p-6 rounded-xl border border-line space-y-4';
const input =
  'px-3 py-1.5 text-xs bg-sunken border border-line rounded-lg text-ink placeholder-muted focus:outline-none focus:border-cerulean';
const primaryBtn =
  'px-3.5 py-1.5 bg-primary hover:bg-primary-hover disabled:opacity-40 text-on-primary rounded-lg text-xs font-medium transition';
const ghostBtn =
  'px-3 py-1.5 bg-raised hover:bg-line text-body border border-line-strong rounded-lg text-xs transition';
const dangerBtn =
  'px-3.5 py-1.5 bg-cerise/80 hover:bg-cerise/80 disabled:opacity-40 text-ink rounded-lg text-xs font-medium transition';

function Title({ icon: Icon, title, subtitle }) {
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

function Message({ error, ok }) {
  if (!error && !ok) return null;
  const cls = error ? 'text-danger bg-cerise/10 border-cerise/30' : 'text-link bg-cerulean/20 border-cerulean/20';
  return <div className={`text-xs border rounded-lg px-3 py-2 ${cls}`}>{error || ok}</div>;
}

function DataAndPrivacy() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const erase = async e => {
    e.preventDefault();
    setError('');
    setOk('');
    if (!window.confirm(`Permanently erase every lead submitted by ${email}? This cannot be undone.`)) return;
    try {
      const { removed } = await eraseLeadsByEmail(email.trim());
      setOk(removed ? `Erased ${removed} lead${removed === 1 ? '' : 's'}.` : 'No leads were found for that email.');
      setEmail('');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className={card}>
      <Title
        icon={ShieldCheck}
        title="Your data and privacy"
        subtitle="Export everything, or erase a person's data when they ask."
      />

      <div className="flex flex-wrap items-center gap-3">
        <a href={ORG_EXPORT_URL} className={`${primaryBtn} inline-flex items-center gap-1.5`} download>
          <Download className="w-3.5 h-3.5" /> Export all data (ZIP)
        </a>
        <span className="text-[11px] text-muted">
          Documents, leads, analytics, members, settings and the activity log. Up to 5 exports an hour.
        </span>
      </div>

      <form onSubmit={erase} className="space-y-2 pt-2 border-t border-line">
        <div className="flex items-center gap-2 text-sm text-ink font-medium pt-3">
          <UserX className="w-4 h-4 text-body" /> Erase a reader's data
        </div>
        <p className="text-[11px] text-muted">
          When someone asks you to delete the details they gave on a lead form, enter their email here. This removes all
          their leads in this organization.
        </p>
        <div className="flex gap-2">
          <input
            className={`${input} flex-1`}
            type="email"
            required
            placeholder="reader@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <button type="submit" className={dangerBtn}>
            Erase
          </button>
        </div>
        <Message error={error} ok={ok} />
      </form>

      <div className="flex flex-wrap gap-4 text-xs pt-2 border-t border-line">
        {[
          ['/legal/privacy', 'Privacy Policy'],
          ['/legal/terms', 'Terms & Conditions'],
          ['/legal/dpa', 'Data Processing Addendum'],
          ['/legal/subprocessors', 'Sub-processors']
        ].map(([href, label]) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="text-link underline mt-3">
            {label}
          </a>
        ))}
      </div>
    </div>
  );
}

function DangerZone() {
  const [org, setOrg] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [immediate, setImmediate] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(
    () =>
      fetchOrganization()
        .then(setOrg)
        .catch(e => setError(e.message)),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!org) return null;

  const schedule = async e => {
    e.preventDefault();
    setError('');
    try {
      const r = await requestOrgDeletion(confirm, immediate);
      setOk(r.message);
      setConfirm('');
      if (immediate) setTimeout(() => window.location.reload(), 4000);
      else load();
    } catch (err) {
      setError(err.message);
    }
  };

  const cancel = async () => {
    setError('');
    try {
      await cancelOrgDeletion();
      setOk('Deletion cancelled.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className={`${card} border-cerise/30`}>
      <Title
        icon={Trash2}
        title="Delete this organization"
        subtitle="Erases all documents, leads, analytics and accounts."
      />
      <Message error={error} ok={ok} />

      {org.deletionScheduledFor ? (
        <div className="space-y-2">
          <p className="text-sm text-danger">
            Deletion is scheduled for {new Date(org.deletionScheduledFor).toLocaleString()}. Export your data before
            then.
          </p>
          <button className={ghostBtn} onClick={cancel}>
            Cancel deletion
          </button>
        </div>
      ) : (
        <form onSubmit={schedule} className="space-y-2">
          <p className="text-[11px] text-muted">
            This cannot be undone once it runs. Your subscription is cancelled right away. Deletion runs after a grace
            period (14 days by default) so you can change your mind. Copies in encrypted backups are gone within 35
            days.
          </p>
          <input
            className={`${input} w-full`}
            placeholder={`Type "${org.name}" to confirm`}
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
          />
          <label className="flex items-center gap-2 text-[11px] text-body">
            <input type="checkbox" checked={immediate} onChange={e => setImmediate(e.target.checked)} />
            Skip the grace period and erase immediately
          </label>
          <button type="submit" className={dangerBtn} disabled={confirm !== org.name}>
            Delete organization
          </button>
        </form>
      )}
    </div>
  );
}

export default function AccountView() {
  return (
    <div className="space-y-6 max-w-5xl">
      <DataAndPrivacy />
      <DangerZone />
    </div>
  );
}
