/**
 * End-to-end: an admin signs in, uploads a private PDF with an upfront lead gate,
 * signs a viewing token and copies the iframe embed snippet, a third-party page embeds
 * it, a visitor fills in the lead gate and reads the document, and the lead shows up
 * in the admin's dashboard.
 */
import http from 'http';
import { test, expect } from '@playwright/test';
import { PdfService } from '../../server/services/pdfService.js';
import { E2E_BASE_URL, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from './fixtures.js';

const TITLE = `E2E Pricing Guide ${Date.now()}`;
const VISITOR = {
  name: 'Riley Visitor',
  email: `riley+${Date.now()}@prospect.example`,
  company: 'Prospect Ltd',
  role: 'CTO'
};

function pdfFixture() {
  return Buffer.from(
    PdfService.createDocumentPdf({
      title: TITLE,
      pages: [
        { heading: 'Overview', body: ['End-to-end test document.', 'Page one of two.'] },
        { heading: 'Pricing', body: ['Enterprise tier details.', 'Page two of two.'] }
      ]
    })
  );
}

let customerSite;
test.afterAll(() => customerSite?.close());

test('login → upload → embed → view → lead capture', async ({ page, context }) => {
  let documentId;
  let embedSrc;

  await test.step('sign in as the administrator', async () => {
    await page.goto('/');
    await page.locator('input[type="email"]').fill(E2E_ADMIN_EMAIL);
    await page.locator('input[type="password"]').fill(E2E_ADMIN_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.getByRole('button', { name: 'Upload PDF' })).toBeVisible();
  });

  await test.step('upload a private PDF with an upfront lead gate', async () => {
    await page.getByRole('button', { name: 'Upload PDF' }).click();
    const form = page.locator('form').filter({ hasText: 'Lead Generation Gate' });
    await form
      .locator('input[type="file"]')
      .setInputFiles({ name: 'pricing.pdf', mimeType: 'application/pdf', buffer: pdfFixture() });
    await form.getByPlaceholder('e.g. Q4 Security & Compliance Whitepaper').fill(TITLE);

    const gateSection = form.locator('div.space-y-3').filter({ hasText: 'Lead Generation Gate' }).last();
    await gateSection.locator('input[type="checkbox"]').first().check();
    await gateSection.locator('select').selectOption('upfront');

    const uploaded = page.waitForResponse(
      r => r.url().endsWith('/api/v1/documents') && r.request().method() === 'POST'
    );
    await form.getByRole('button', { name: /upload document/i }).click();
    const res = await uploaded;
    expect(res.status()).toBe(201);
    documentId = (await res.json()).document.id;
    expect(documentId).toBeTruthy();

    // The dashboard opens the new document in its preview modal; close it.
    await expect(page.getByText(`ID: ${documentId}`)).toBeVisible();
    await page.locator('a:has-text("Open Standalone Tab") + button').click();
    await expect(page.getByText(`ID: ${documentId}`)).toBeHidden();
  });

  await test.step('copy the iframe embed snippet and mint a viewing token like a customer backend does', async () => {
    const card = page
      .locator('div')
      .filter({ hasText: TITLE })
      .filter({ has: page.getByTitle('Embed Snippets & API') })
      .last();
    await card.getByTitle('Embed Snippets & API').click();

    // The snippet carries a placeholder: the real token comes from the customer's server.
    await page.getByRole('button', { name: 'Iframe', exact: true }).click();
    const snippet = await page.locator('pre').filter({ hasText: '<iframe' }).first().innerText();
    expect(snippet).toContain(`/embed/${documentId}?token=TOKEN_FROM_YOUR_SERVER`);

    const minted = await page.evaluate(async id => {
      const r = await fetch('/api/v1/tokens/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: id, expiresInSeconds: 3600 })
      });
      return { status: r.status, body: await r.json() };
    }, documentId);
    expect(minted.status).toBe(200);
    embedSrc = `/embed/${documentId}?token=${minted.body.token}`;
  });

  await test.step('a private document is not viewable without the token', async () => {
    // Even the signed-in admin's session is not a viewing token.
    const res = await page.request.get(`/api/v1/documents/${documentId}/view`);
    expect(res.status()).toBe(401);
  });

  const host = await context.newPage();

  await test.step('a third-party page embeds the viewer', async () => {
    // A real customer site on its own origin, pasting the snippet the dashboard produced.
    // (It must be a real loopback server: Chrome's local-network checks block a
    // route-fulfilled page from framing localhost.)
    customerSite = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html><html><body><h1>Customer site</h1>
        <iframe id="supershelf" src="${E2E_BASE_URL}${embedSrc}&embedded=true" width="100%" height="680" style="border:0"></iframe>
      </body></html>`);
    });
    await new Promise(r => customerSite.listen(0, '127.0.0.1', r));
    await host.goto(`http://127.0.0.1:${customerSite.address().port}/`);
    await expect(host.getByRole('heading', { name: 'Customer site' })).toBeVisible();
  });

  const viewer = host.frameLocator('#supershelf');

  await test.step('the visitor fills in the lead gate', async () => {
    await expect(viewer.getByText('Unlock Full Document')).toBeVisible();
    await viewer.getByPlaceholder('Alex Morgan').fill(VISITOR.name);
    await viewer.getByPlaceholder('alex@company.com').fill(VISITOR.email);
    await viewer.getByPlaceholder('Acme Corp').fill(VISITOR.company);
    await viewer.getByPlaceholder('CTO / Engineer').fill(VISITOR.role);
    // Consent is required before details are sent (GDPR / DPDP Act).
    await viewer.getByRole('checkbox').check();

    const captured = host.waitForResponse(r => r.url().endsWith('/api/v1/leads') && r.request().method() === 'POST');
    await viewer.getByRole('button', { name: /continue reading/i }).click();
    expect((await captured).status()).toBe(201);
    await expect(viewer.getByText('Access Granted')).toBeVisible();
  });

  await test.step('the document renders once unlocked', async () => {
    await expect(viewer.getByText('Unlock Full Document')).toBeHidden();
    const canvas = viewer.locator('canvas').first();
    await expect(canvas).toBeVisible();
    await expect.poll(async () => canvas.evaluate(c => c.width * c.height)).toBeGreaterThan(0);
  });

  await test.step('the lead appears in the admin dashboard', async () => {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Leads Capture' }).click();
    const row = page.locator('tr').filter({ hasText: VISITOR.email });
    await expect(row).toBeVisible();
    await expect(row).toContainText(VISITOR.company);
    await expect(row).toContainText(TITLE);
  });
});
