# Monitoring

What runs where, how to set it up, and what pages whom. Incident procedures are in
[docs/runbooks](runbooks/).

| Signal | Tool | Where it is defined |
| --- | --- | --- |
| Errors (API) | Sentry project `supershelf-api` | `server/instrument.js`, `SENTRY_DSN` |
| Errors (browser) | Sentry project `supershelf-web` | `client/src/lib/sentry.js`, `CLIENT_SENTRY_DSN` |
| Uptime | External monitor on `/api/health`, plus a GitHub Actions backup check | `.github/workflows/synthetic-check.yml` |
| Metrics | Prometheus endpoint `GET /metrics`, scraped into Grafana Cloud | `server/observability/metrics.js` |
| Logs | JSON on stdout, streamed from Render to Grafana Cloud Loki | `server/http/logger.js` |
| Dashboard | Grafana | `ops/grafana/supershelf-dashboard.json` |
| Alerts | Prometheus rules, Sentry alert rules, uptime monitor | `ops/alerts/supershelf.rules.yml`, this page |
| Backup jobs | Failed cron run plus `BACKUP_ALERT_WEBHOOK_URL` | [Phase 5 backups](DEPLOYMENT.md#database-backups) |

Everything is optional at runtime: with no DSN and no `METRICS_TOKEN` the app runs exactly as before.

## Sentry

Create two projects, **Node** (`supershelf-api`) and **React** (`supershelf-web`), in one organization.
Each environment reports to the same project with a different `environment` tag, so staging noise
never mixes with production.

| Variable | Where | Value |
| --- | --- | --- |
| `SENTRY_DSN` | Render, per environment | DSN of `supershelf-api` |
| `CLIENT_SENTRY_DSN` | Render, per environment | DSN of `supershelf-web` |
| `SENTRY_ENVIRONMENT` | Render | `staging` or `production` (already in `render.production.yaml`) |
| `SENTRY_ORG` | GitHub variable | organization slug (source maps and deploy markers) |
| `SENTRY_CLIENT_PROJECT` | GitHub variable | `supershelf-web` |
| `SENTRY_AUTH_TOKEN` | GitHub secret | token with `project:releases` and `org:read` |

How it works:

- **API.** `instrument.js` is loaded with `node --import`, before Express, so requests, database
  queries and outgoing calls are traced. Only 5xx errors reach Sentry (a 4xx is the caller's mistake),
  plus background jobs that exhausted their retries (tagged `jobType`). Traces are sampled at 10% in
  production.
- **Browser.** The dashboard reads its settings from `/runtime-config.js`, which the server generates
  at request time, so **one image serves every environment** and no DSN is baked in. An error boundary
  shows a "Something went wrong" page and reports the crash.
- **Privacy.** Cookies, `Authorization`, `X-API-Key`, `X-Viewer-Token`, request bodies and
  `?token=` / `?key=` / `?code=` query values are removed before an event leaves the process or the
  browser (unit-tested). Users are not identified. **Session Replay is deliberately off**: it would
  record the protected documents on screen.
- **Releases.** Both sides report `release = git SHA` (the same value `/api/health` returns). The staging
  build uploads the browser source maps to Sentry using a BuildKit secret, then deletes them from the
  image, so readable stack traces never mean public source maps. Each deploy is recorded as a
  deploy marker, which lets Sentry say "first seen in release `abc123`".

### Sentry alert rules

Create these in Alerts, Create Alert, for each project, filtered to `environment:production` unless
noted. Route "page" to PagerDuty / on-call and "chat" to Slack.

| Name | Condition | Action |
| --- | --- | --- |
| New issue | A new issue is created | chat |
| Regression | An issue changes state from resolved to unresolved | chat |
| Error spike | Events in an issue are more than 50 in 10 minutes | page |
| Crash-free sessions (web) | Crash-free session rate is below 98% over 1 hour | chat |
| API failed transactions | Failure rate above 2% for 10 minutes | page |
| API slow transactions | p95 transaction duration above 1.5 s for 10 minutes | chat |
| Staging | Any of the above on `environment:staging` | chat only, never page |

## Uptime monitoring

Use an external service that is not hosted on Render or Cloudflare (Better Stack, UptimeRobot,
Pingdom or similar). Create these monitors, at a one-minute interval, from at least two regions, alerting only when
two regions agree:

| Monitor | URL | Passes when |
| --- | --- | --- |
| API health (production) | `https://app.supershelf.example/api/health` | HTTP 200 **and** body contains `"status":"ok"`, within 10 s |
| API health via `api.` | `https://api.supershelf.example/api/health` | same |
| SDK | `https://cdn.supershelf.example/sdk/supershelf.js` | HTTP 200 and the body is not empty |
| TLS certificates | the three hostnames | more than 14 days before expiry |
| Staging health | `https://app.staging.supershelf.example/api/health` | same as production, alerts to chat only |

`/api/health` is a real readiness check, not a ping. It runs `select 1` on the database and a
`HeadBucket` on file storage, each with a 3 s timeout, and returns **503** if either fails, so the
monitor catches a database or storage outage even while the web process is up. The response also has
per-check latency, the running `release`, and the number of failed or stuck background jobs. Redis is
reported but does not fail the check: rate limiting works without it.

```json
{ "status": "ok", "release": "a511629...", "checks": { "database": "ok", "storage": "ok", "redis": "ok" },
  "details": { "database": { "latencyMs": 1 } }, "jobs": { "failed": 0, "stuck": 0 } }
```

Render also uses `/api/health` as its health check, so an instance that cannot reach the database is
taken out of rotation automatically.

As a second opinion, `synthetic-check.yml` hits the same URLs from GitHub every 10 minutes and posts to
`ALERT_WEBHOOK_URL` (GitHub secret) on failure. It is slower and less reliable than a real monitor, but it
shares no infrastructure with it.

Point a public status page (Better Stack or Statuspage) at the production monitors if customers need one.

## Metrics

`GET /metrics` serves Prometheus metrics and requires `Authorization: Bearer $METRICS_TOKEN`. It is not
served at all when `METRICS_TOKEN` is unset. Render generates the token for each environment.

| Metric | Meaning |
| --- | --- |
| `http_request_duration_seconds` (histogram) | by `method`, `route` pattern and `status`; gives rate, errors and latency |
| `http_requests_in_flight` | requests being handled right now |
| `jobs_queue{status}` | background jobs by status, read from the database so it is correct across instances |
| `jobs_oldest_pending_age_seconds` | how long the oldest due job has been waiting |
| `jobs_failed_total{type}` | jobs that exhausted their retries |
| `nodejs_eventloop_lag_*`, `process_*`, `nodejs_heap_*` | runtime health: CPU, memory, event loop, GC |

The `route` label is the Express route pattern (`/api/v1/documents/:id`), never the raw URL, so
document IDs and scanner traffic cannot create endless label values.

### Scraping into Grafana Cloud

Run **Grafana Alloy** (one small container, or a Render background worker) with a scrape for each
environment. It adds the `env` label that the dashboard and alerts rely on:

```alloy
prometheus.scrape "supershelf_production" {
  targets         = [{ "__address__" = "app.supershelf.example", "env" = "production" }]
  scheme          = "https"
  metrics_path    = "/metrics"
  job_name        = "supershelf-api"
  scrape_interval = "30s"
  authorization { type = "Bearer", credentials = sys.env("SUPERSHELF_PRODUCTION_METRICS_TOKEN") }
  forward_to      = [prometheus.remote_write.grafana_cloud.receiver]
}
```

Repeat for staging. Because `/metrics` is on a public hostname, add a Cloudflare WAF rule on production that
blocks `/metrics` unless the request comes from Alloy's IP. The token is a second layer, not the only one.

## Logs

The API writes one JSON line per event to stdout (pino). Every request has a `req.id` that is also returned as
`X-Request-Id` and in error responses, so a customer report "request id abc..." leads straight to the log line
and, in Sentry, to the same request. Passwords, tokens, cookies and API keys are redacted. Health checks and
metric scrapes are not logged.

In Render, Settings, Log Streams: send each environment to Grafana Cloud Loki (or Better Stack) with the labels
`service=supershelf-api` and `env=<environment>`. In Grafana, Explore, Loki:

| Question | Query |
| --- | --- |
| Errors and warnings | `{service="supershelf-api", env="production"} \| json \| level >= 40` |
| Everything about one request | `{service="supershelf-api"} \| json \| req_id="<id>"` |
| Slow requests | `{service="supershelf-api"} \| json \| responseTime > 2000` |
| Failed jobs | `{service="supershelf-api"} \| json \| msg="job failed"` |

Pino levels: 30 info, 40 warn, 50 error, 60 fatal. Keep 30 days for production and 7 for staging.

## Dashboard

Grafana, Dashboards, New, Import, upload `ops/grafana/supershelf-dashboard.json`, then pick the Prometheus and
Loki data sources. It has an environment selector and shows: requests per second, 5xx rate, p95 latency,
oldest waiting job, requests by status, latency percentiles, slowest routes, 5xx by route, job queue, event loop lag,
memory, and the live error log. Keep it on the team screen or open it first in an incident.

## Alerts

| Alert | Fires when | Severity | Where it is defined |
| --- | --- | --- | --- |
| Site down | `/api/health` fails from two regions | page | uptime monitor |
| `SuperShelfInstanceDown` | the instance does not answer scrapes for 3 min | page | `ops/alerts` |
| `SuperShelfHighErrorRate` | more than 2% 5xx for 5 min (and traffic above 0.1 req/s) | page | `ops/alerts` |
| `SuperShelfHighLatency` | p95 above 1.5 s for 10 min (view, download and upload excluded) | chat | `ops/alerts` |
| `SuperShelfJobsBacklog` | oldest due job waiting more than 10 min | chat | `ops/alerts` |
| `SuperShelfJobsFailing` | any job exhausted its retries in the last hour | chat | `ops/alerts` |
| `SuperShelfEventLoopLag` | event loop p99 above 500 ms for 10 min | chat | `ops/alerts` |
| `SuperShelfMemoryGrowing` | memory above 700 MB and rising for 1 h | chat | `ops/alerts` |
| Error spike, new issue, regression | see the Sentry table above | page / chat | Sentry |
| Backup failed or stale | backup cron fails; restore test fails or the newest dump is over 36 h old | chat | backup scripts |
| Certificate expiring | fewer than 14 days left | chat | uptime monitor |

Load the rules into Grafana Cloud with `mimirtool rules load ops/alerts/supershelf.rules.yml`, or paste each
`expr` into a Grafana-managed rule. Route `severity=page` to PagerDuty and `severity=warn` to Slack. Every alert
links to its section in [the incident runbook](runbooks/incident-response.md).

The thresholds are starting points. After two to four weeks of real traffic, check the dashboard and move
each one to just above what normal looks like, so a page always means something.

## Setup checklist

1. Create the two Sentry projects, then set the DSN variables in Render and the three GitHub values for source maps.
2. Deploy to staging. Check `/runtime-config.js` shows the DSN, then throw a test error: in the browser console run
   `setTimeout(() => { throw new Error('sentry test') })` and confirm it appears in `supershelf-web` with a readable stack.
3. Create the uptime monitors and send a test alert to the on-call channel.
4. Start Alloy with the metrics tokens and import the dashboard and the alert rules.
5. Enable Render log streaming and confirm the error query returns rows.
6. Fire each alert once on staging (stop the database, or lower a threshold) and confirm who gets notified.
7. Repeat for production.
