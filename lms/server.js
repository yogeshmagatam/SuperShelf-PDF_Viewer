import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env.PORT || '5000', 10);

// Load .env configuration safely on the server
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  const config = {
    SUPERSHELF_API_URL: process.env.SUPERSHELF_API_URL || 'http://localhost:4000',
    SUPERSHELF_API_KEY: process.env.SUPERSHELF_API_KEY || ''
  };

  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, 'utf8');
    raw.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const [k, ...v] = trimmed.split('=');
        if (k && v) config[k.trim()] = v.join('=').trim();
      }
    });
  }
  return config;
}

const env = loadEnv();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

// Browser-facing assets the LMS is allowed to serve. Everything else falls back to index.html.
const PUBLIC_FILES = new Set(['/index.html', '/app.js', '/styles.css']);

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(data));
}

function parseJsonBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (_) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

// Request dispatcher
async function handleRequest(req, res) {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  // 1. LMS Health API
  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      status: 'ok',
      service: 'EduSphere LMS Application',
      port: PORT,
      timestamp: new Date().toISOString()
    });
  }

  // 2. Integration Status: Verifies connection to SuperShelf without exposing API key
  if (pathname === '/api/supershelf/status' && req.method === 'GET') {
    try {
      const startTime = Date.now();
      const targetUrl = `${env.SUPERSHELF_API_URL}/api/health`;
      const response = await fetch(targetUrl);
      const latency = Date.now() - startTime;

      if (!response.ok) {
        return sendJson(res, 502, {
          connected: false,
          error: `SuperShelf returned HTTP ${response.status}`,
          apiUrl: env.SUPERSHELF_API_URL
        });
      }

      const data = await response.json();
      return sendJson(res, 200, {
        connected: true,
        service: data.service,
        latencyMs: latency,
        apiUrl: env.SUPERSHELF_API_URL
        // API key is strictly kept secret on the server; never leaked to client
      });
    } catch (err) {
      return sendJson(res, 502, {
        connected: false,
        error: err.message,
        apiUrl: env.SUPERSHELF_API_URL
      });
    }
  }

  if ((pathname === '/api/ebooks' || pathname.startsWith('/api/ebooks/')) && !env.SUPERSHELF_API_KEY) {
    return sendJson(res, 503, {
      success: false,
      error: 'LMS is not configured: set SUPERSHELF_API_KEY in lms/.env (create a key in the SuperShelf dashboard).'
    });
  }

  // 3. E-Books Catalog: Proxies to SuperShelf using the API Key
  if (pathname === '/api/ebooks' && req.method === 'GET') {
    try {
      const targetUrl = `${env.SUPERSHELF_API_URL}/api/v1/documents`;
      const response = await fetch(targetUrl, {
        headers: {
          'x-api-key': env.SUPERSHELF_API_KEY,
          'Authorization': `Bearer ${env.SUPERSHELF_API_KEY}`
        }
      });

      if (!response.ok) {
        const errText = await response.text();
        return sendJson(res, response.status, {
          success: false,
          error: `SuperShelf API error: ${errText}`
        });
      }

      const data = await response.json();
      // Sanitize documents: do not leak raw server paths; only send title, id, numPages, fileSize
      const sanitized = (data.documents || []).map(d => ({
        id: d.id,
        title: d.title,
        numPages: d.numPages,
        fileSize: d.fileSize,
        createdAt: d.createdAt
      }));

      return sendJson(res, 200, {
        success: true,
        ebooks: sanitized,
        count: sanitized.length
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 4. Token Generation: Uses SuperShelf's allocated document permissions
  // Permissions are ONLY configured in SuperShelf. Zero student watermark on e-books.
  const tokenMatch = pathname.match(/^\/api\/ebooks\/([a-zA-Z0-9_-]+)\/token$/);
  if (tokenMatch && req.method === 'POST') {
    try {
      const documentId = tokenMatch[1];

      // 4a. Fetch document metadata from SuperShelf to read permissions configured in SuperShelf
      const docRes = await fetch(`${env.SUPERSHELF_API_URL}/api/v1/documents/${documentId}`, {
        headers: {
          'x-api-key': env.SUPERSHELF_API_KEY,
          'Authorization': `Bearer ${env.SUPERSHELF_API_KEY}`
        }
      });

      if (!docRes.ok) {
        return sendJson(res, docRes.status, {
          success: false,
          error: `Failed to fetch document metadata from SuperShelf`
        });
      }

      const docData = await docRes.json();
      const doc = docData.document;
      const settings = doc?.settings || {};

      // Permissions are allocated in SuperShelf:
      const allowDownload = Boolean(settings.allowDownload);
      const allowPrint = Boolean(settings.allowPrint);

      // Student watermark is completely removed across all e-books
      const watermarkText = '';
      const userEmail = '';

      // 4b. Generate token from SuperShelf using the server's API key
      const tokenRes = await fetch(`${env.SUPERSHELF_API_URL}/api/v1/tokens/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': env.SUPERSHELF_API_KEY,
          'Authorization': `Bearer ${env.SUPERSHELF_API_KEY}`
        },
        body: JSON.stringify({
          documentId,
          allowDownload,
          allowPrint,
          userEmail,
          watermarkText,
          expiresInSeconds: 86400
        })
      });

      if (!tokenRes.ok) {
        const errData = await tokenRes.json().catch(() => ({}));
        return sendJson(res, tokenRes.status, {
          success: false,
          error: errData.error || `SuperShelf returned HTTP ${tokenRes.status}`
        });
      }

      const tokenData = await tokenRes.json();

      // Return token to LMS client without exposing permissions or API key
      return sendJson(res, 200, {
        success: true,
        token: tokenData.token,
        documentId,
        viewerHost: env.SUPERSHELF_API_URL
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 5. Proxy SuperShelf SDK
  if (pathname === '/sdk/supershelf.js') {
    try {
      const sdkRes = await fetch(`${env.SUPERSHELF_API_URL}/sdk/supershelf.js`);
      if (sdkRes.ok) {
        const code = await sdkRes.text();
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        return res.end(code);
      }
    } catch (_) {}
    const localSdk = path.join(__dirname, '..', 'sdk', 'supershelf.js');
    if (fs.existsSync(localSdk)) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return fs.createReadStream(localSdk).pipe(res);
    }
  }

  // 6. Serve Static Files (SPA) — only an explicit allowlist of public assets.
  // Never serve arbitrary files from this directory: it contains .env (API key),
  // server.js and package.json.
  const publicFile = PUBLIC_FILES.has(pathname) ? pathname.slice(1) : 'index.html';
  const filePath = path.join(__dirname, publicFile);

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'text/html; charset=utf-8';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch(err => {
    console.error('LMS server error:', err);
    sendJson(res, 500, { error: 'Internal server error' });
  });
});

const isDirectExecution = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectExecution) {
  server.listen(PORT, () => {
    console.log(`\n🎓 EduSphere LMS Application running independently on http://localhost:${PORT}`);
    console.log(`🔗 SuperShelf API configured at: ${env.SUPERSHELF_API_URL}`);
    console.log(`🔒 SuperShelf API Key secured on server (never exposed to client)\n`);
  });
}

export { server, handleRequest, env };
export default server;
