import React, { useState, useEffect } from 'react';
import { Code2, Key, Shield, Copy, Check, Play, Terminal, Plus, Trash2, Lock, Sparkles } from 'lucide-react';
import { generateToken, fetchApiKeys, createApiKey, deleteApiKey } from '../../lib/api';

export default function DeveloperHub({ documents, user = null, preselectedDocId = null, onOpenViewerWithToken }) {
  const [selectedDocId, setSelectedDocId] = useState(preselectedDocId || (documents[0] ? documents[0].id : ''));

  // Token Generator state
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [allowDownload, setAllowDownload] = useState(false);
  const [allowPrint, setAllowPrint] = useState(false);
  const [userEmail, setUserEmail] = useState('enterprise-client@acme.org');
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL // INTERNAL');
  const [generatingToken, setGeneratingToken] = useState(false);
  const [generatedTokenData, setGeneratedTokenData] = useState(null);

  // Framework tabs
  const [activeFramework, setActiveFramework] = useState('html'); // html, react, vue, svelte, iframe, cms
  const [activeServerLang, setActiveServerLang] = useState('node'); // node, python, curl

  // API Keys
  const [apiKeys, setApiKeys] = useState([]);
  const [copiedKey, setCopiedKey] = useState(null);
  // The full key of a just-created API key. The server stores only a hash, so it is shown once.
  const [newApiKey, setNewApiKey] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    loadKeys();
  }, []);

  const loadKeys = async () => {
    try {
      const keys = await fetchApiKeys();
      setApiKeys(keys);
    } catch (err) {
      console.error(err);
    }
  };

  const handleGenerateToken = async () => {
    if (!selectedDocId) return;
    try {
      setGeneratingToken(true);
      const res = await generateToken({
        documentId: selectedDocId,
        expiresInSeconds: expiresInHours * 3600,
        allowDownload,
        allowPrint,
        userEmail,
        watermarkText
      });
      setGeneratedTokenData(res);
    } catch (err) {
      alert(err.message || 'Token generation failed');
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleCreateApiKey = async () => {
    const name = prompt('Enter a name for this API Key:', 'Production Microservice');
    if (!name) return;
    try {
      const created = await createApiKey(name);
      setNewApiKey(created);
      await loadKeys();
    } catch (err) {
      alert(err.message || 'Failed to create key');
    }
  };

  const handleDeleteApiKey = async id => {
    if (confirm('Revoke this API Key? Any requests using it will be blocked.')) {
      try {
        await deleteApiKey(id);
        await loadKeys();
      } catch (err) {
        alert(err.message || 'Failed to revoke key');
      }
    }
  };

  const copyToClipboard = (text, type = 'code') => {
    navigator.clipboard.writeText(text);
    if (type === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } else {
      setCopiedKey(type);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const activeDoc = documents.find(d => d.id === selectedDocId) || documents[0];
  const docIdForCode = activeDoc ? activeDoc.id : 'doc_sec_arch_2026';
  const tokenForCode = generatedTokenData
    ? generatedTokenData.token
    : 'eyJkb2NJZCI6ImRvY18xMjMiLCJleHAiOjE3NzA5MDAwMDB9.s1gNaTuRe_2026';

  // Embed Snippets Map
  const clientSnippets = {
    html: `<!-- 1. Include the SuperShelf Client SDK -->
<script src="http://localhost:4000/sdk/supershelf.js"></script>

<!-- 2. Target container -->
<div id="supershelf-viewer" style="width: 100%; height: 700px;"></div>

<!-- 3. Initialize secure viewer -->
<script>
  SuperShelf({
    documentId: "${docIdForCode}",
    token: "${tokenForCode}", // Signed token from your server
    darkMode: true,
    primaryColor: "#6366f1",
    allowDownload: ${allowDownload},
    onEvent: (event) => {
      console.log("SuperShelf event:", event.type, event.payload);
    }
  }, "#supershelf-viewer")
  .then(viewer => {
    console.log("SuperShelf Viewer ready!");
    // viewer.setPage(2);
    // viewer.zoomIn();
    // viewer.search("security");
  });
</script>`,

    react: `import React, { useEffect, useRef } from 'react';

export default function DocumentViewerPage() {
  const viewerRef = useRef(null);

  useEffect(() => {
    // Dynamically mount SuperShelf Viewer
    if (window.SuperShelf) {
      window.SuperShelf({
        documentId: "${docIdForCode}",
        token: "${tokenForCode}",
        darkMode: true,
        primaryColor: "#6366f1",
        allowDownload: ${allowDownload}
      }, viewerRef.current);
    }
  }, []);

  return (
    <div className="w-full h-[750px] rounded-2xl overflow-hidden shadow-2xl">
      <div ref={viewerRef} className="w-full h-full" />
    </div>
  );
}`,

    vue: `<template>
  <div class="viewer-wrapper">
    <div ref="viewerContainer" class="supershelf-mount" />
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';

const viewerContainer = ref(null);

onMounted(() => {
  if (window.SuperShelf) {
    window.SuperShelf({
      documentId: '${docIdForCode}',
      token: '${tokenForCode}',
      darkMode: true,
      primaryColor: '#6366f1'
    }, viewerContainer.value);
  }
});
</script>`,

    svelte: `<script>
  import { onMount } from 'svelte';
  let container;

  onMount(() => {
    if (window.SuperShelf) {
      window.SuperShelf({
        documentId: "${docIdForCode}",
        token: "${tokenForCode}",
        darkMode: true
      }, container);
    }
  });
</script>

<div bind:this={container} style="width: 100%; height: 700px;" />`,

    iframe: `<!-- Standard Responsive Iframe Embed -->
<iframe
  src="http://localhost:4000/embed/${docIdForCode}?token=${tokenForCode}&darkMode=true"
  width="100%"
  height="700px"
  frameborder="0"
  allowfullscreen
  style="border-radius: 12px; border: 1px solid #1e293b;"
></iframe>`,

    cms: `<!-- Squarespace / Wix / Webflow / Blogger Embed -->
<!-- Add a Custom Code / HTML Block in your page editor and paste: -->
<div id="supershelf-embed-${docIdForCode}" style="width: 100%; height: 680px; min-height: 500px;"></div>
<script src="http://localhost:4000/sdk/supershelf.js"></script>
<script>
  document.addEventListener("DOMContentLoaded", function() {
    SuperShelf({
      documentId: "${docIdForCode}",
      token: "${tokenForCode}",
      darkMode: true
    }, "#supershelf-embed-${docIdForCode}");
  });
</script>`,

    opencs: `<!-- SuperShelf Integration for https://opencs.in/ -->
<!-- 1. Add container element where PDF viewer should appear on opencs.in -->
<div id="supershelf-opencs-viewer" style="width: 100%; height: 800px; min-height: 600px; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.3);"></div>

<!-- 2. Load SuperShelf Client SDK -->
<script src="http://localhost:4000/sdk/supershelf.js"></script>

<!-- 3. Initialize Secure Viewer with DRM screen-capture restriction and controlled download -->
<script>
  document.addEventListener('DOMContentLoaded', function() {
    SuperShelf({
      documentId: "${docIdForCode}",
      token: "${tokenForCode}",
      darkMode: true,
      primaryColor: "#6366f1",
      allowDownload: ${allowDownload}, // Controlled by SuperShelf user
      watermark: "opencs.in // Protected"
    }, "#supershelf-opencs-viewer").then(viewer => {
      console.log("SuperShelf mounted on opencs.in", viewer);
    }).catch(err => {
      console.error("SuperShelf error:", err);
    });
  });
</script>

<!-- Alternative: Responsive Iframe Embed for opencs.in -->
<!--
<iframe
  src="http://localhost:4000/embed/${docIdForCode}?token=${tokenForCode}&darkMode=true&allowDownload=${allowDownload}"
  width="100%"
  height="800px"
  frameborder="0"
  allowfullscreen
  style="border-radius: 12px; border: 1px solid #1e293b; width: 100%; height: 800px;"
></iframe>
-->`
  };

  // Server SDK Snippets Map. Tokens are minted by SuperShelf from your backend using an
  // organization API key; the signing secret never leaves SuperShelf.
  const serverSnippets = {
    node: `// Node.js backend (Express, Next.js, Fastify). Keep the API key on your server only.
const SUPERSHELF_URL = process.env.SUPERSHELF_URL;        // e.g. https://api.your-supershelf.com
const SUPERSHELF_API_KEY = process.env.SUPERSHELF_API_KEY; // ss_live_... from Developer Hub

async function getSuperShelfToken({ documentId, userEmail, expiresInSeconds = 3600 }) {
  const res = await fetch(\`\${SUPERSHELF_URL}/api/v1/tokens/generate\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': SUPERSHELF_API_KEY },
    body: JSON.stringify({ documentId, userEmail, expiresInSeconds, allowDownload: false })
  });
  if (!res.ok) throw new Error(\`SuperShelf token request failed: \${res.status}\`);
  return (await res.json()).token;
}

// In your API route, after checking the user may read this document:
app.get('/api/get-doc-token', async (req, res) => {
  const token = await getSuperShelfToken({ documentId: '${docIdForCode}', userEmail: req.user.email });
  res.json({ token });
});`,

    python: `# Python backend (FastAPI / Django / Flask). Keep the API key on your server only.
import os, requests

SUPERSHELF_URL = os.environ["SUPERSHELF_URL"]
SUPERSHELF_API_KEY = os.environ["SUPERSHELF_API_KEY"]  # ss_live_... from Developer Hub

def get_supershelf_token(document_id, user_email="", expires_in_seconds=3600):
    res = requests.post(
        f"{SUPERSHELF_URL}/api/v1/tokens/generate",
        headers={"X-API-Key": SUPERSHELF_API_KEY},
        json={"documentId": document_id, "userEmail": user_email,
              "expiresInSeconds": expires_in_seconds, "allowDownload": False},
        timeout=10,
    )
    res.raise_for_status()
    return res.json()["token"]

token = get_supershelf_token("${docIdForCode}", user_email="reader@example.com")`,

    curl: `# REST API: generate a viewing token with your organization API key
curl -X POST "$SUPERSHELF_URL/api/v1/tokens/generate" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SUPERSHELF_API_KEY" \
  -d '{
    "documentId": "${docIdForCode}",
    "expiresInSeconds": 86400,
    "allowDownload": false,
    "userEmail": "investor@venture-fund.com",
    "watermarkText": "CONFIDENTIAL // PARTNER VIEW"
  }'`
  };

  return (
    <div className="space-y-8 animate-fade-in text-slate-100">
      {/* Top Header */}
      <div>
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Developer Hub & Client SDK</h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Embed the secure canvas viewer, generate HMAC signed tokens, and manage API keys.{' '}
          <a
            href="/api/docs"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-400 hover:text-indigo-300 underline"
          >
            API reference
          </a>
        </p>
      </div>

      {/* 1. Live Interactive Token Signer Console */}
      <div className="bg-[#11141c] p-6 rounded-xl border border-[#1e2433] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-white">Live HMAC Token Signer</h2>
              <p className="text-xs text-slate-400">
                Generate time-limited cryptographic signatures for private documents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">Select Document:</label>
            <select
              value={selectedDocId}
              onChange={e => setSelectedDocId(e.target.value)}
              className="px-3 py-1.5 bg-[#0e121a] border border-[#1e2433] rounded-lg text-xs font-medium text-slate-200"
            >
              {documents.map(d => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.isPublic ? 'Public' : 'Private'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Token Form Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-lg bg-[#0e121a] border border-[#1e2433] text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Expiration Lifespan</label>
            <select
              value={expiresInHours}
              onChange={e => setExpiresInHours(parseInt(e.target.value, 10))}
              className="w-full px-2.5 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-slate-200"
            >
              <option value={1}>1 Hour (Short-lived)</option>
              <option value={24}>24 Hours (Standard)</option>
              <option value={168}>7 Days (Weekly)</option>
              <option value={720}>30 Days (Extended)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Viewer Email (Watermark)</label>
            <input
              type="email"
              value={userEmail}
              onChange={e => setUserEmail(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-slate-200 placeholder-slate-600"
              placeholder="viewer@client.com"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Custom Forensic Text</label>
            <input
              type="text"
              value={watermarkText}
              onChange={e => setWatermarkText(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-slate-200 placeholder-slate-600"
              placeholder="CONFIDENTIAL"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div className="flex items-center gap-3 mb-2">
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={e => setAllowDownload(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span>Allow Download</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={allowPrint}
                  onChange={e => setAllowPrint(e.target.checked)}
                  className="rounded border-[#1e2433] bg-[#0e121a] text-indigo-600 focus:ring-0"
                />
                <span>Allow Print</span>
              </label>
            </div>

            <button
              onClick={handleGenerateToken}
              disabled={generatingToken || !selectedDocId}
              className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-medium rounded-lg flex items-center justify-center gap-1.5 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{generatingToken ? 'Signing...' : 'Sign HMAC Token'}</span>
            </button>
          </div>
        </div>

        {/* Generated Token Result */}
        {generatedTokenData && (
          <div className="p-4 rounded-lg bg-[#0e121a] border border-[#1e2433] space-y-3 animate-fade-in">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                <Shield className="w-4 h-4" />
                Signed Token Generated Successfully
              </span>
              <span className="font-mono text-slate-400">
                Expires: {new Date(generatedTokenData.expiresAt).toLocaleString()}
              </span>
            </div>

            <div className="relative">
              <textarea
                readOnly
                value={generatedTokenData.token}
                rows={2}
                className="w-full p-2.5 bg-[#11141c] border border-[#1e2433] rounded-lg font-mono text-xs text-indigo-300 select-all focus:outline-none resize-none"
              />
              <button
                onClick={() => copyToClipboard(generatedTokenData.token, 'token')}
                className="absolute right-2 top-2 p-1.5 rounded bg-[#161a25] hover:bg-[#1e2433] text-slate-300 text-xs border border-[#232b3d] flex items-center gap-1"
                title="Copy Token"
              >
                {copiedKey === 'token' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => onOpenViewerWithToken(selectedDocId, generatedTokenData.token)}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 transition"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Test Live in SuperShelf Viewer</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Client Embed Code Generator */}
      <div className="bg-[#11141c] p-6 rounded-xl border border-[#1e2433] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-white">Client Embed Code Snippets</h2>
              <p className="text-xs text-slate-400">
                Drop the hardware-accelerated canvas viewer into any web application or CMS
              </p>
            </div>
          </div>

          {/* Framework tabs */}
          <div className="flex flex-wrap bg-[#0e121a] p-1 rounded-lg border border-[#1e2433] text-xs font-medium">
            {[
              { id: 'opencs', label: 'opencs.in' },
              { id: 'html', label: 'HTML / JS' },
              { id: 'react', label: 'React' },
              { id: 'vue', label: 'Vue 3' },
              { id: 'svelte', label: 'Svelte' },
              { id: 'iframe', label: 'Iframe' },
              { id: 'cms', label: 'CMS (Wix / Webflow)' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveFramework(tab.id)}
                className={`px-3 py-1 rounded-md transition ${
                  activeFramework === tab.id
                    ? 'bg-indigo-600 text-white font-medium'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Code Box */}
        <div className="relative rounded-lg overflow-hidden border border-[#1e2433] bg-[#090b10]">
          <div className="px-4 py-2 border-b border-[#1e2433] bg-[#0e121a] flex items-center justify-between text-xs text-slate-400 font-mono">
            <span>Client Embed • {activeFramework.toUpperCase()}</span>
            <button
              onClick={() => copyToClipboard(clientSnippets[activeFramework])}
              className="flex items-center gap-1.5 text-slate-300 hover:text-white transition"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
            </button>
          </div>
          <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
            {clientSnippets[activeFramework]}
          </pre>
        </div>
      </div>

      {/* 3. Server SDK Code Generator */}
      <div className="bg-[#11141c] p-6 rounded-xl border border-[#1e2433] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-white">Server SDK & REST API Integration</h2>
              <p className="text-xs text-slate-400">
                Generate signed tokens securely from your backend without exposing secrets
              </p>
            </div>
          </div>

          {/* Lang tabs */}
          <div className="flex bg-[#0e121a] p-1 rounded-lg border border-[#1e2433] text-xs font-medium">
            {[
              { id: 'node', label: 'Node.js' },
              { id: 'python', label: 'Python' },
              { id: 'curl', label: 'cURL / REST' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveServerLang(tab.id)}
                className={`px-3 py-1 rounded-md transition ${
                  activeServerLang === tab.id
                    ? 'bg-indigo-600 text-white font-medium'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Server Code Box */}
        <div className="relative rounded-lg overflow-hidden border border-[#1e2433] bg-[#090b10]">
          <div className="px-4 py-2 border-b border-[#1e2433] bg-[#0e121a] flex items-center justify-between text-xs text-slate-400 font-mono">
            <span>Backend SDK • {activeServerLang.toUpperCase()}</span>
            <button
              onClick={() => copyToClipboard(serverSnippets[activeServerLang])}
              className="flex items-center gap-1.5 text-slate-300 hover:text-white transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Code</span>
            </button>
          </div>
          <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
            {serverSnippets[activeServerLang]}
          </pre>
        </div>
      </div>

      {/* 4. API Keys Management */}
      <div className="bg-[#11141c] p-6 rounded-xl border border-[#1e2433] space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-white">Production API Keys</h2>
              <p className="text-xs text-slate-400">Manage credentials for the SuperShelf REST API & Node SDK</p>
            </div>
          </div>

          {user?.role === 'admin' ? (
            <button
              onClick={handleCreateApiKey}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Generate New Key</span>
            </button>
          ) : (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-[#161a25] text-slate-400 border border-[#232b3d]">
              Admin Privilege Required
            </span>
          )}
        </div>

        {newApiKey && (
          <div className="p-4 rounded-lg border border-emerald-700/50 bg-emerald-950/30 space-y-2 text-xs">
            <div className="font-semibold text-emerald-300">
              New key “{newApiKey.name}” created. Copy it now: it will not be shown again.
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <code className="font-mono text-emerald-200 break-all flex-1">{newApiKey.key}</code>
              <div className="flex gap-2">
                <button
                  onClick={() => copyToClipboard(newApiKey.key, newApiKey.id)}
                  className="px-2.5 py-1 bg-[#161a25] hover:bg-[#1e2433] text-slate-300 border border-[#232b3d] rounded-lg text-xs flex items-center gap-1 transition"
                >
                  {copiedKey === newApiKey.id ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === newApiKey.id ? 'Copied' : 'Copy Key'}</span>
                </button>
                <button
                  onClick={() => setNewApiKey(null)}
                  className="px-2.5 py-1 text-slate-400 hover:text-white border border-[#232b3d] rounded-lg text-xs transition"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="divide-y divide-[#1e2433] border border-[#1e2433] rounded-lg overflow-hidden bg-[#0e121a]">
          {apiKeys.length === 0 && (
            <div className="p-4 text-xs text-slate-500">
              No API keys yet. Generate one to connect your backend or LMS.
            </div>
          )}
          {apiKeys.map(k => (
            <div key={k.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-semibold text-white text-xs">{k.name}</div>
                <div className="font-mono text-slate-400 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Key: <span className="text-indigo-400">{k.keyPreview}</span>
                  </span>
                  <span className="text-slate-500">Can: {(k.scopes || []).join(', ')}</span>
                  <span className="text-slate-500">
                    {k.lastUsedAt ? `Last used ${new Date(k.lastUsedAt).toLocaleString()}` : 'Never used'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {user?.role === 'admin' && (
                  <button
                    onClick={() => handleDeleteApiKey(k.id)}
                    className="p-1 text-slate-500 hover:text-red-400 transition"
                    title="Revoke Key"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
