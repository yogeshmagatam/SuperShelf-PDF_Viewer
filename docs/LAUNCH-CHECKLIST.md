# Launch checklist

Work through this before opening sign-up. Each item has an owner and a way to prove it is done. **Everything marked 🔴 blocks launch.**
Tick the boxes in a copy of this file or a tracking issue, and keep it as the record of what was checked and when.

Launch is "go" when every 🔴 item is ticked, the open 🟡 items have a date, and the launch owner has signed the last section.

## Legal and privacy

| | Item | How to verify |
| --- | --- | --- |
| 🔴 | A **company** (or you as an individual) is named in the legal texts: `LEGAL_COMPANY_NAME`, address, contact email | `/legal/privacy` shows no `[SET …]` markers |
| 🔴 | **Grievance Officer** named and reachable (required in India): `LEGAL_GRIEVANCE_OFFICER_NAME/EMAIL` | the mailbox receives a test message |
| 🔴 | A **lawyer reviewed** `legal/` (privacy policy, terms, DPA, sub-processors) for your company and countries | written sign-off; then set `LEGAL_REVIEWED=true` so the DRAFT banner disappears |
| 🔴 | The **sub-processor list** matches what you really use (hosting, storage, Sentry, Grafana, payments, email) | compare with `render.production.yaml` or the AWS account |
| 🔴 | Sign-up requires accepting Terms and DPA, and the version is stored | create an organization; `terms_version` and `terms_accepted_at` are set |
| 🔴 | Lead form requires consent and stores `consent_at` | submit a lead without ticking: refused; with: stored |
| 🔴 | **Export** and **deletion** tested end to end on staging | follow [runbooks/data-requests.md](runbooks/data-requests.md#testing-it) |
| 🟡 | Retention set deliberately: `ANALYTICS_RETENTION_DAYS`, `AUDIT_RETENTION_DAYS`, `LEAD_RETENTION_DAYS`, `API_KEY_LOG_RETENTION_DAYS` | values in the environment; stated in the privacy policy |
| 🟡 | Data-request procedure agreed, with a mailbox and a 30-day clock | [runbooks/data-requests.md](runbooks/data-requests.md) |
| 🟡 | **Breach plan** agreed: who decides, who notifies, within 72 hours (GDPR) and to the Data Protection Board (DPDP) | [runbooks/incident-response.md](runbooks/incident-response.md#suspected-security-incident) |
| 🟡 | Register of processing and a short risk assessment kept (GDPR Art. 30) | a document in your records |
| 🟡 | Company registrations done: GST (India), tax setup in Stripe or Razorpay | confirmation emails |
| 🟡 | If you sell to EU readers: an EU representative or DPO if required | counsel's advice |

## Billing

| | Item | How to verify |
| --- | --- | --- |
| 🔴 | **Provider chosen and verified**: Stripe (international) or Razorpay (India, INR, UPI). Business verification (KYC) approved | provider dashboard shows live mode available |
| 🔴 | Three products created with prices matching `server/billing/plans.js`: IDs set in `STRIPE_PRICE_*` or `RAZORPAY_PLAN_*` | `GET /api/v1/billing` lists the plans; checkout shows the right amount |
| 🔴 | **Webhook** endpoint added: `https://app.…/api/v1/billing/webhooks/stripe` (or `/razorpay`) with its signing secret in `*_WEBHOOK_SECRET` | provider dashboard shows deliveries answered `200` |
| 🔴 | Events enabled. Stripe: `checkout.session.completed`, `customer.subscription.created/updated/deleted`. Razorpay: all `subscription.*` | dashboard |
| 🔴 | **Full cycle on staging in test mode:** subscribe, plan changes and limits rise; switch plan; payment fails (test card) and status shows past due; cancel and plan returns to Free | checklist in the test notes |
| 🔴 | Replaying a webhook changes nothing; a webhook with a wrong signature is refused | provider "resend" button; `curl` with a bad signature returns 400 |
| 🔴 | Live mode keys are **only** in the production environment group, test keys only in staging | Render environment groups |
| 🟡 | Stripe customer portal configured (invoices, payment method, cancellation, plan switching) | `POST /api/v1/billing/portal` returns a portal URL that opens |
| 🟡 | Invoices and tax: GST invoices for Indian customers, VAT/sales tax settings elsewhere | provider tax settings |
| 🟡 | Refund and dunning (failed payment) emails reviewed | provider settings |
| 🟡 | Pricing page and the plan table in [ONBOARDING.md](ONBOARDING.md) match `plans.js` | read both |
| 🟡 | **Views allowance** per plan decided (see [COSTING.md](COSTING.md#7-unit-economics-do-the-plans-cover-the-costs)) | decision recorded |

## Security

| | Item | How to verify |
| --- | --- | --- |
| 🔴 | **ZAP baseline and API scans** run on staging; no high or medium findings left open (or each accepted in writing) | [security/ZAP-AND-PENTEST.md](security/ZAP-AND-PENTEST.md) |
| 🔴 | **Penetration test** done by an external party (scope in the document above), or a written decision to launch on the ZAP scan and the self-assessment alone with a date for the pen test | report, or the decision |
| 🔴 | Production secrets are unique and strong; no secrets in the repository | `git log -p` search; [runbooks/rotating-secrets.md](runbooks/rotating-secrets.md) |
| 🔴 | `SELF_SIGNUP_ENABLED` is **false** until the last step of this list | environment |
| 🟡 | Content Security Policy shipped (or accepted as open) | response headers |
| 🟡 | Email verification for sign-up (or sign-up limited to invited users at first) | [ARCHITECTURE.md](ARCHITECTURE.md#7-where-it-will-grow) |
| 🟡 | 2-step verification on GitHub, Render, Cloudflare, Sentry, the payment provider and the domain registrar | each account's security page |
| 🟡 | Dependabot alerts reviewed; `npm audit` clean at high and critical | CI |

## Performance and reliability

| | Item | How to verify |
| --- | --- | --- |
| 🔴 | **k6 load tests** pass their thresholds on staging: view and analytics endpoints, at the traffic you expect plus a 3× margin | [LOAD-TESTING.md](LOAD-TESTING.md); results saved |
| 🔴 | Capacity numbers written down: readers supported per instance, when to add one | the notes from the load test |
| 🔴 | **Backup and restore drill** done in the last 30 days, and the weekly restore test is green | [runbooks/restoring-backups.md](runbooks/restoring-backups.md) |
| 🔴 | **Uptime monitor** alerts a human, in two regions, on `/api/health`; an alert was fired on purpose and received | [MONITORING.md](MONITORING.md) |
| 🔴 | Sentry receives an error from staging (API and browser) with a readable stack trace | trigger a test error |
| 🟡 | Dashboard and alert rules loaded in Grafana; on-call rota and phone numbers written down | [runbooks/incident-response.md](runbooks/incident-response.md#contacts-and-access) |
| 🟡 | A rollback has been rehearsed once on staging | [runbooks/incident-response.md](runbooks/incident-response.md#bad-release) |
| 🟡 | Cloudflare WAF, rate rules and caching rules set as in [DEPLOYMENT.md](DEPLOYMENT.md) | Cloudflare dashboard |
| 🟡 | Cost alerts: a budget alarm on the hosting account at 80% of the expected bill | billing settings |

## Product and support

| | Item | How to verify |
| --- | --- | --- |
| 🔴 | A new person can follow [ONBOARDING.md](ONBOARDING.md) alone and get a protected document on a page | have someone try it, time it |
| 🟡 | Support mailbox, a response-time promise, and a status page | links in the footer or the legal pages |
| 🟡 | Welcome and failed-payment emails reviewed | provider and mailbox settings |
| 🟡 | A pricing and sign-up page exists on the marketing site, linking to the Terms and Privacy Policy | open it |

## Launch day

1. [ ] All 🔴 items above ticked; open 🟡 items have owners and dates.
2. [ ] Production is on the tagged release; `GET /api/health` returns `ok` and the right `release`.
3. [ ] Live-mode payment: buy the cheapest plan with a real card, confirm the plan changes, then refund and cancel.
4. [ ] Set `SELF_SIGNUP_ENABLED=true` and deploy.
5. [ ] Create a real organization the way a customer would; export its data; delete it.
6. [ ] Watch the dashboard and Sentry for an hour, and the payment provider's webhook log for failures.
7. [ ] Announce.

| Sign-off | Name | Date |
| --- | --- | --- |
| Launch owner | | |
| Legal review | | |
| Security | | |
