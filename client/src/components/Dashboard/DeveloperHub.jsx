import React, { useState, useEffect } from 'react';
import { Copy, Check, Plus, Trash2, Shield } from 'lucide-react';
import { fetchSigningSecrets, createSigningSecret, deleteSigningSecret } from '../../lib/api';
import ApiKeyAccess from './ApiKeyAccess';

export default function DeveloperHub({ user = null }) {
  const [copiedKey, setCopiedKey] = useState(null); // id of the secret just copied

  // Token signing secret (per organization)
  const [signing, setSigning] = useState(null); // { mode, secrets, platformKeyAcceptedUntil }
  const [newSecret, setNewSecret] = useState(null); // shown once, right after it is generated

  useEffect(() => {
    loadSigning();
  }, []);

  const loadSigning = async () => {
    try {
      setSigning(await fetchSigningSecrets());
    } catch (err) {
      console.error(err);
    }
  };

  const handleGenerateSecret = async () => {
    const rotating = signing?.mode === 'organization';
    const message = rotating
      ? 'Generate a new signing secret? New tokens use it at once. Tokens signed with the previous secret keep working until you revoke it.'
      : 'Generate a signing secret for your organization? New tokens will be signed with it instead of the platform default key.';
    if (!confirm(message)) return;
    try {
      setNewSecret(await createSigningSecret());
      await loadSigning();
    } catch (err) {
      alert(err.message || 'Failed to generate signing secret');
    }
  };

  const handleRevokeSecret = async id => {
    if (!confirm('Revoke this signing secret? Viewing tokens signed with it stop working immediately.')) return;
    try {
      await deleteSigningSecret(id);
      await loadSigning();
    } catch (err) {
      alert(err.message || 'Failed to revoke signing secret');
    }
  };

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="space-y-8 animate-fade-in text-ink">
      {/* Top Header */}
      <div>
        <h1 className="text-2xl font-extrabold text-ink tracking-tight">API & Keys</h1>
        <p className="text-xs text-body mt-0.5">
          Manage the API keys and token-signing secret your backend uses to open private documents.{' '}
          <a href="/api/docs" target="_blank" rel="noreferrer" className="text-link hover:text-link-hover underline">
            API reference
          </a>
        </p>
      </div>

      {/* API keys: one per client, with a per-client access audit */}
      <ApiKeyAccess user={user} />

      {/* 5. Token signing secret */}
      <div className="bg-panel p-6 rounded-xl border border-line space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-raised text-link border border-line-strong">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-ink">Token Signing Secret</h2>
              <p className="text-xs text-body">
                {signing?.mode === 'organization'
                  ? 'Viewing tokens for your documents are signed with your organization’s own secret.'
                  : 'Viewing tokens are signed with the platform default key. Generate your own to isolate your organization.'}
              </p>
            </div>
          </div>

          {user?.role === 'admin' ? (
            <button
              onClick={handleGenerateSecret}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded-lg text-xs font-medium transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{signing?.mode === 'organization' ? 'Rotate Secret' : 'Generate Secret'}</span>
            </button>
          ) : (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-raised text-body border border-line-strong">
              Admin Privilege Required
            </span>
          )}
        </div>

        {newSecret && (
          <div className="p-4 rounded-lg border border-cerulean/20 bg-cerulean/20 space-y-2 text-xs">
            <div className="font-semibold text-link">
              New signing secret created. Copy it now: it will not be shown again.
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <code className="font-mono text-link break-all flex-1">{newSecret.secret}</code>
              <div className="flex gap-2">
                <button
                  onClick={() => copyToClipboard(newSecret.secret, newSecret.id)}
                  className="px-2.5 py-1 bg-raised hover:bg-line text-body border border-line-strong rounded-lg text-xs flex items-center gap-1 transition"
                >
                  {copiedKey === newSecret.id ? <Check className="w-3 h-3 text-link" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === newSecret.id ? 'Copied' : 'Copy Secret'}</span>
                </button>
                <button
                  onClick={() => setNewSecret(null)}
                  className="px-2.5 py-1 text-body hover:text-ink border border-line-strong rounded-lg text-xs transition"
                >
                  Done
                </button>
              </div>
            </div>
            <p className="text-body">
              You only need it if you sign tokens yourself. Tokens minted through the API with your API key use it
              automatically.
            </p>
          </div>
        )}

        {signing?.unreadable > 0 && (
          <div className="p-4 rounded-lg border border-cerise/30 bg-cerise/10 text-xs space-y-1" role="alert">
            <div className="font-semibold text-danger">
              {signing.unreadable === 1 ? 'A signing secret' : `${signing.unreadable} signing secrets`} cannot be read.
            </div>
            <p className="text-body leading-relaxed">
              It was encrypted with a platform key (<span className="font-mono">SUPERSHELF_SECRET_KEY</span>) that is no
              longer the one this server uses, usually because <span className="font-mono">server/.env</span> was
              recreated. It is being ignored, and your viewing tokens use the platform default key, so nothing is
              broken. Revoke it below, then generate a new one if you want your own secret.
            </p>
          </div>
        )}

        <div className="divide-y divide-line border border-line rounded-lg overflow-hidden bg-sunken">
          {(!signing || signing.secrets.length === 0) && (
            <div className="p-4 text-xs text-muted">
              No organization secret yet. The platform default key is in use.
            </div>
          )}
          {(signing?.secrets || []).map(s => (
            <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="font-mono text-body flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-link">{s.keyPreview}</span>
                <span
                  className={`px-1.5 py-0.5 rounded border ${
                    s.readable === false
                      ? 'text-danger border-cerise/30 bg-cerise/10'
                      : s.status === 'active'
                        ? 'text-link border-cerulean/20 bg-cerulean/20'
                        : 'text-body border-line-strong'
                  }`}
                >
                  {s.readable === false
                    ? 'Unreadable: not used'
                    : s.status === 'active'
                      ? 'Signs new tokens'
                      : 'Retired: still verifies'}
                </span>
                <span className="text-muted">Created {new Date(s.createdAt).toLocaleString()}</span>
              </div>
              {user?.role === 'admin' && (
                <button
                  onClick={() => handleRevokeSecret(s.id)}
                  className="p-1 text-muted hover:text-danger transition self-start sm:self-auto"
                  title="Revoke Secret"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {signing?.mode === 'organization' && (
          <p className="text-[11px] text-muted">
            Tokens signed with the platform default key before you generated your secret keep working until{' '}
            {new Date(signing.platformKeyAcceptedUntil).toLocaleDateString()}, then only your own secrets are accepted.
          </p>
        )}
      </div>
    </div>
  );
}
