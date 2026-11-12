# Onboarding: from sign-up to your first reader

For new customers. About **15 minutes** to a protected document on your own website.
In the examples, replace `app.example.com` with your SuperShelf address (the one you sign in at) and `cdn.example.com` with the address your account manager
gave you for the SDK (often the same host).

## 1. Create your account

1. Open the sign-up page, enter your name, work email, organization name and a password of **at least 12 characters**.
2. Accept the Terms of Service and the Data Processing Addendum (the links open the full text). You can download or print them from `/legal`.
3. You land in the dashboard as the **administrator** of a new organization on the **Free plan**: 3 documents, 100 MB, 1 team member.

> If you do not see "Create an account", sign-up is by invitation: ask your administrator to add you under **Team**, or contact us.

## 2. Upload a document

1. **Documents, Upload.** Choose a PDF (up to 50 MB). The first view appears as soon as it is processed (a few seconds).
2. Choose the protection that fits:

| Setting | What it does |
| --- | --- |
| **Public** off (default) | Only people with a signed token can open it |
| **Allowed domains** | The viewer only works on the websites you list, such as `example.com, *.example.com` |
| **Watermark** | Overlays text (for example the reader's email) so leaked screenshots can be traced |
| **Allow download / print** | Off by default; turn on only when you want readers to keep a copy |
| **Prevent text selection / screen capture** | Deters copying; see the note below |
| **Lead gate** | Asks for name, email and company before the reader continues (up front, or after N pages) |

> The viewer makes copying and saving difficult, but nothing on a screen can be made impossible to capture. Treat these controls as deterrents and for tracing, not as a vault.

## 3. Put it on your website

Each document card in the dashboard shows its ID (`doc_xxxxxxxx`). Put it in this code, which works on any page. The simplest form:

```html
<div id="viewer" style="height: 80vh"></div>
<script src="https://cdn.example.com/sdk/supershelf.js"></script>
<script>
  SuperShelf({ documentId: 'doc_xxxxxxxx', token: 'TOKEN_FROM_YOUR_SERVER' }, '#viewer');
</script>
```

For a **public** document (Public switched on) you can leave out `token`. For a **private** one, your server creates a token for each reader, so only
people you choose can open it.

### Create tokens from your server

1. **API & Keys, Add client key.** Make **one key per client** (each system or partner that connects), name it after the client, and tick only the permissions it needs, such as **Create viewing tokens**. Copy the key now; it is shown once and stored only as a hash.
   The same screen is your access audit: for each key it shows whether the client is **Connected** (made a request in the last 24 hours), how many connections (IP address plus software) it came from, its request and refused-request counts, and its recent activity. Only you, signed in as an administrator, can change a key's permissions (**Permissions**) or revoke it. The client cannot, and the change applies to its very next request.
2. Call the API from your backend:

```bash
curl -X POST https://app.example.com/api/v1/tokens/generate \
  -H "X-API-Key: ss_live_xxxxxxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"documentId":"doc_xxxxxxxx","expiresInSeconds":3600,"userEmail":"reader@example.com","watermarkText":"reader@example.com"}'
```

```json
{ "success": true, "token": "eyJ...", "expiresAt": "2026-11-12T10:00:00.000Z", "permissions": { "allowDownload": false, "allowPrint": false } }
```

3. Pass `token` to the SDK as above. Tokens expire (1 hour to 30 days; 24 hours by default) and are tied to one document.

Never put an API key in a web page or an app: it belongs on your server. Full reference: `https://app.example.com/api/docs`.

You can also embed with a plain `<iframe src="https://app.example.com/embed/doc_xxxxxxxx?token=...">`.

## 4. See what readers do

- **Analytics:** all your documents together over the last 7, 30 or 90 days, compared with the period before: reading sessions, average time per session, how many readers reach the last page, leads and conversion, a daily trend, a ranking of your documents, the lead form's results, the most searched terms, devices, and a short "Worth a look" list (for example, a document most readers abandon at page 3). Click a document for its time on each page and where readers drop off. A "session" is one opening of the viewer: SuperShelf does not identify readers, so it never counts "people".
- **Leads Capture:** everyone who filled in the gate, with the time and the page. **Export CSV** downloads them (cells that could be read as spreadsheet formulas are made safe).
- **Webhooks (Team):** get a signed message the moment a lead arrives (`lead.captured`) or a document is ready (`document.ready`), and send it to your CRM. Verify the
  `X-SuperShelf-Signature` header as described in the API docs.

## 5. Invite your team

**Team, Add member.** Roles: **admin** (everything) and **member** (view documents and analytics, create short tokens). The Free plan has one seat; paid plans have more.

## 6. Plans and billing

**Billing & Data** shows your plan, usage against each limit, and the plans you can switch to.

| Plan | Price | Documents | Storage | Team |
| --- | --- | --- | --- | --- |
| Free | $0 | 3 | 100 MB | 1 |
| Starter | $19 / month (₹1,499) | 25 | 2 GB | 3 |
| Pro | $79 / month (₹5,999) | 250 | 25 GB | 10 |
| Business | $249 / month (₹19,999) | 2,000 | 200 GB | 50 |

When you reach a limit you will see a message saying which one; upgrading takes effect within seconds. If you downgrade, nothing is deleted: you simply cannot add more until you are under the new limit.
Cancel any time from the same page.

## 7. Your readers' data and your responsibilities

Leads are **personal data**, and **you** decide why you collect them, so:

- The lead form asks the reader to agree before sending, and records that agreement. Add your own privacy notice to the page that holds the viewer if the law where your readers live requires it.
- If a reader asks you to delete their data: **Billing & Data, Erase a reader's data**, enter their email. It takes seconds and covers all your documents.
- **Export everything** at any time (**Billing & Data, Export all data**): documents, leads, analytics, members and the activity log, as a ZIP.
- **Delete your whole organization** from the same page. There is a grace period (14 days) to change your mind; billing stops immediately.
- We process readers' data for you under the [Data Processing Addendum](/legal/dpa) (GDPR and India's DPDP Act). Our [Privacy Policy](/legal/privacy) and
  [list of sub-processors](/legal/subprocessors) are public.

## 8. Checklist before you go live

- [ ] Document protections set, and a test on a real page of your site (private document, valid token)
- [ ] **Allowed domains** lists only your production sites
- [ ] API keys have the smallest scope they need and live only on your server
- [ ] Lead form wording and your own privacy notice are in place
- [ ] A webhook (optional) delivers a test event to your CRM
- [ ] A second admin is added, so access never depends on one person

## 9. Getting help

Email the support address on the [Privacy Policy](/legal/privacy). Include the **request id** shown in any error message (it looks like `a1b2c3d4-...`): it lets us find exactly what happened.
