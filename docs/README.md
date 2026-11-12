# SuperShelf documentation

Start here. Each document has one job.

| I want to… | Read |
| --- | --- |
| **Everything in one file: process from scratch, architecture, future work, AWS and domain costing** | [SUPERSHELF-GUIDE.md](SUPERSHELF-GUIDE.md) |
| **Run it and understand the working process, from zero to a live product** | [GETTING-STARTED.md](GETTING-STARTED.md) |
| **Understand how the system is built, and where it is going** | [ARCHITECTURE.md](ARCHITECTURE.md) |
| **Know what it costs (AWS, the domain, hosting) and how to price plans** | [COSTING.md](COSTING.md) |
| Deploy it (Docker, Render, Cloudflare, R2, backups, AWS mapping) | [DEPLOYMENT.md](DEPLOYMENT.md) |
| Watch it (Sentry, uptime, metrics, logs, dashboards, alerts) | [MONITORING.md](MONITORING.md) |
| Decide whether it is ready to launch | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md) |
| Load test it with k6 | [LOAD-TESTING.md](LOAD-TESTING.md) |
| Scan and pen-test it | [security/ZAP-AND-PENTEST.md](security/ZAP-AND-PENTEST.md) |
| Show a new customer how to start | [ONBOARDING.md](ONBOARDING.md) |
| Adapt the Terms, Privacy Policy and DPA | [../legal/README.md](../legal/README.md) |

## Runbooks (when something happens)

| Situation | Runbook |
| --- | --- |
| An alert fired, the site is down or slow | [runbooks/incident-response.md](runbooks/incident-response.md) |
| A secret leaked, or it is rotation day | [runbooks/rotating-secrets.md](runbooks/rotating-secrets.md) |
| Data was lost, or a restore drill | [runbooks/restoring-backups.md](runbooks/restoring-backups.md) |
| Someone asks for their data, or to delete it | [runbooks/data-requests.md](runbooks/data-requests.md) |

## The project in one paragraph

SuperShelf lets organizations share PDFs through a protected viewer they embed on their own sites, see how readers use them, and collect readers' contact details with consent.
It is a Node.js (Express) API with a React dashboard, PostgreSQL, S3-compatible file storage and a Postgres-backed job queue, shipped as one Docker image that runs on Render today and on AWS later. Plans (Free to Business)
limit documents, storage and team members, and are paid through Stripe or Razorpay. Privacy is built in: consent, per-organization data export and deletion, retention limits and an audit log.

## Documentation conventions

- Every command can be copied and run. Placeholders look like `xxxxxxxx` or `app.example.com`.
- Anything not verified is marked **not verified** where it appears. Prices and legal points change; check them before relying on them.
- When behaviour changes, change the document in the same pull request.
