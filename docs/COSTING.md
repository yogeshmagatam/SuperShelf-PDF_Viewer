# Costing: AWS hosting and domain

What it costs to run SuperShelf, so you can price plans and decide when to move from the simple host to AWS.

> **Read this first.** Unit prices below were checked in November 2026 against public pricing pages and price aggregators
> (sources at the end), but the AWS prices are **US East (N. Virginia)**. Mumbai (`ap-south-1`) is usually 5 to 15% higher, and
> AWS changes prices. Treat every total as an estimate within about ±25%, and confirm in the
> [AWS Pricing Calculator](https://calculator.aws/) before you commit. Rupee figures use **₹90 per US$**, an assumption; change it.
> The workload numbers (traffic, storage) are assumptions too, listed with each scenario, so replace them with yours.

## 1. The short answer

| Stage | Hosting | Monthly cost | When it fits |
| --- | --- | --- | --- |
| **Launch** (recommended start) | Render + Cloudflare R2 (what `render.production.yaml` sets up) | **about $100 to $150** (₹9,000 to ₹13,500) for staging and production | first customers, up to a few thousand readers a month |
| **AWS, lean** | one Fargate task, small RDS, one load balancer | **about $71** (₹6,400) for production only | you need AWS (customer demand, credits, Mumbai region) but traffic is small |
| **AWS, production-ready** | 2 tasks in 2 zones, Multi-AZ database, Redis, NAT, WAF | **about $260** (₹23,500), **about $300** with a small staging | paying customers who expect high availability |
| **AWS, scale** | 6 to 10 tasks, larger Multi-AZ database, replicas | **about $900 to $1,500** (₹81,000 to ₹135,000) | thousands of active organizations |

**Domain: about $10 to $15 a year** (₹900 to ₹1,350) for a `.com`, and every subdomain (`app.`, `api.`, `cdn.`,
`staging.`) is free.

**The cost that surprises people is not the servers, it is the bandwidth for PDFs** (section 5). Plan for it before the first large customer.

## 2. Domain

You need one domain. Everything else (`app.`, `api.`, `cdn.`, `staging.`) is a free subdomain of it.

| Item | Cost | Notes |
| --- | --- | --- |
| `.com` at Cloudflare Registrar | **$10.46 per year** (≈ ₹940), the same on renewal | aggregators list this price; Cloudflare sells at wholesale, so there is no renewal jump |
| `.com` at other registrars | $10 to $20 per year, often $1 to $3 for the first year, then $15+ | check the **renewal** price, not the promotion |
| `.in` | roughly ₹600 to ₹1,200 per year *(not verified: prices vary by registrar)* | needs an Indian registrar; suits an India-first brand |
| `.io`, `.app`, `.dev` | about $12 to $50 per year | `.io` is the most expensive |
| Route 53 domain registration (if you want everything in AWS) | about $15 per year for `.com` | convenient, but costs more than Cloudflare |
| DNS hosting | **free** at Cloudflare; **$0.50 per month** per hosted zone in Route 53 | |
| TLS certificates | **free** (Cloudflare, and AWS Certificate Manager) | |
| WHOIS privacy | free at Cloudflare | |
| Business email on the domain (support@, legal@) | $0 to about $7 per user per month | Zoho free tier and Google Workspace are common; the legal pages need a real contact address |

**Recommendation:** register the domain at Cloudflare. DNS, the CDN, the firewall and the registrar are then one account, with no
renewal surprises, and you keep that choice whether you host on Render or AWS.

Domains to set up (all free once you own the domain): `app.` (dashboard and API), `api.` (integrations), `cdn.` (the SDK), and
the `staging.` versions of each. See [DEPLOYMENT.md](DEPLOYMENT.md#cloudflare-domains-tls-cdn-and-waf).

## 3. Launch hosting: Render and R2 (current setup)

Render's prices change, and I could not verify them live, so these are **approximate**: check
[render.com/pricing](https://render.com/pricing).

| Item | Staging | Production |
| --- | --- | --- |
| Web service | Starter, about $7 | 2 × Standard (2 GB), about $50 |
| PostgreSQL | smallest plan, about $6 | about $20 to $55 depending on size |
| Redis (Key Value) | free or about $10 | about $10 |
| Cron jobs (backups, restore test) | a few cents | a few cents |
| Cloudflare R2 storage | free up to 10 GB, then **$0.015 per GB-month** | same; **egress is free** |
| Cloudflare plan | Free | Free, or Pro at about $25 per month for the managed firewall rules |
| **Total** | **about $15 to $25** | **about $80 to $125** |

That is **about $100 to $150 a month** for both. It scales by raising the instance size, which is simple, but Render has no
equivalent of AWS's fine-grained networking and compliance tooling, which is why the AWS option exists.

## 4. AWS costs

### 4.1 Unit prices used

| Service | Price (US East) | Per month |
| --- | --- | --- |
| Fargate ARM (Graviton), per vCPU-hour | $0.03238 | $23.64 per vCPU |
| Fargate ARM, per GB-hour | $0.00356 | $2.60 per GB |
| RDS PostgreSQL `db.t4g.micro`, single-AZ | about $0.016 per hour | $11.68 |
| RDS PostgreSQL `db.t4g.small`, Multi-AZ | $0.064 per hour (single-AZ is half) | $46.72 (single-AZ $23.36) |
| RDS `db.t4g.medium`, Multi-AZ | $0.130 per hour | $94.90 |
| RDS gp3 storage | about $0.115 per GB-month (double for Multi-AZ) | 100 GB Multi-AZ ≈ $23 |
| Application Load Balancer | $0.0225 per hour plus about $0.008 per LCU-hour | ≈ $16.43 plus ≈ $5 |
| Public IPv4 address (every one, in use or not) | $0.005 per hour | $3.65 each |
| NAT gateway | $0.045 per hour plus $0.045 per GB processed | $32.85 plus data |
| ElastiCache `cache.t4g.micro` | about $0.016 per hour | $11.68 |
| S3 Standard | about $0.023 per GB-month | 500 GB ≈ $11.50 |
| Data transfer out to the internet | about $0.09 per GB after 100 GB free | see section 5 |
| CloudFront | first 1 TB and 10 million requests a month free, then about $0.085 per GB (India edges cost more) | |
| AWS WAF | $5 per web ACL, $1 per rule, $0.60 per million requests | ≈ $15 |
| CloudWatch Logs | about $0.50 per GB ingested | ≈ $5 to $15 |
| Secrets Manager | $0.40 per secret | 10 secrets ≈ $4 (SSM Parameter Store standard is free) |
| Route 53 | $0.50 per hosted zone, $0.40 per million queries | ≈ $1 |
| ECR (image storage) | $0.10 per GB-month | ≈ $1 |

Why ARM: the image builds for both architectures, and Graviton Fargate is about 20% cheaper than x86 for the same size.

### 4.2 Scenario A: lean (one environment, no high availability)

Assumes: 50 GB of documents, a few thousand views a month.

| Line | Sizing | $/month |
| --- | --- | --- |
| Fargate | 1 task, 0.5 vCPU / 2 GB | 17.02 |
| RDS PostgreSQL | `db.t4g.micro`, single-AZ, 20 GB | 13.98 |
| Load balancer | 1 ALB | 22.27 |
| Public IPv4 | 1 task + 2 ALB addresses | 10.95 |
| S3 | 50 GB | 1.15 |
| Route 53, ECR | | 1.00 |
| CloudWatch | | 5.00 |
| Redis | none: rate limits stay per instance (one task) | 0 |
| **Total** | | **≈ $71** (₹6,400) |

Trade-offs: one task means a deploy or a crash is a short outage, and a single-AZ database has no automatic failover. It is
fine for a pilot. Backups still work (RDS automated backups plus the daily `pg_dump`).

### 4.3 Scenario B: production-ready (recommended for paying customers)

Assumes: 500 GB of documents, 100 GB through the NAT gateway a month, 1 TB of reader traffic through CloudFront (inside the free tier).

| Line | Sizing | $/month |
| --- | --- | --- |
| Fargate | 2 tasks in 2 zones, 1 vCPU / 2 GB each | 57.68 |
| RDS PostgreSQL | `db.t4g.small` **Multi-AZ**, 100 GB | 69.72 |
| ElastiCache Redis | 1 × `cache.t4g.micro` (shared rate limits) | 11.68 |
| Load balancer | ALB + 2 public IPv4 addresses | 29.57 |
| NAT gateway | 1 gateway + address + 100 GB (tasks in private subnets) | 41.00 |
| S3 | 500 GB + requests | 12.50 |
| S3 backups bucket | 100 GB of dumps | 2.30 |
| AWS WAF | 1 web ACL, a few rules | 15.00 |
| CloudWatch | logs and alarms | 15.00 |
| Secrets Manager, Route 53, ECR | | 6.00 |
| CloudFront | inside the free tier | 0 |
| **Total (production)** | | **≈ $260** (₹23,500) |
| Staging (shares the ALB, 1 small task, micro database) | | ≈ $40 |
| **Production plus staging** | | **≈ $300** (₹27,000) |

Ways to cut it: skip the NAT gateway by running tasks in public subnets with locked-down security groups plus a free S3 gateway
endpoint (saves about $41, costs about $7 in IPv4 addresses); use Cloudflare's WAF instead of AWS WAF (saves $15); buy Reserved
Instances or a Compute Savings Plan after three months of stable usage (about 20 to 40% off Fargate and RDS).

### 4.4 Scenario C: scale

At roughly **6 to 10 Fargate tasks (2 vCPU / 4 GB), an `r6g.large` Multi-AZ database with a read replica, a larger Redis, several TB
of storage and CloudFront traffic beyond the free tier**, expect **$900 to $1,500 a month** before bandwidth. At that point
the database and bandwidth dominate. Past this, the design changes (section 7 of [ARCHITECTURE.md](ARCHITECTURE.md#7-where-it-will-grow)),
and a Reserved Instance or Savings Plan commitment is worth it.

### 4.5 One-off AWS costs and credits

- Moving to AWS is a few days of work (Terraform or CDK, the migration step, DNS), the main cost being time.
- **AWS Activate** gives startups credits (up to about $1,000 without an investor, and more through an accelerator or VC), which can cover the first year of Scenario A or B.
- Free tier (12 months for new accounts) covers part of RDS and a little EC2, but not Fargate, so do not plan around it.

## 5. Bandwidth: the cost to watch

Documents are served through the API (so every view is token-checked and counted), and they are sent with `Cache-Control: private, no-store`, so a
CDN cannot cache them. Every view therefore leaves AWS to the internet. Using a 5 MB average PDF:

| Views per month | Data out | Served from AWS directly (about $0.09 per GB after 100 GB) | Through CloudFront (1 TB free, then about $0.085 per GB) | From Cloudflare R2 (free egress) |
| --- | --- | --- | --- | --- |
| 1,000 | 5 GB | $0 | $0 | $0 |
| 20,000 | 100 GB | $0 | $0 | $0 |
| 100,000 | 500 GB | ≈ $36 | $0 | $0 |
| 1,000,000 | 5 TB | ≈ $441 | ≈ $340 | $0 (under $5 of read operations) |
| 10,000,000 | 50 TB | ≈ $4,500 | ≈ $3,800 (volume tiers apply) | $0 (under $10 of read operations) |

Two things follow:

1. **Plan limits must price this in.** A customer who runs a viral 5 MB document with a million readers costs about $400 to deliver on AWS. The plans in
   `server/billing/plans.js` limit documents and storage but **not views**. Add a monthly view allowance before you sell a large plan (section 7).
2. **The fix is architectural, and already on the roadmap:** after the token check, redirect the viewer to a short-lived signed URL of the file on object storage behind a CDN. With R2 the
   bandwidth is free, and with CloudFront it is cheap. The API keeps counting views and enforcing access. See [ARCHITECTURE.md](ARCHITECTURE.md#7-where-it-will-grow).

This is also why Render plus R2 is a good launch choice: documents already sit in R2, whose egress is free.

## 6. Other running costs

| Item | Cost | Notes |
| --- | --- | --- |
| Sentry | free for one developer; Team about $26 per month | errors for API and browser |
| Grafana Cloud | free tier is enough to start | metrics, logs, dashboards, alerts |
| Uptime monitor | free tier (UptimeRobot, Better Stack) to about $25 per month | at least two regions |
| GitHub Actions | free for public repositories; 2,000 free minutes a month for private ones | CI uses about 20 minutes per run |
| Payment fees (Stripe or Razorpay) | roughly 2 to 3% plus a fixed fee per charge, plus 18% GST on the fee in India | confirm current rates with the provider |
| Support email, status page | $0 to about $30 per month | |

## 7. Unit economics: do the plans cover the costs?

Plans in `server/billing/plans.js`: Starter $19, Pro $79, Business $249 per month.

- Payment fees take about 3% plus GST on the fee, so about $0.60, $2.50 and $8 per month.
- Storage costs almost nothing: a full Pro plan (25 GB) is about $0.60 a month on S3 or $0.38 on R2.
- **Fixed cost on Scenario B is about $260 a month**, so you break even at about **4 Pro customers** or about 14 Starter customers.
  On the launch host (about $125 a month), about **2 Pro customers**.
- The risk is bandwidth, not storage. A Pro customer's 25 GB can generate unlimited reads. **Add a monthly views allowance per plan** (for example
  Starter 5,000, Pro 50,000, Business 500,000 views) and bill overage, or move delivery to R2 or CloudFront.

## 8. Recommended path

1. **Now:** Render plus R2 (about $100 to $150 a month). Domain at Cloudflare ($10.46 a year).
2. **At about 20 paying organizations or the first request for a Mumbai region, a security questionnaire, or a private network:** move to AWS Scenario B (about $260 a month).
   Apply for AWS Activate first.
3. **Before the first large customer:** ship signed-URL delivery from R2 or CloudFront, and add a views allowance.
4. **After three months of stable AWS usage:** buy a Savings Plan.

## Sources

- AWS Fargate pricing, [aws.amazon.com/fargate/pricing](https://aws.amazon.com/fargate/pricing/), with Graviton rates from [Vantage](https://cur.vantage.sh/aws/amazonecs/aps1-fargate-arm-vcpu-hours:percpu) and [CloudChipr](https://cloudchipr.com/blog/aws-fargate-pricing)
- RDS PostgreSQL pricing, [aws.amazon.com/rds/postgresql/pricing](https://aws.amazon.com/rds/postgresql/pricing), [Spare Cores `db.t4g.small`](https://sparecores.com/database/aws/db.t4g.small), [`db.t4g.medium`](https://sparecores.com/database/aws/db.t4g.medium)
- NAT gateway, ALB and public IPv4: [CloudBurn NAT gateway](https://cloudburn.io/blog/aws-nat-gateway-pricing), [CloudBurn load balancing](https://cloudburn.io/blog/aws-elastic-load-balancing-pricing), [CloudZero VPC pricing](https://www.cloudzero.com/blog/amazon-vpc-pricing)
- Cloudflare R2: [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing), [Upstash summary](https://upstash.com/kb/cloudflare-r2-pricing-in-2026-storage-operations-and-real-monthly-bills)
- `.com` at Cloudflare ($10.46): [domainoffer.net](https://domainoffer.net/tld/com/cloudflare)
- Not verified: Mumbai-region AWS rates, Render's current plan prices, `.in` registration prices, payment-provider fees. Check these before relying on them.
