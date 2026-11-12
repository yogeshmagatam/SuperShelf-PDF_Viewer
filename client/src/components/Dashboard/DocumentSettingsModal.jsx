import React, { useState } from 'react';
import { X, Shield, Lock, Save, Globe } from 'lucide-react';
import { updateDocument } from '../../lib/api';

export default function DocumentSettingsModal({ document, isOpen, onClose, onUpdated }) {
  if (!isOpen || !document) return null;
  // Keyed by document so the form state starts fresh for each document opened.
  return <DocumentSettingsForm key={document.id} document={document} onClose={onClose} onUpdated={onUpdated} />;
}

function DocumentSettingsForm({ document, onClose, onUpdated }) {
  const [title, setTitle] = useState(document.title || '');
  const [isPublic, setIsPublic] = useState(document.isPublic ?? false);
  const [allowDownload, setAllowDownload] = useState(document.settings?.allowDownload ?? false);
  const [allowPrint, setAllowPrint] = useState(document.settings?.allowPrint ?? false);
  const [preventTextSelection, setPreventTextSelection] = useState(document.settings?.preventTextSelection ?? true);
  const [restrictScreenCapture, setRestrictScreenCapture] = useState(document.settings?.restrictScreenCapture ?? true);
  const [allowedDomains, setAllowedDomains] = useState(document.settings?.allowedDomains || 'opencs.in');

  const [watermarkEnabled, setWatermarkEnabled] = useState(document.settings?.watermark?.enabled ?? false);
  const [watermarkText, setWatermarkText] = useState(document.settings?.watermark?.text || 'CONFIDENTIAL');

  const [leadGateEnabled, setLeadGateEnabled] = useState(document.settings?.leadGate?.enabled ?? false);
  const [leadGateType, setLeadGateType] = useState(document.settings?.leadGate?.gateType || 'after_pages');
  const [pagesBeforeGate, setPagesBeforeGate] = useState(document.settings?.leadGate?.pagesBeforeGate || 2);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async e => {
    e.preventDefault();
    try {
      setSaving(true);
      setError('');

      const updated = await updateDocument(document.id, {
        title,
        isPublic,
        settings: {
          ...document.settings,
          allowDownload,
          allowPrint,
          preventTextSelection,
          restrictScreenCapture,
          allowedDomains,
          watermark: {
            enabled: watermarkEnabled,
            text: watermarkText,
            opacity: 0.16,
            angle: -30
          },
          leadGate: {
            enabled: leadGateEnabled,
            gateType: leadGateType,
            pagesBeforeGate: parseInt(pagesBeforeGate, 10) || 2,
            title: document.settings?.leadGate?.title || 'Unlock Full Document',
            description:
              document.settings?.leadGate?.description || 'Please provide your work email to continue reading.',
            buttonText: document.settings?.leadGate?.buttonText || 'Continue Reading',
            requireCompany: true
          }
        }
      });

      setSaving(false);
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update settings');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 overflow-y-auto">
      <div className="relative w-full max-w-lg bg-panel border border-line rounded-xl shadow-2xl overflow-hidden my-8 animate-fade-in text-white">
        <div className="px-6 py-4 border-b border-line flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base text-white">Document Settings & Security</h3>
            <span className="text-xs font-mono text-cerulean">{document.id}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-chalice hover:text-white hover:bg-raised transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-cerise/10 border border-cerise/30 text-cerise text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-chalice mb-1">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-raised border border-line-strong rounded-lg text-sm text-white focus:outline-none focus:border-cerulean"
            />
          </div>

          {/* Access Control */}
          <div className="p-3.5 rounded-lg bg-sunken border border-line flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                {isPublic ? (
                  <Globe className="w-3.5 h-3.5 text-cerulean" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-cerulean" />
                )}
                Access Mode
              </span>
              <p className="text-[11px] text-chalice">
                {isPublic ? 'Public: anyone with link can view' : 'Private: requires HMAC signed token'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsPublic(!isPublic)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition ${
                isPublic ? 'bg-regal text-white' : 'bg-cerulean text-smoke'
              }`}
            >
              {isPublic ? 'Public' : 'Private (Token Gated)'}
            </button>
          </div>

          {/* Security & DRM */}
          <div className="p-3.5 rounded-lg bg-sunken border border-line space-y-2.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-cerulean" />
              DRM Policies & Access Restrictions
            </span>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-white">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={e => setAllowDownload(e.target.checked)}
                  className="rounded border-line bg-sunken text-cerulean focus:ring-0"
                />
                <span className={allowDownload ? 'text-cerulean font-semibold' : 'text-chalice'}>
                  Allow Download {allowDownload ? '(Enabled)' : '(Disabled)'}
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPrint}
                  onChange={e => setAllowPrint(e.target.checked)}
                  className="rounded border-line bg-sunken text-cerulean focus:ring-0"
                />
                <span>Allow Print</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preventTextSelection}
                  onChange={e => setPreventTextSelection(e.target.checked)}
                  className="rounded border-line bg-sunken text-cerulean focus:ring-0"
                />
                <span>Block Copy/Select</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restrictScreenCapture}
                  onChange={e => setRestrictScreenCapture(e.target.checked)}
                  className="rounded border-line bg-sunken text-cerulean focus:ring-0"
                />
                <span className="text-malibu font-medium">Restrict Screen-Capture</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={watermarkEnabled}
                  onChange={e => setWatermarkEnabled(e.target.checked)}
                  className="rounded border-line bg-sunken text-cerulean focus:ring-0"
                />
                <span>Watermark</span>
              </label>
            </div>

            {/* Allowed Embed Domains */}
            <div className="pt-2 border-t border-line">
              <label className="block text-[11px] font-medium text-chalice mb-1">
                Allowed Embed Domain(s) (e.g. opencs.in)
              </label>
              <input
                type="text"
                placeholder="opencs.in, https://opencs.in"
                value={allowedDomains}
                onChange={e => setAllowedDomains(e.target.value)}
                className="w-full px-3 py-1.5 bg-raised border border-line-strong rounded-lg text-xs text-white"
              />
              <span className="text-[10px] text-chalice block mt-0.5">
                Restricts embedding and canvas streaming strictly to this origin.
              </span>
            </div>

            {watermarkEnabled && (
              <input
                type="text"
                placeholder="Watermark text"
                value={watermarkText}
                onChange={e => setWatermarkText(e.target.value)}
                className="w-full mt-1 px-3 py-1.5 bg-raised border border-line-strong rounded-lg text-xs text-white"
              />
            )}
          </div>

          {/* Lead Gate */}
          <div className="p-3.5 rounded-lg bg-sunken border border-line space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-white">Lead Magnet Gate</span>
                <p className="text-[11px] text-chalice">Collect visitor email before or during viewing</p>
              </div>
              <input
                type="checkbox"
                checked={leadGateEnabled}
                onChange={e => setLeadGateEnabled(e.target.checked)}
                className="rounded border-line bg-sunken text-cerulean focus:ring-0"
              />
            </div>

            {leadGateEnabled && (
              <div className="pt-2 grid grid-cols-2 gap-2 text-xs border-t border-line">
                <div>
                  <label className="block text-chalice mb-1">Gate Mode</label>
                  <select
                    value={leadGateType}
                    onChange={e => setLeadGateType(e.target.value)}
                    className="w-full px-2 py-1.5 bg-raised border border-line-strong rounded-lg text-white"
                  >
                    <option value="after_pages">After N Pages</option>
                    <option value="upfront">Upfront Gate</option>
                  </select>
                </div>
                {leadGateType === 'after_pages' && (
                  <div>
                    <label className="block text-chalice mb-1">Preview Pages</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={pagesBeforeGate}
                      onChange={e => setPagesBeforeGate(parseInt(e.target.value, 10) || 1)}
                      className="w-full px-2 py-1.5 bg-raised border border-line-strong rounded-lg text-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs text-chalice hover:text-white">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-cerulean hover:bg-malibu disabled:opacity-50 text-smoke font-medium text-xs rounded-lg flex items-center gap-1.5 transition"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
