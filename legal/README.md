# Legal texts

`privacy-policy.md`, `terms-of-service.md`, `dpa.md` and `subprocessors.md` are **templates written for this product**. The server fills in the
placeholders and serves them at `/legal`, `/legal/privacy`, `/legal/terms`, `/legal/dpa` and `/legal/subprocessors`.

> ⚠️ **These are not legal advice, and they have not been reviewed by a lawyer.** Laws differ by country and change (India's DPDP Rules are being phased in),
> and mistakes here can be expensive. Have a qualified lawyer adapt and approve them for your company, products and customers **before launch**. Until then the pages show a
> DRAFT banner.

## What they cover

| Document | Purpose | Key points |
| --- | --- | --- |
| Privacy Policy | Tells people what you collect and why | two roles (controller for dashboard users, processor for readers' data), legal bases, retention, transfers, rights, grievance officer, children, cookies |
| Terms of Service | The contract with each customer | plans and limits, acceptable use, customer is the controller of reader data, liability cap, governing law |
| Data Processing Addendum | Article 28 GDPR and DPDP Data Processor terms | instructions, security (Annex 2), sub-processors with 30 days' notice, breach notice within 48 hours, deletion periods, standard contractual clauses |
| Sub-processors | The list of third parties | must match what you actually use |

## Set-up

1. Set these environment variables (see `server/.env.example`; in Render, the `supershelf-legal` group):
   `LEGAL_COMPANY_NAME`, `LEGAL_COMPANY_ADDRESS`, `LEGAL_CONTACT_EMAIL`, `LEGAL_GRIEVANCE_OFFICER_NAME`, `LEGAL_GRIEVANCE_OFFICER_EMAIL`, `LEGAL_JURISDICTION_CITY`, and if not India, `LEGAL_GOVERNING_LAW`.
   Anything unset shows as `[SET …]` on the page, so you cannot miss it. In production the server will not start with self-sign-up on and no company name.
2. Edit the Markdown to match reality: the sub-processor table, retention periods, the plans in the Terms, the countries you sell to.
3. Send it to your lawyer. Apply their changes **in these files** (they are versioned with the code, and reviewed in pull requests).
4. Set `LEGAL_REVIEWED=true`. The DRAFT banner disappears.

## Changing them later

- Edit the file, and **bump `LEGAL_VERSION`** (a date such as `2027-03-01`). New sign-ups and new lead captures store the version they accepted.
- For a material change, email customers at least 30 days ahead (Terms section 11, DPA section 7 for sub-processors).
- Keep the old versions in Git history. That history is your record of what each customer agreed to.

## What the software does for compliance

| Obligation | In the product |
| --- | --- |
| Consent for lead capture (GDPR Art. 7, DPDP s. 6) | the lead form needs a ticked checkbox; the server refuses without it and stores `consent_at` and the notice version |
| Notice | links to the Privacy Policy on the lead form and the sign-up page |
| Access and portability | **Export all data** (ZIP) for each organization |
| Erasure | erase a reader's leads by email; delete a whole organization (with grace period) |
| Storage limitation | automatic deletion of old analytics events, audit entries and webhook delivery records |
| Security safeguards | listed in DPA Annex 2, tested by the security tests |
| Breach notification | process in `docs/runbooks/incident-response.md` |
| Records of consent and acceptance | `leads.consent_*`, `organizations.terms_*` |
| Grievance redressal (India) | named officer and address in the Privacy Policy; procedure in `docs/runbooks/data-requests.md` |
