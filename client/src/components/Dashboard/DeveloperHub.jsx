import React, { useState, useEffect } from 'react';
import {
  Code2,
  Key,
  Shield,
  Copy,
  Check,
  Play,
  Terminal,
  ExternalLink,
  Plus,
  Trash2,
  Lock,
  Layers,
  Sparkles
} from 'lucide-react';
import {
  generateToken,
  fetchApiKeys,
  createApiKey,
  deleteApiKey
} from '../../lib/api';

export default function DeveloperHub({ documents, user = null, preselectedDocId = null, onOpenViewerWithToken }) {
  const [selectedDocId, setSelectedDocId] = useState(
    preselectedDocId || (documents[0] ? documents[0].id : '')
  );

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
      await createApiKey(name);
      await loadKeys();
    } catch (err) {
      alert(err.message || 'Failed to create key');
    }
  };

  const handleDeleteApiKey = async (id) => {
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
  const tokenForCode = generatedTokenData ? generatedTokenData.token : 'eyJkb2NJZCI6ImRvY18xMjMiLCJleHAiOjE3NzA5MDAwMDB9.s1gNaTuRe_2026';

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

  // Server SDK Snippets Map
  const serverSnippets = {
    node: `// Node.js Backend Token Generator (Express, Next.js, Fastify)
import crypto from 'crypto';

function generateSuperShelfToken({ documentId, secretKey, expiresIn = 3600, allowDownload = false, userEmail = '' }) {
  const payload = {
    docId: documentId,
    exp: Math.floor(Date.now() / 1000) + expiresIn,
    dl: allowDownload,
    email: userEmail,
    nonce: crypto.randomBytes(6).toString('hex')
  };

  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secretKey).update(b64).digest('base64url');
  
  return \`\${b64}.\${signature}\`;
}

// In your API Route:
app.get('/api/get-doc-token', (req, res) => {
  const token = generateSuperShelfToken({
    documentId: '${docIdForCode}',
    secretKey: process.env.SUPERSHELF_SECRET_KEY,
    expiresIn: 86400, // 24 hours
    allowDownload: false,
    userEmail: req.user.email
  });
  res.json({ token });
});`,

    python: `# Python Backend Token Signer (FastAPI / Django / Flask)
import hmac, hashlib, json, time, base64, secrets

def generate_supershelf_token(document_id, secret_key, expires_in=3600, allow_download=False, email=''):
    payload = {
        'docId': document_id,
        'exp': int(time.time()) + expires_in,
        'dl': allow_download,
        'email': email,
        'nonce': secrets.token_hex(6)
    }
    b64_payload = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip('=')
    signature = base64.urlsafe_b64encode(
        hmac.new(secret_key.encode(), b64_payload.encode(), hashlib.sha256).digest()
    ).decode().rstrip('=')
    return f"{b64_payload}.{signature}"

# Example Usage:
token = generate_supershelf_token('${docIdForCode}', 'ss_sec_demo_key_2026', allow_download=False)`,

    curl: `# REST API: Generate Token via SuperShelf API Endpoint
curl -X POST http://localhost:4000/api/v1/tokens/generate \\
  -H "Content-Type: application/json" \\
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
          Embed the secure canvas viewer, generate HMAC signed tokens, and manage API keys
        </p>
      </div>

      {/* 1. Live Interactive Token Signer Console */}
      <div className="glass-panel p-6 rounded-2xl border border-slate-800 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-500 text-white shadow-md shadow-indigo-500/25">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-white">Live HMAC Token Signer</h2>
              <p className="text-xs text-slate-400">Generate time-limited cryptographic signatures for private documents</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">Select Document:</label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs font-semibold text-white"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.isPublic ? 'Public' : 'Private'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Token Form Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Expiration Lifespan</label>
            <select
              value={expiresInHours}
              onChange={(e) => setExpiresInHours(parseInt(e.target.value, 10))}
              className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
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
              onChange={(e) => setUserEmail(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-600"
              placeholder="viewer@client.com"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Custom Forensic Text</label>
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-600"
              placeholder="CONFIDENTIAL"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div className="flex items-center gap-3 mb-2">
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                  className="rounded border-slate-700 text-indigo-600"
                />
                <span>Allow Download</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={allowPrint}
                  onChange={(e) => setAllowPrint(e.target.checked)}
                  className="rounded border-slate-700 text-indigo-600"
                />
                <span>Allow Print</span>
              </label>
            </div>

            <button
              onClick={handleGenerateToken}
              disabled={generatingToken || !selectedDocId}
              className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-semibold rounded-lg shadow-md shadow-indigo-600/30 flex items-center justify-center gap-1.5 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{generatingToken ? 'Signing...' : 'Sign HMAC Token'}</span>
            </button>
          </div>
        </div>

        {/* Generated Token Result */}
        {generatedTokenData && (
          <div className="p-4 rounded-xl bg-slate-950 border border-indigo-500/30 space-y-3 animate-fade-in">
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
                className="w-full p-2.5 bg-slate-900 border border-slate-800 rounded-lg font-mono text-xs text-indigo-300 select-all focus:outline-none resize-none"
              />
              <button
                onClick={() => copyToClipboard(generatedTokenData.token, 'token')}
                className="absolute right-2 top-2 p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs border border-slate-700 flex items-center gap-1"
                title="Copy Token"
              >
                {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => onOpenViewerWithToken(selectedDocId, generatedTokenData.token)}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow transition"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Test Live in SuperShelf Viewer</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Client Embed Code Generator */}
      <div className="glass-panel p-6 rounded-2xl border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-white">Client Embed Code Snippets</h2>
              <p className="text-xs text-slate-400">Drop the hardware-accelerated canvas viewer into any web application or CMS</p>
            </div>
          </div>

          {/* Framework tabs */}
          <div className="flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium">
            {[
              { id: 'opencs', label: '★ opencs.in Integration' },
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
                className={`px-3 py-1 rounded-lg transition ${
                  activeFramework === tab.id
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Code Box */}
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
          <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between text-xs text-slate-400 font-mono">
            <span>Client Embed • {activeFramework.toUpperCase()}</span>
            <button
              onClick={() => copyToClipboard(clientSnippets[activeFramework])}
              className="flex items-center gap-1 text-slate-300 hover:text-white transition"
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
      <div className="glass-panel p-6 rounded-2xl border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-white">Server SDK & REST API Integration</h2>
              <p className="text-xs text-slate-400">Generate signed tokens securely from your backend without exposing secrets</p>
            </div>
          </div>

          {/* Lang tabs */}
          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium">
            {[
              { id: 'node', label: 'Node.js' },
              { id: 'python', label: 'Python' },
              { id: 'curl', label: 'cURL / REST' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveServerLang(tab.id)}
                className={`px-3 py-1 rounded-lg transition ${
                  activeServerLang === tab.id
                    ? 'bg-purple-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Server Code Box */}
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
          <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between text-xs text-slate-400 font-mono">
            <span>Backend SDK • {activeServerLang.toUpperCase()}</span>
            <button
              onClick={() => copyToClipboard(serverSnippets[activeServerLang])}
              className="flex items-center gap-1 text-slate-300 hover:text-white transition"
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
      <div className="glass-panel p-6 rounded-2xl border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-white">Production API Keys</h2>
              <p className="text-xs text-slate-400">Manage credentials for the SuperShelf REST API & Node SDK</p>
            </div>
          </div>

          {user?.role === 'admin' ? (
            <button
              onClick={handleCreateApiKey}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Generate New Key</span>
            </button>
          ) : (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-slate-800 text-slate-400 border border-slate-700">
              Admin Privilege Required
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-800/60 border border-slate-800 rounded-xl overflow-hidden bg-slate-950/60">
          {apiKeys.map((k) => (
            <div key={k.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-white text-xs">{k.name}</div>
                <div className="font-mono text-slate-400 mt-1 flex items-center gap-2">
                  <span>Key: <span className="text-indigo-400">{k.key}</span></span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyToClipboard(k.key, k.id)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg text-xs flex items-center gap-1"
                >
                  {copiedKey === k.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === k.id ? 'Copied' : 'Copy Key'}</span>
                </button>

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

