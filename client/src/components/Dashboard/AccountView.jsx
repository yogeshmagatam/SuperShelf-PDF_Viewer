import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Download, ShieldCheck, Trash2, UserX } from 'lucide-react';
import {
  fetchBilling,
  fetchOrganization,
  startCheckout,
  openBillingPortal,
  cancelSubscription,
  requestOrgDeletion,
  cancelOrgDeletion,
  eraseLeadsByEmail,
  ORG_EXPORT_URL
} from '../../lib/api';

const card = 'bg-panel p-6 rounded-xl border border-line space-y-4';
const input =
  'px-3 py-1.5 text-xs bg-sunken border border-line rounded-lg text-white placeholder-muted focus:outline-none focus:border-cerulean';
const primaryBtn =
  'px-3.5 py-1.5 bg-cerulean hover:bg-malibu disabled:opacity-40 text-smoke rounded-lg text-xs font-medium transition';
const ghostBtn =
  'px-3 py-1.5 bg-raised hover:bg-line text-chalice border border-line-strong rounded-lg text-xs transition';
const dangerBtn =
  'px-3.5 py-1.5 bg-cerise/80 hover:bg-cerise/80 disabled:opacity-40 text-white rounded-lg text-xs font-medium transition';

const fmtBytes = b => {
  if (b === null) return 'Unlimited';
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1)} GB`;
  return `${Math.round(b / 1024 ** 2)} MB`;
};
const fmtLimit = v => (v === null ? 'Unlimited' : v.toLocaleString());

function Title({ icon: Icon, title, subtitle }) {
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

function Message({ error, ok }) {
  if (!error && !ok) return null;
  const cls = error
    ? 'text-cerise-soft bg-cerise/10 border-cerise/30'
    : 'text-malibu bg-cerulean/20 border-cerulean/20';
  return <div className={`text-xs border rounded-lg px-3 py-2 ${cls}`}>{error || ok}</div>;
}

function UsageBar({ label, used, limit, format = v => v.toLocaleString() }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 100 ? 'bg-cerise' : pct >= 80 ? 'bg-malibu' : 'bg-cerulean';
  return (
    <div>
      <div className="flex justify-between text-xs text-chalice mb-1">
        <span>{label}</span>
        <span>
          {format(used)} of {limit === null ? 'Unlimited' : format(limit)}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-line overflow-hidden">
        <div className={`h-full ${tone}`} style={{ width: limit === null ? '4%' : `${pct}%` }} />
      </div>
    </div>
  );
}

function Plan() {
  const [billing, setBilling] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(
    () =>
      fetchBilling()
        .then(setBilling)
        .catch(e => setError(e.message)),
    []
  );
  useEffect(() => {
    load();
    if (new URLSearchParams(window.location.search).get('billing') === 'success') {
      setOk('Thank you! Your plan will update in a few moments.');
      setTimeout(load, 4000);
    }
  }, [load]);

  const act = async (id, fn, after) => {
    setError('');
    setOk('');
    setBusy(id);
    try {
      const result = await fn();
      if (result?.url) window.location.assign(result.url);
      else {
        setOk(after || 'Done.');
        setTimeout(load, 3000);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  if (!billing) return <div className={card}>{error ? <Message error={error} /> : 'Loading plan…'}</div>;
  const { current, usage, plans } = billing;
  const limits = current.plan.limits;

  return (
    <div className={card}>
      <Title
        icon={CreditCard}
        title="Plan and usage"
        subtitle={`You are on the ${current.plan.name} plan${current.status === 'past_due' ? ' (payment failed)' : ''}.`}
      />
      <Message error={error} ok={ok} />
      {current.status === 'past_due' && (
        <Message error="Your last payment did not go through. Update your payment method to keep your plan." />
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <UsageBar label="Documents" used={usage.documents} limit={limits.documents} />
        <UsageBar label="Storage" used={usage.storageBytes} limit={limits.storageBytes} format={fmtBytes} />
        <UsageBar label="Team members" used={usage.members} limit={limits.members} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-2">
        {plans.map(p => {
          const isCurrent = p.key === current.plan.key;
          return (
            <div
              key={p.key}
              className={`rounded-xl border p-4 space-y-2 ${isCurrent ? 'border-cerulean bg-cerulean/5' : 'border-line-strong'}`}
            >
              <div className="font-semibold text-white text-sm">{p.name}</div>
              <div className="text-white text-lg font-bold">
                {p.priceUsd === 0 ? 'Free' : `$${p.priceUsd}`}
                {p.priceUsd > 0 && <span className="text-xs font-normal text-chalice"> /month</span>}
              </div>
              {p.priceInr > 0 && <div className="text-[11px] text-muted">or ₹{p.priceInr.toLocaleString()} /month</div>}
              <ul className="text-[11px] text-chalice space-y-0.5">
                <li>{fmtLimit(p.limits.documents)} documents</li>
                <li>{fmtBytes(p.limits.storageBytes)} storage</li>
                <li>
                  {fmtLimit(p.limits.members)} team member{p.limits.members === 1 ? '' : 's'}
                </li>
              </ul>
              {isCurrent ? (
                <div className="text-[11px] text-malibu">Current plan</div>
              ) : p.key !== 'free' && billing.billingEnabled ? (
                <button
                  className={primaryBtn}
                  disabled={Boolean(busy)}
                  onClick={() => act(p.key, () => startCheckout(p.key), 'Plan change requested.')}
                >
                  {busy === p.key ? 'Please wait…' : current.hasSubscription ? 'Switch to this plan' : 'Choose plan'}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {billing.billingEnabled && current.hasSubscription && (
        <div className="flex flex-wrap gap-2 pt-1">
          {billing.manage === 'portal' && (
            <button className={ghostBtn} disabled={Boolean(busy)} onClick={() => act('portal', openBillingPortal)}>
              Manage billing, invoices and cancellation
            </button>
          )}
          {billing.manage === 'cancel' && (
            <button
              className={ghostBtn}
              disabled={Boolean(busy)}
              onClick={() =>
                window.confirm('Stop renewing at the end of this period?') &&
                act('cancel', cancelSubscription, 'Your plan will not renew.')
              }
            >
              Cancel renewal
            </button>
          )}
          {current.periodEnd && (
            <span className="text-[11px] text-muted self-center">
              Current period ends {new Date(current.periodEnd).toLocaleDateString()}
            </span>
          )}
        </div>
      )}
      {!billing.billingEnabled && current.plan.key !== 'internal' && (
        <p className="text-xs text-muted">Online payment is not enabled yet. Contact us to upgrade.</p>
      )}
    </div>
  );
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
        <div className="flex items-center gap-2 text-sm text-white font-medium pt-3">
          <UserX className="w-4 h-4 text-chalice" /> Erase a reader's data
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
          ['/legal/terms', 'Terms of Service'],
          ['/legal/dpa', 'Data Processing Addendum'],
          ['/legal/subprocessors', 'Sub-processors']
        ].map(([href, label]) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="text-cerulean underline mt-3">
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
          <p className="text-sm text-cerise-soft">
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
          <label className="flex items-center gap-2 text-[11px] text-chalice">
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
      <Plan />
      <DataAndPrivacy />
      <DangerZone />
    </div>
  );
}
