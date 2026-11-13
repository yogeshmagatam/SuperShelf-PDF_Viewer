# Privacy Policy

**Version {{version}}** · {{companyName}} ("SuperShelf", "we", "us")

This policy explains what personal data SuperShelf collects, why, who sees it, how long we keep it, and the rights you have.
It applies to the SuperShelf website and dashboard at {{appUrl}}, the document viewer, the embed SDK and the API.

SuperShelf lets organizations ("Customers") share PDF documents through a secure viewer, see how readers use them, and
collect contact details from readers. That means two groups of people appear in our systems, and our role is different for each:

| Who you are | What we hold | Our role |
| --- | --- | --- |
| **Dashboard user**: you work for a Customer and sign in to SuperShelf | name, email, password hash or Google profile, activity log | **We decide** why and how this is used (controller / Data Fiduciary) |
| **Reader**: you open a document shared by a Customer, and may fill in a form | the details you submit, how you used the document | **The Customer decides**; we process on its behalf (processor / Data Processor) |

If you are a Reader, the organization that shared the document is responsible for your data, and you should contact it first
(its name is on the form you filled in). We will help it answer you. You can also contact us using the details below.

## 1. What we collect

**From dashboard users**

- Name, work email, and a salted hash of your password (never the password), or your Google profile name, email and picture if you sign in with Google.
- Your role in the organization, sign-in times, and an activity log (for example "uploaded a document") with the IP address the request came from.
- Billing details are handled by our payment provider ({{billingProviderNote}}). We keep the plan, status and the provider's customer reference, **not** card numbers.

**From readers (on behalf of the Customer)**

- If a document asks for details before you continue: the name, email, company and role you enter, the page where you were asked, the time, and the fact that you agreed (with the version of this notice).
- How you use the document: pages viewed, time on each page, search terms you type in the viewer, a device label (such as "Desktop"), a coarse location label, and a random session identifier that is not linked to your identity.

**From everyone**

- Technical request data (IP address, browser type, requested page, time) in server and security logs.
- Error reports (technical details of a crash, with cookies, request bodies and access tokens removed) sent to our error-monitoring provider.

We do **not** run advertising or cross-site tracking, we do **not** sell personal data, and the viewer does not set cookies on readers.

## 2. Why we use it, and our legal basis

| Purpose | Data | Basis (GDPR) / ground (DPDP Act) |
| --- | --- | --- |
| Provide the service: sign-in, hosting documents, showing analytics and leads to the Customer | account data, reader data | contract; for readers, the Customer's basis (typically your consent) |
| Capture a lead when you choose to submit the form | reader form data | your **consent**, which you can withdraw (see Your rights) |
| Security, abuse prevention, rate limiting, audit trail | IP address, logs, activity log | legitimate interests / legitimate uses |
| Billing and tax records | plan, invoices | contract; legal obligation |
| Diagnose faults and improve reliability | error reports, metrics | legitimate interests |
| Comply with the law and answer lawful requests | as required | legal obligation |

## 3. Who we share it with

- **The Customer** whose document you opened or whose account you belong to.
- **Sub-processors** that help us run the service: hosting, storage and delivery, error monitoring, payments, email. The current
  list, with locations, is at [{{appUrl}}/legal/subprocessors]({{appUrl}}/legal/subprocessors). We bind each to confidentiality and
  security obligations, and we give Customers notice before adding one.
- **Authorities**, when the law requires it. We tell the Customer first where we are allowed to.
- A buyer, if the business is sold, under the same commitments as this policy.

## 4. International transfers

Our infrastructure may be outside your country. Where personal data leaves the European Economic Area, the United Kingdom or
Switzerland we rely on the European Commission's Standard Contractual Clauses (and the UK Addendum) or an adequacy decision. For
data of people in India we transfer only as the Digital Personal Data Protection Act, 2023 allows, and not to any country the Government of
India restricts.

## 5. How long we keep it

| Data | Kept |
| --- | --- |
| Account data | while the account exists, then removed with the organization |
| Documents, leads, settings | until the Customer deletes them or the organization |
| Viewer analytics events | {{retentionAnalyticsDays}} days, then deleted automatically |
| Activity log | {{retentionAuditDays}} days, then deleted automatically |
| Webhook delivery records | 90 days |
| Server and security logs | up to 30 days |
| Backups | encrypted, deleted on a 35-day cycle |
| Billing records | as tax and accounting law requires |

When a Customer deletes its organization, we erase its data after a short grace period (14 days by default, or immediately on
request) and then it leaves our backups within 35 days. Deleted accounts that belonged to no other organization are removed too. A
Customer may also set a shorter retention for leads.

## 5A. Cookies

The dashboard sets one cookie, `ss_session`, to keep you signed in. It is `HttpOnly`, `SameSite=Strict`, and strictly necessary, so
no consent banner is needed. The viewer and SDK set no cookies on readers. Google sign-in, if you choose it, is governed by Google's policy.

## 6. Security

Data is encrypted in transit (TLS) and at rest by our storage and database providers. Passwords are hashed with a salted, slow
algorithm. Access to production data is limited to named staff and logged. Documents are never exposed to the browser as raw files: they
are streamed only after a signed, expiring token is checked. We monitor for errors and intrusion, test our defences, and keep a written
incident process. If a breach affecting you occurs, we will tell the Customer without undue delay, and
within the deadlines of the GDPR (72 hours to the authority) and the DPDP Act, and the Customer will tell you where the law requires it.
No system is perfectly secure, and we cannot promise otherwise.

## 7. Your rights

Depending on where you live you may have the right to: know what we hold about you and get a copy; have it corrected or completed;
have it erased; restrict or object to processing; move it to another service; withdraw consent at any time (withdrawal does not
affect what happened before); complain to a regulator; and, in India, nominate someone to exercise your rights if you die or cannot.
We do not make decisions about you by automated means that have legal or similar effects.

**How to exercise them**

- **Readers:** write to the Customer named on the form. Customers can erase a reader's data in the dashboard in seconds. You may also email
  us at {{contactEmail}} and we will pass your request on or act on it, usually within **30 days** (sooner where the law says so).
- **Dashboard users:** email {{contactEmail}} from the address on your account, or ask your organization's administrator.
- We may need to confirm who you are first.

**Grievance Officer (India):** {{grievanceOfficerName}}, {{grievanceOfficerEmail}}. We acknowledge complaints within 48 hours and
resolve them within the period the law sets. If you are not satisfied you can complain to the Data
Protection Board of India. EU and UK residents can complain to their local data protection authority.

## 8. Children

SuperShelf is for businesses and is not directed at children. Customers must not use lead forms to collect data from anyone under 18
(India) or under the age of digital consent in their country, unless they have obtained the consent the law requires. If you believe a child's data
reached us, tell us and we will delete it.

## 9. Changes

We will post changes here and change the version date. For a significant change we will email dashboard users. Using the service after a
change takes effect means you accept it; if you do not, you can delete your organization first.

## 10. Contact

**{{companyName}}**
- **Address:** {{companyAddress}}
- **Email:** {{contactEmail}}
- **Phone:** 18001237765
- **Grievance Officer:** {{grievanceOfficerName}} ({{grievanceOfficerEmail}})
