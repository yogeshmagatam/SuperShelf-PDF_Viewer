import fs from 'fs';
import path from 'path';
import { PassThrough } from 'stream';
import { fileURLToPath } from 'url';
import { describe, it, expect, beforeAll } from 'vitest';
import app from '../../server/index.js';
import * as orgs from '../../server/repos/orgs.js';
import * as documents from '../../server/repos/documents.js';
import * as apiKeys from '../../server/repos/apiKeys.js';
import { TokenService } from '../../server/services/tokenService.js';
import { handleRequest } from '../../lms/server.js';
import { call } from '../helpers/http.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

let org, secDoc, activeKey;

beforeAll(async () => {
  org = await orgs.getDefaultOrg();
  secDoc = (await documents.listDocuments(org.id)).find(d => d.id === 'doc_sec_arch_2026');
  activeKey = (await apiKeys.createApiKey(org.id, 'LMS integration test')).key;
});

describe('e-book catalog and API keys', () => {
  it('exposes the seeded e-books with their own security settings', async () => {
    expect((await documents.listDocuments(org.id)).length).toBeGreaterThanOrEqual(3);
    expect(secDoc.title.length).toBeGreaterThan(0);
    expect(secDoc.settings.watermark).toMatchObject({ enabled: true, text: 'SUPER_SHELF // RESTRICTED' });
  });

  it('registers the key and never seeds the published demo key', async () => {
    const listed = await apiKeys.listApiKeys(org.id);
    expect((await apiKeys.findApiKey(activeKey))?.orgId).toBe(org.id);
    expect(listed.some(k => k.id === 'key_live_default_demo_supershelf')).toBe(false);
  });
});

describe('token generation via API key', () => {
  let studentToken;

  it('mints a strict student token with no identity in it', async () => {
    const res = await call(app, 'POST', '/api/v1/tokens/generate', {
      headers: { 'x-api-key': activeKey },
      body: {
        documentId: secDoc.id,
        expiresInSeconds: 7200,
        allowDownload: false,
        allowPrint: false,
        userEmail: '',
        watermarkText: ''
      }
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.permissions).toEqual({ allowDownload: false, allowPrint: false });
    studentToken = res.body.token;

    const v = TokenService.verifyToken(studentToken, secDoc.id);
    expect(v.valid).toBe(true);
    expect(v.payload).toMatchObject({ allowDownload: false, allowPrint: false, userEmail: '', watermarkText: '' });
    expect(JSON.stringify(v.payload)).not.toMatch(/Alex Rivera|LMS-9402/);
  });

  it('mints an elevated faculty token with the key as a Bearer header', async () => {
    const res = await call(app, 'POST', '/api/v1/tokens/generate', {
      token: activeKey,
      body: {
        documentId: secDoc.id,
        expiresInSeconds: 14400,
        allowDownload: true,
        allowPrint: true,
        userEmail: 'vance@omni-lms.edu',
        watermarkText: 'FACULTY COPY: Prof. David Vance'
      }
    });
    expect(res.status).toBe(200);
    expect(res.body.permissions).toEqual({ allowDownload: true, allowPrint: true });
    expect(TokenService.verifyToken(res.body.token, secDoc.id).payload).toMatchObject({
      allowDownload: true,
      allowPrint: true
    });
  });

  it('rejects requests without a key or with the published demo key', async () => {
    expect((await call(app, 'POST', '/api/v1/tokens/generate', { body: { documentId: secDoc.id } })).status).toBe(401);
    expect(
      (
        await call(app, 'POST', '/api/v1/tokens/generate', {
          headers: { 'x-api-key': 'ss_live_64656661756c745f73757065725f7368' },
          body: { documentId: secDoc.id }
        })
      ).status
    ).toBe(401);
  });

  it('lets clients decode permissions from the token payload', () => {
    const parts = studentToken.split('.');
    expect(parts).toHaveLength(2);
    const decoded = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    expect(decoded).toMatchObject({ docId: secDoc.id, dl: false, pr: false, email: '', wm: '' });
  });

  it('lists documents only with a key', async () => {
    expect((await call(app, 'GET', '/api/v1/documents')).status).toBe(401);
    const res = await call(app, 'GET', '/api/v1/documents', { headers: { 'x-api-key': activeKey } });
    expect(res.status).toBe(200);
    expect(res.body.documents.length).toBeGreaterThanOrEqual(3);
  });
});

describe('LMS stays a separate application', () => {
  it('ships its own package, server and static files', () => {
    for (const f of ['lms/package.json', 'lms/server.js', 'lms/index.html', 'lms/app.js', 'lms/styles.css']) {
      expect(fs.existsSync(path.join(root, f)), f).toBe(true);
    }
    expect(read('server/index.js')).not.toContain("app.use('/lms'");
    expect(read('client/src/components/Navbar.jsx')).not.toContain('/lms');
  });

  it('never exposes the API key or permission controls in browser code', () => {
    const html = read('lms/index.html');
    const appJs = read('lms/app.js');
    expect(html).toContain('EduSphere');
    expect(html).toContain('view-library');
    expect(html).toContain('view-reader');
    for (const forbidden of [
      'ss_live_',
      'modal-apikey',
      'view-simulator',
      'modal-permissions',
      'badge-perm-download'
    ]) {
      expect(html).not.toContain(forbidden);
    }
    expect(appJs).not.toContain('ss_live_');
    expect(appJs).not.toContain('openPermissionCustomizer');
    expect(appJs).toContain('LmsClient');
    expect(appJs).toContain('openEbookInViewer');
    expect(appJs).toContain("watermark: ''");
  });

  it('does not inject student identity into watermarks', () => {
    const serverCode = read('lms/server.js');
    expect(serverCode).not.toContain('${userName} (${userEmail})');
    expect(serverCode).toContain("const watermarkText = '';");
    expect(serverCode).toContain("const userEmail = '';");
    const overlay = read('client/src/components/Viewer/WatermarkOverlay.jsx');
    expect(overlay).toContain('Licensed Student copy');
    expect(overlay).toContain('student@edusphere.edu');
  });
});

describe('LMS backend (in process)', () => {
  async function fetchLms(url) {
    const res = new PassThrough();
    let status = 0;
    res.writeHead = code => {
      status = code;
    };
    const chunks = [];
    res.on('data', c => chunks.push(c));
    const done = new Promise(resolve => res.on('end', resolve));
    await handleRequest({ url, method: 'GET', headers: {} }, res);
    await done;
    return { status, body: Buffer.concat(chunks).toString('utf8') };
  }

  it('reports health on port 5000', async () => {
    const { status, body } = await fetchLms('/api/health');
    expect(status).toBe(200);
    expect(JSON.parse(body)).toMatchObject({ service: 'EduSphere LMS Application', port: 5000 });
  });

  it.each(['/.env', '/server.js', '/package.json', '/..%2f.env', '/%2e%2e/server/data/db.json'])(
    'does not leak server files via %s',
    async leakPath => {
      const { body } = await fetchLms(leakPath);
      expect(body).not.toContain('SUPERSHELF_API_KEY');
      expect(body).not.toContain("import http from 'http'");
      expect(body).not.toContain('"passwordHash"');
      expect(body).toBe(read('lms/index.html'));
    }
  );

  it('still serves its own static assets', async () => {
    expect((await fetchLms('/app.js')).body).toBe(read('lms/app.js'));
    expect((await fetchLms('/styles.css')).body).toBe(read('lms/styles.css'));
  });
});
