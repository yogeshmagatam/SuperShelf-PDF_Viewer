# Data Processing Addendum

**Version {{version}}** · forms part of the Terms of Service between {{companyName}} ("Processor", "SuperShelf") and the Customer ("Controller")

This Addendum applies where SuperShelf processes personal data on behalf of the Customer. It meets Article 28 of the EU and UK GDPR
and the corresponding duties of a Data Processor under India's Digital Personal Data Protection Act, 2023 ("DPDP Act"). It is accepted when
the Customer accepts the Terms of Service, and needs no signature. If you need a countersigned copy, email {{contactEmail}}.

## 1. Definitions

"Personal Data", "Processing", "Controller", "Processor", "Data Subject" and "Personal Data Breach" have the meaning in the GDPR. For the DPDP Act,
"Controller" means Data Fiduciary, "Processor" means Data Processor and "Data Subject" means Data Principal. "Applicable Data Protection Law" means the GDPR, the UK
GDPR, the DPDP Act and any other data-protection law that applies to the processing. "Sub-processor" means a third party the Processor engages to process
Personal Data.

## 2. Subject matter and roles

The Customer is the Controller (Data Fiduciary) and SuperShelf the Processor (Data Processor) for the Personal Data in **Annex 1**. For Customer
dashboard users' account data, SuperShelf acts as an independent controller as the Privacy Policy describes.

## 3. Instructions

SuperShelf processes Personal Data only on the Customer's documented instructions, which are: this Addendum, the Terms, the Customer's configuration
of the service and its use of the API and dashboard. SuperShelf will tell the Customer if it believes an instruction breaks Applicable Data Protection Law.
Processing required by law is allowed, and SuperShelf will tell the Customer first unless the law forbids it.

## 4. The Customer's responsibilities

The Customer is responsible for having a lawful basis and, where needed, valid consent for the Personal Data it collects through SuperShelf, for giving
Data Subjects the notices the law requires (the SuperShelf lead form records the Data Subject's consent and its version, but the wording of the Customer's own notice
is the Customer's), for the accuracy of what it uploads, and for using retention settings and the erasure tools appropriately.

## 5. Confidentiality

SuperShelf ensures that everyone it authorizes to process Personal Data is bound by confidentiality, and that access is limited to those who need it.

## 6. Security

SuperShelf maintains the measures in **Annex 2** and will not materially lower them. They take account of the risk, the state of the art and cost, as
Article 32 GDPR requires, and the "reasonable security safeguards" the DPDP Act requires.

## 7. Sub-processors

The Customer gives general authorization for the Sub-processors listed at {{appUrl}}/legal/subprocessors. SuperShelf will give at least **30 days'**
notice (by email or in the dashboard) before adding or replacing one. The Customer may object on reasonable data-protection grounds within that period; if
the parties cannot resolve it, the Customer may end the affected service and receive a pro-rata refund. SuperShelf binds each Sub-processor to terms
no less protective than this Addendum and remains responsible for its performance.

## 8. Data Subject requests

SuperShelf gives the Customer tools to answer requests itself: **export** of the organization's data, **erasure** of a person's leads by email or id, and
**deletion** of the organization. If a Data Subject contacts SuperShelf directly about Customer data, SuperShelf will refer them to the Customer and will not respond
substantively without the Customer's approval, unless the law requires. SuperShelf will give other reasonable help, at the Customer's cost where it is substantial.

## 9. Personal Data Breaches

SuperShelf will notify the Customer **without undue delay and in any event within 48 hours** of becoming aware of a Personal Data Breach affecting Customer
Personal Data, with the information it has (nature, categories and approximate numbers, likely consequences, measures taken), and will keep the
Customer updated. This lets the Customer meet its own duties: 72 hours to the supervisory authority under the GDPR, and notice to the Data Protection Board of India and affected
Data Principals under the DPDP Act. SuperShelf will take reasonable steps to contain and fix the breach.

## 10. Assistance

Taking account of the nature of processing, SuperShelf will reasonably help the Customer with data protection impact assessments and consultations with authorities, and with
the security and breach duties above.

## 11. Return and deletion

During the term the Customer can export its data and delete it at any time. When the Agreement ends or the Customer deletes its organization, SuperShelf erases the
Customer's Personal Data from production within **14 days** (or immediately on request) and from backups within a further **35 days**, unless the law requires
longer storage, in which case it keeps the data protected and uses it only for that purpose. SuperShelf will record the erasure of each organization and confirm it on request.

## 12. Audits

On reasonable written request (not more than once a year unless there has been a breach) SuperShelf will give the Customer the information needed to show
compliance with this Addendum, including summaries of security tests and Sub-processor certifications, and will allow audits, including inspections, by the Customer or its auditor under
confidentiality and during business hours, on 30 days' notice and without disrupting the service. The Customer bears the costs.

## 13. International transfers

SuperShelf will transfer Personal Data out of the EEA, the UK or Switzerland only if a lawful mechanism applies. The parties agree that where such a transfer is made and
the GDPR requires it, the **Standard Contractual Clauses (EU 2021/914), Module Two (controller to processor)** and, for onward transfers to Sub-processors, **Module Three**, are
incorporated: Clause 7 docking applies; in Clause 9 option 2 (general authorization) applies with the notice period in section 7; in Clause 11 the optional language does not apply; in Clause 17 the law is that of
**Ireland**; in Clause 18 the courts are those of **Ireland**; Annexes 1 to 3 are Annex 1, Annex 2 and the Sub-processor list below. The **UK Addendum** (version B1.0) is incorporated for UK transfers. For Personal Data
of Data Principals in India, SuperShelf will not transfer it to a country the Government of India has restricted under section 16 of the DPDP Act.

## 14. Liability

Each party's liability under this Addendum is subject to the limits in the Terms, except where the law does not permit it.

## 15. Term and order of precedence

This Addendum lasts as long as SuperShelf processes Personal Data for the Customer. If it conflicts with the Terms on data protection, this Addendum prevails; for transfers, the Standard Contractual Clauses prevail.

## Annex 1: Details of processing

| | |
| --- | --- |
| **Subject matter** | Hosting and showing the Customer's PDF documents, analytics on their use, and lead capture |
| **Duration** | The term of the Agreement, plus the deletion periods in section 11 |
| **Nature and purpose** | Storage, delivery, display, analysis and transmission of data to provide the service the Customer has requested |
| **Data Subjects** | The Customer's readers and leads; the Customer's staff who use the dashboard; people named in uploaded documents |
| **Categories of data** | Name, email address, company and role that a reader submits; consent record; reader session identifier, pages viewed, time on page, search terms, device label, approximate location (country and city); the contents of uploaded documents, which may include any category the Customer chooses to upload |
| **Special categories** | None intended. The Customer must not collect special-category data through the lead form. |
| **Frequency** | Continuous |

## Annex 2: Technical and organizational measures

- **Access control:** named accounts, least privilege, administrator and member roles per organization; API keys with scopes; session cookies that are `HttpOnly` and `SameSite=Strict`; rate limiting on sign-in and public endpoints.
- **Isolation:** every record belongs to an organization and every query is scoped to it; automated tests check that one organization cannot read another's data.
- **Document protection:** private by default; short-lived signed tokens; allowed-domain controls; optional watermark and download or print restrictions.
- **Encryption:** TLS for all traffic; encryption at rest in the database and object storage; secrets in a managed secret store and rotated on a schedule.
- **Passwords:** salted, slow hashing; no plain-text storage; session tokens stored only as hashes.
- **Logging and monitoring:** structured logs with secrets removed; an audit log of sensitive actions; error and uptime monitoring with alerts.
- **Resilience:** daily database backups, a weekly automated restore test, storage protection against deletion, documented recovery steps.
- **Development:** code review, automated tests, dependency and vulnerability scanning on every change, a regular web security scan, and periodic external penetration testing.
- **Incident response:** a written process for detection, containment, notification and review.
- **Retention and erasure:** automatic deletion of old analytics and audit data; self-service export and erasure; verified deletion of organizations.
- **People:** confidentiality obligations and security awareness for everyone with access.
