import React, { useState } from 'react';
import { X, UploadCloud, Shield, Lock, FileText, CheckCircle2 } from 'lucide-react';
import { uploadDocument } from '../../lib/api';

export default function DocumentUploadModal({ isOpen, onClose, onUploaded }) {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [allowDownload, setAllowDownload] = useState(false);
  const [allowPrint, setAllowPrint] = useState(false);
  const [preventTextSelection, setPreventTextSelection] = useState(true);
  const [restrictScreenCapture, setRestrictScreenCapture] = useState(true);
  const [allowedDomains, setAllowedDomains] = useState('opencs.in');
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL // INTERNAL');

  // Lead Gate
  const [leadGateEnabled, setLeadGateEnabled] = useState(false);
  const [leadGateType, setLeadGateType] = useState('after_pages');
  const [pagesBeforeGate, setPagesBeforeGate] = useState(2);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (selected) {
      if (!selected.name.toLowerCase().endsWith('.pdf')) {
        setError('Please select a valid PDF file.');
        return;
      }
      setFile(selected);
      if (!title) {
        setTitle(selected.name.replace(/\.pdf$/i, ''));
      }
      setError('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a PDF file to upload.');
      return;
    }

    try {
      setLoading(true);
      setError('');

      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title || file.name);
      formData.append('isPublic', String(isPublic));
      formData.append('allowDownload', String(allowDownload));
      formData.append('allowPrint', String(allowPrint));
      formData.append('preventTextSelection', String(preventTextSelection));
      formData.append('restrictScreenCapture', String(restrictScreenCapture));
      formData.append('allowedDomains', allowedDomains);
      formData.append('watermarkEnabled', String(watermarkEnabled));
      formData.append('watermarkText', watermarkText);
      formData.append('leadGateEnabled', String(leadGateEnabled));
      formData.append('leadGateType', leadGateType);
      formData.append('pagesBeforeGate', String(pagesBeforeGate));

      const newDoc = await uploadDocument(formData);
      setLoading(false);
      onUploaded(newDoc);
      onClose();
    } catch (err) {
      setError(err.message || 'Upload failed');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 overflow-y-auto">
      <div className="relative w-full max-w-xl bg-[#11141c] border border-[#1e2433] rounded-xl shadow-2xl overflow-hidden my-8 animate-fade-in text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1e2433] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-base text-white">Upload PDF to SuperShelf Cloud</h3>
              <p className="text-xs text-slate-400">Configure global CDN streaming, DRM deterrents & lead gates</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#161a25] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* File Drag & Drop Zone */}
          <div className="relative border border-dashed border-[#1e2433] hover:border-indigo-500/50 rounded-xl p-6 text-center bg-[#0e121a] transition">
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            {file ? (
              <div className="flex items-center justify-center gap-3">
                <div className="p-3 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
                  <FileText className="w-8 h-8" />
                </div>
                <div className="text-left">
                  <div className="text-sm font-semibold text-white truncate max-w-xs">{file.name}</div>
                  <div className="text-xs text-slate-400 font-mono">{(file.size / 1024 / 1024).toFixed(2)} MB</div>
                </div>
              </div>
            ) : (
              <div>
                <UploadCloud className="w-10 h-10 mx-auto text-slate-500 mb-2" />
                <div className="text-sm font-medium text-slate-300">
                  Click to select or drag and drop a PDF file
                </div>
                <div className="text-xs text-slate-500 mt-1">Up to 50 MB • Encrypted at rest</div>
              </div>
            )}
          </div>

          {/* Document Title */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Document Title</label>
            <input
              type="text"
              required
              placeholder="e.g. Q4 Security & Compliance Whitepaper"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Access Control: Public vs Private */}
          <div className="p-4 rounded-lg bg-[#0e121a] border border-[#1e2433] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-indigo-400" />
                  Access Control Model
                </span>
                <p className="text-[11px] text-slate-400">
                  Private documents require an HMAC signed token to view.
                </p>
              </div>
              <div className="flex items-center gap-1 bg-[#161a25] p-1 rounded-lg border border-[#232b3d] text-xs">
                <button
                  type="button"
                  onClick={() => setIsPublic(false)}
                  className={`px-3 py-1 rounded-md font-medium transition ${
                    !isPublic ? 'bg-indigo-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Private (Default)
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublic(true)}
                  className={`px-3 py-1 rounded-md font-medium transition ${
                    isPublic ? 'bg-emerald-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Public
                </button>
              </div>
            </div>
          </div>

          {/* Security & DRM Deterrents */}
          <div className="p-4 rounded-lg bg-[#0e121a] border border-[#1e2433] space-y-3">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-indigo-400" />
              Security & DRM Settings
            </span>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span>Allow Download</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPrint}
                  onChange={(e) => setAllowPrint(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span>Allow Print</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preventTextSelection}
                  onChange={(e) => setPreventTextSelection(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span>Disable Text Selection</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restrictScreenCapture}
                  onChange={(e) => setRestrictScreenCapture(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span className="text-amber-400 font-medium">Restrict Screen-Capture</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={watermarkEnabled}
                  onChange={(e) => setWatermarkEnabled(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span>Dynamic Watermark</span>
              </label>
            </div>

            {/* Allowed Embed Domains */}
            <div className="pt-2 border-t border-[#1e2433]">
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Allowed Embed Domain(s) (e.g. opencs.in)
              </label>
              <input
                type="text"
                placeholder="opencs.in, https://opencs.in"
                value={allowedDomains}
                onChange={(e) => setAllowedDomains(e.target.value)}
                className="w-full px-3 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-xs text-white placeholder-slate-500"
              />
              <span className="text-[10px] text-slate-400 block mt-0.5">
                Restricts embedding and canvas streaming strictly to this origin.
              </span>
            </div>

            {watermarkEnabled && (
              <input
                type="text"
                placeholder="Watermark text (e.g. RESTRICTED // INTERNAL)"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                className="w-full mt-2 px-3 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-xs text-white placeholder-slate-500"
              />
            )}
          </div>

          {/* Lead Capture Gate */}
          <div className="p-4 rounded-lg bg-[#0e121a] border border-[#1e2433] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-white">Lead Generation Gate</span>
                <p className="text-[11px] text-slate-400">Collect visitor email before or during document viewing</p>
              </div>
              <input
                type="checkbox"
                checked={leadGateEnabled}
                onChange={(e) => setLeadGateEnabled(e.target.checked)}
                className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
              />
            </div>

            {leadGateEnabled && (
              <div className="pt-2 grid grid-cols-2 gap-3 text-xs border-t border-[#1e2433]">
                <div>
                  <label className="block text-slate-400 mb-1">Gate Mode</label>
                  <select
                    value={leadGateType}
                    onChange={(e) => setLeadGateType(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-white"
                  >
                    <option value="after_pages">Preview N Pages, then Gate</option>
                    <option value="upfront">Upfront Gate (Before Page 1)</option>
                  </select>
                </div>
                {leadGateType === 'after_pages' && (
                  <div>
                    <label className="block text-slate-400 mb-1">Free Preview Pages</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={pagesBeforeGate}
                      onChange={(e) => setPagesBeforeGate(parseInt(e.target.value, 10) || 1)}
                      className="w-full px-2.5 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !file}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-medium text-xs rounded-lg flex items-center gap-2 transition"
            >
              {loading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Streaming & Indexing PDF...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  <span>Upload Document</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

