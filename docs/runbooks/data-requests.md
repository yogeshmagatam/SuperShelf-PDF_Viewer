# Data requests: export, erasure and access

How to handle a request about personal data, under the GDPR (EU and UK) and India's Digital Personal Data Protection Act, 2023 (DPDP Act).
The legal texts are in `legal/`; the tools are in the dashboard (**Billing & Data**) and the API.

## Who decides, and what that means for you

| The person is | SuperShelf is | So |
| --- | --- | --- |
| a **reader** who filled in a lead form (their data belongs to the **customer** organization) | the processor | The **customer** answers. Pass the request on; help them use the tools below |
| a **dashboard user** (staff of a customer) | the controller of their account data | **We** answer, within 30 days |
| a **customer admin** wanting everything out, or deleted | the processor | They can do it themselves: **export** and **delete organization** |

Deadlines: one month under the GDPR (extendable by two for complex cases); under the DPDP Act, as the Rules set, and grievances within 90 days at most. **Our target is 7 days**,
and we acknowledge within 2 working days. Keep a record of every request and what was done (a spreadsheet is enough: date, who, type, decision, date closed).

## Intake

1. Requests arrive at the contact address and Grievance Officer address in the Privacy Policy (`LEGAL_CONTACT_EMAIL`, `LEGAL_GRIEVANCE_OFFICER_EMAIL`), or through a customer.
2. **Acknowledge** within 2 working days: say what you will do and by when.
3. **Verify identity** in proportion to the risk: for an account, the request must come from the email on the account (or the customer admin confirms). For a reader, confirm they control the email address in question
   (reply to it). Do not ask for more personal data than you need, and never send data to an unverified address.
4. **Decide who is responsible** (table above). For a reader's request, forward it to the customer admin the same day and tell the requester that you did.

## Reader asks to delete their data

Done **by the customer** (or by us on the customer's written instruction):

- Dashboard: **Billing & Data, Erase a reader's data**, enter the email. Confirms the number of leads removed.
- API (admin session): `DELETE /api/v1/leads?email=person@example.com` returns `{ "removed": N }`.
- One lead: `DELETE /api/v1/leads/:id`.

What happens: all leads with that email in that organization are deleted, the document lead counters are corrected, and an audit entry is written **with a hash of the email, never the email itself**.
Telemetry events are not linked to a person (they carry a random session id), so nothing else needs deleting.

**Still holds the data afterwards:** webhook deliveries already sent to the customer's systems (their copy; tell the customer), encrypted backups (gone within 35 days), and delivery records for up to 90 days
(they can contain the lead payload; if urgent, delete the rows by hand: `DELETE FROM webhook_deliveries WHERE payload::text ILIKE '%person@example.com%' AND org_id = '<org>'`).
Say so honestly in the reply.

## Reader asks for a copy of their data (access)

The customer exports their leads (**Leads Capture, Export CSV**) and filters to that email, or uses `GET /api/v1/leads` and filters. Send the person only their own rows.

## Dashboard user asks about their own account

| Request | How |
| --- | --- |
| **Copy** | Name, email, role, sign-in method and their entries in the activity log (the customer's **Activity** tab, or `SELECT * FROM audit_log WHERE actor_id = '<user id>'`). Send as a file to the verified email |
| **Correct** | The customer admin or support edits the name; email changes need verification of the new address |
| **Delete the account** | If they belong to one organization, ask the admin to remove them (**Team**), then delete the user row if no other membership remains (below). If they are the only admin, offer to delete the organization instead |
| **Object or restrict** | Disable the account (`disabled = true`) and record the reason |

Remove one person's account completely:

```sql
-- check first: the user must belong to no organization
SELECT * FROM memberships WHERE user_id = '<id>';
DELETE FROM users WHERE id = '<id>';   -- sessions go with it (ON DELETE CASCADE)
```

Their past entries in the audit log keep a text label (their email at the time). If the request must reach those too, replace the label: `UPDATE audit_log SET actor_label = 'deleted user' WHERE actor_id = '<id>'`, then
`UPDATE audit_log SET actor_id = NULL WHERE actor_id = '<id>'`.

## An organization wants everything (portability)

Dashboard, **Billing & Data, Export all data**: a ZIP with `README.txt`, `organization.json`, `members.json`, `documents.json`, `documents/` (the PDFs), `leads.csv` and `.json`, `analytics_events.csv`, `webhooks.json`
(without secrets), `api_keys.json` (without key values), and `audit_log.csv`. Limit: 5 per hour. If an export of a very large organization times out, run it again (it is read-only), or ask engineering to run it from a worker.

## An organization wants to delete everything

Dashboard, **Billing & Data, Delete this organization**: type the organization name; choose to wait the grace period (14 days, cancellable) or erase immediately. Billing is cancelled at once.
What is erased: the organization, all documents (and their PDFs), leads, analytics, members and their sessions, API keys, webhooks, the activity log, and every account that belonged to no other organization.
What is kept: a row in `erasure_log` (an id, dates and counts, no personal data) as proof; billing records the law requires (the payment provider's); encrypted backups for up to 35 more days.

On request, confirm in writing: the date of erasure (`SELECT * FROM erasure_log WHERE org_id = '<org>'`) and the backup expiry date (erasure date plus 35 days).

If the request came by email and the person cannot sign in, an engineer can run it for them after verifying the admin's identity: set `deletion_requested_at` and `deletion_scheduled_for` on the organization (the hourly sweep does the rest), or call the endpoint with their agreement.

## Refusing or limiting a request

You may refuse manifestly unfounded or excessive requests, or where the law requires keeping data (tax records, a legal hold). Tell the person why, and that they can complain to the regulator
(the Data Protection Board of India, or their local data protection authority). Record the reason.

## Testing it

Before launch, and after any change to these features, on **staging**:

1. Sign up a test organization. Upload a document with a lead gate. Submit leads from two emails (tick consent).
2. Export: unzip it. Confirm the PDFs, both leads, and that no password hash or secret appears.
3. Erase one email. Confirm the other lead remains and the counter dropped.
4. Request deletion with the grace period; confirm the date; cancel; request again with "immediate"; wait a minute; confirm the organization, its documents and its files are gone, and that `erasure_log` has a row.
5. Confirm another organization's data was untouched.

The automated tests in `tests/api/launch.test.js` cover each step; this is the human check on the deployed system.

## Breach involving personal data

Not a request but related: follow [incident-response.md](incident-response.md#suspected-security-incident). Customers must hear from us **within 48 hours** (DPA section 9) so they can meet their own 72-hour
deadline to the authority, and, under the DPDP Act, notify the Data Protection Board and the affected people.
