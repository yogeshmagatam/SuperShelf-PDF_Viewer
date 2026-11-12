# Incident response

For anyone on call. Start with **First ten minutes**, then jump to the section that matches the alert.
Dashboards, alerts and where each signal lives: [MONITORING.md](../MONITORING.md).

## First ten minutes

1. **Acknowledge** the page so nobody else starts the same investigation.
2. **Look at the real state**, in this order:
   - `curl -s https://app.supershelf.example/api/health | jq`: which check is failing (`database`, `storage`), the
     `release` that is serving, and the `jobs` counts.
   - Grafana dashboard "SuperShelf API": did the error rate or latency step up at a particular minute?
   - Sentry, `environment:production`, sorted by "last seen": what is the new or spiking issue, and in which release?
   - Render, the service's Events tab: was there a deploy, a restart, or a maintenance event at that time?
3. **Was it a deploy?** If the problem started right after a release, roll back first and investigate afterwards
   (see [Bad release](#bad-release)). A rollback is cheap and a long diagnosis is not.
4. **Classify** it and say so in the incident channel:

| Severity | Meaning | Response |
| --- | --- | --- |
| SEV1 | Site down, data loss, or a security breach | everyone needed, update customers every 30 minutes |
| SEV2 | Major feature broken or heavy errors for many customers | fix now, update customers every hour |
| SEV3 | Degraded or affecting a few customers | fix in working hours |

5. **Open an incident thread** in chat with: what you see, since when, severity, who is leading. Post a
   one-line status update on the status page for SEV1 and SEV2.

Write down times and what you tried as you go. It is far easier than remembering later, and it is the post-mortem.

## Service down

**Alert:** `SuperShelfInstanceDown`, or the uptime monitor reports `/api/health` failing.

| `/api/health` shows | Meaning | Go to |
| --- | --- | --- |
| no response / timeout / Cloudflare 52x | the web service is down or unreachable | below |
| HTTP 503, `database: error` | the database is unreachable or slow | [Database](#database-problems) |
| HTTP 503, `storage: error` | R2 / the bucket is unreachable or the credentials are wrong | [Storage](#storage-problems) |
| HTTP 200 but errors elsewhere | partial failure | [High error rate](#high-error-rate) |

If there is no response:

1. Open `https://<service>.onrender.com/api/health` directly, bypassing Cloudflare. If that works, the problem is
   Cloudflare or DNS: check the Cloudflare status page, the DNS records, and the SSL mode (it must stay *Full (strict)*).
2. In Render, check the service's logs and events. A crash loop shows as repeated restarts. The usual causes are
   a bad configuration (the startup log lists every problem: `SuperShelf configuration is invalid`), a database that
   is behind (`Database has N pending migration(s)`), or out-of-memory.
3. If a deploy is the likely cause, roll back.
4. If the instance simply needs a restart, use Render's Manual Deploy, "Restart service".

## High error rate

**Alert:** `SuperShelfHighErrorRate` (more than 2% of requests are 5xx).

1. Dashboard, "5xx by route": is it one route or all of them? One route is a code bug. All routes points at a
   dependency (database, storage).
2. Sentry: open the top issue. The stack trace, the `release` tag and the request id show what broke and since when.
3. Loki: `{service="supershelf-api", env="production"} | json | level >= 50` for the underlying errors.
4. Common causes and fixes:

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| started with a release | a bug in that release | [roll back](#bad-release) |
| `ECONNREFUSED`, `timeout`, `too many clients` | database down or out of connections | [Database](#database-problems) |
| `AccessDenied`, `NoSuchBucket`, `SignatureDoesNotMatch` | R2 token rotated or revoked | [Storage](#storage-problems) |
| only upload or document view fails | storage, or a corrupt PDF | check the Sentry issue and request id |
| only Google sign-in fails | Google client ID or the allowed origins changed | check `GOOGLE_CLIENT_ID` and the Google console |

## High latency

**Alerts:** `SuperShelfHighLatency`, `SuperShelfEventLoopLag`, `SuperShelfMemoryGrowing`.

1. Dashboard, "Slowest routes": one route or everything?
2. **Event loop lag high** means the Node process is CPU-bound (PDF parsing and text extraction are the usual
   suspects). Check CPU on the Render service. Add an instance, or move up a plan, as the quick fix. Then find the
   route in Sentry performance.
3. **Database slow**: `/api/health` shows `details.database.latencyMs`. Above about 200 ms means trouble. In Render,
   open the database's metrics (connections, CPU, slow queries). Look for a missing index or a long transaction.
4. **Memory rising for hours** points to a leak. Restart the service to recover now, and open an issue with the
   memory graph. Large PDFs uploaded in parallel can also cause spikes (uploads are held in memory, up to 50 MB each).
5. If a single client is hammering one endpoint, see [Abuse](#abuse-or-traffic-spike).

## Database problems

**Signs:** `/api/health` has `database: error`, errors mentioning `pg` or `connect`, or high latency.

1. Render, the database page: is it available? Are connections at the limit? Is disk full?
2. If the database is in a failover or maintenance window, wait for it to recover (the app reconnects by itself).
3. If connections are exhausted, restart the web service (this drops its pool), then check whether something is
   leaking connections.
4. **Data was corrupted or deleted**: stop writes first (scale the web service to 0), then follow
   [restoring backups](restoring-backups.md). Do not "fix" data in place before you have a copy of the damaged state.
5. If a migration failed during a deploy, the release did not go out and the old version is still serving. Read the
   pre-deploy log, fix the migration, and deploy again. Never edit the `drizzle` migration table by hand.

## Storage problems

**Signs:** `/api/health` has `storage: error`, `AccessDenied`, or documents will not open or upload.

1. Check Cloudflare's status page for R2.
2. `AccessDenied` / `InvalidAccessKeyId`: the token was revoked or rotated without updating Render. Create a new R2
   token and update `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` ([rotating secrets](rotating-secrets.md)).
3. `NoSuchBucket`: check `S3_BUCKET` and `S3_ENDPOINT` match the environment.
4. **Objects deleted by mistake**: R2 has no object versioning. Use the Bucket Lock window, or the off-site copy
   described in [DEPLOYMENT.md](../DEPLOYMENT.md#storage-bucket-protection-versioning). On S3, restore the previous
   version of each object.

## Jobs backlog or failures

**Alerts:** `SuperShelfJobsBacklog`, `SuperShelfJobsFailing`. Jobs do background work: webhook deliveries, document
processing and session cleanup.

1. `/api/health` shows `jobs.failed` and `jobs.stuck` (pending for more than ten minutes).
2. Backlog with no failures usually means the worker is not running. Check that `RUN_WORKER` is not `false` and that
   at least one instance is up. Workers are safe to run on several instances at once.
3. Failures: Loki `msg="job failed"` shows the job type and the error, and Sentry has the final failure with a
   `jobType` tag. Webhook deliveries failing means the customer's endpoint is down, which is not our incident:
   deliveries retry with backoff.
4. To retry jobs that exhausted their attempts, once the cause is fixed:

   ```sql
   UPDATE jobs SET status = 'pending', attempts = 0, run_at = now(), locked_at = NULL
   WHERE status = 'failed' AND type = '<type>';
   ```

## Bad release

Roll back when a release correlates with the problem. Migrations are backwards compatible by policy, so the previous
code runs against the new schema.

1. GitHub, Actions, "Deploy production", the last good run, "Re-run all jobs". This redeploys that tag's image and waits
   until `/api/health` reports its `release`. Or use Render's Deploys tab and "Rollback".
2. Confirm: `curl -s .../api/health | jq .release` matches the old commit.
3. Open an issue with the Sentry link, then fix forward in a new tag.

If the bad release included a migration that broke something, do not roll back the schema. Fix forward with a new
migration, or contact whoever owns the data model.

## Redis problems

Redis only shares rate-limit counters. If it is down, rate limiting is skipped (each request is let through),
`/api/health` shows `redis: error` but stays 200, and nothing else breaks. It is not urgent, but you lose abuse
protection, so restore it within the hour: check the Key Value service in Render, and restart it if needed.
The app reconnects on its own.

## Abuse or traffic spike

1. Dashboard and Loki: find the client IP, API key prefix or path producing the traffic.
2. Cloudflare, Security, Events: add a WAF rule or a rate-limiting rule for that IP, ASN, or path. This is faster and
   cheaper than anything in the app.
3. If it is a customer's API key, revoke it (Dashboard, Developers, API keys, or `DELETE /api/v1/apikeys/:id`) and
   contact the customer.
4. If it is an attack on the login page, Cloudflare "Under Attack" mode is the fast switch. Turn it off afterwards.

## Suspected security incident

Examples: a secret in a log or screenshot, an unknown admin in the team list, unexplained audit-log entries, a leaked
API key, or a report from a researcher.

1. Make a private incident channel. Limit who knows until you have scoped it.
2. Preserve evidence: export the audit log (Dashboard, Team, Activity) and download the relevant logs before they rotate.
3. Contain: rotate whatever may have leaked, following [rotating secrets](rotating-secrets.md#emergency-rotation-after-a-leak).
   If sessions may be stolen, delete all of them (the same page shows how). Remove unknown members and API keys.
4. Scope: what could that secret reach, and for how long? Check the audit log and the access logs for that window.
5. If customer data may have been exposed, involve the business owner for notification duties (they can be legal and
   have deadlines, for example 72 hours under GDPR).

## After the incident

Within two working days, write a short blameless post-mortem: timeline, impact (who, how long), root cause, what
worked, what did not, and follow-up tasks with owners. For every incident, ask whether an alert should have fired
sooner, and whether the fix can be made so this cannot happen again. Update these runbooks with what you learned.

## Contacts and access

Keep this list current. It is the first thing someone new on call looks for.

| What | Where |
| --- | --- |
| On-call rota and escalation | PagerDuty / the team calendar |
| Hosting | Render dashboard (the `supershelf-production` services) |
| CDN, DNS, WAF, R2 | Cloudflare account |
| Errors | Sentry organization |
| Metrics, logs, dashboards | Grafana Cloud |
| Deploys | GitHub Actions in this repository |
| Status page | the provider's dashboard |
