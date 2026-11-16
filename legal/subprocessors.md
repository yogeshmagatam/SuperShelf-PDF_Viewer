# Sub-processors

**Version {{version}}** · third parties that process Customer personal data on behalf of {{companyName}}

We notify Customers at least 30 days before we add or replace a sub-processor (see the [Data Processing Addendum]({{appUrl}}/legal/dpa)).
Each is bound by a data processing agreement.

| Sub-processor | What it does | Data | Location |
| --- | --- | --- | --- |
| Render Services, Inc. | Hosts the application and the PostgreSQL database | all Customer data | United States (Oregon) |
| Cloudflare, Inc. | Network edge (TLS, caching, firewall), R2 object storage for documents and backups | uploaded PDFs, backups, request metadata | Global network; storage region as configured |
| Functional Software, Inc. (Sentry) | Error monitoring | technical error details; cookies, request bodies and tokens are removed before sending | United States |
| Grafana Labs | Metrics and log dashboards | technical logs and metrics (no request bodies or secrets) | as configured |
| Stripe, Inc. or Razorpay Software Pvt. Ltd. | Payment processing for paid plans (whichever the Customer's checkout used) | billing contact, payment details held by the provider | United States / India |
| Google LLC | Optional "Sign in with Google" | name, email, profile picture of the signing-in user | United States / global |

> **For the operator:** this table is the starting list for the default deployment in `render.production.yaml`. Edit it to match what you actually use
> (for example AWS instead of Render, or an email provider) *before* launch, and keep it in step with `docs/COSTING.md` and the
> architecture. Changes need 30 days' notice to Customers.
