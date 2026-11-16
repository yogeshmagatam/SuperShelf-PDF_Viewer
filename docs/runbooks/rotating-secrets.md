# Rotating secrets

Rotate on a schedule, so it is routine, and immediately after a leak or when someone with access leaves.
Always do **staging first**, check it, then production. Each environment has its own secrets, so one rotation never
touches the other.

Where values live: Render environment groups `supershelf-<env>-secrets` and `supershelf-backup-secrets` (the app and
the backup jobs), GitHub environments `staging` and `production` (deploy tooling), and the owner's password manager.
Never paste a secret into chat, a ticket, or a commit.

| Secret | Used by | Rotate | Downtime | Section |
| --- | --- | --- | --- | --- |
| `SUPERSHELF_SECRET_KEY` | signs viewer tokens, and encrypts organization signing secrets | every 12 months | none, with the overlap | [below](#supershelf_secret_key-viewer-token-signing-key) |
| `ADMIN_PASSWORD` | bootstrap admin sign-in | every 90 days | none | [below](#admin_password) |
| Database credentials | `DATABASE_URL` | every 12 months | none or seconds | [below](#database) |
| R2 token, documents bucket | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | every 90 days | none | [below](#cloudflare-r2-tokens) |
| R2 token, backups bucket | `BACKUP_S3_*` | every 90 days | none | [below](#cloudflare-r2-tokens) |
| `METRICS_TOKEN` | Prometheus scrape | every 12 months | a missed scrape | [below](#monitoring-tokens) |
| Sentry auth token | CI source maps and deploy markers | every 90 days | none | [below](#monitoring-tokens) |
| Render deploy hooks | GitHub Actions | every 12 months | none | [below](#deploy-and-ci-credentials) |
| Cloudflare API token | CDN purge | every 90 days | none | [below](#deploy-and-ci-credentials) |
| GHCR token (`ghcr` in Render) | Render pulling the image | every 90 days | none | [below](#deploy-and-ci-credentials) |
| Customer API keys, webhook secrets, sessions | customers and users | on request | see section | [below](#customer-facing-credentials) |

A DSN (`SENTRY_DSN`, `CLIENT_SENTRY_DSN`) and `GOOGLE_CLIENT_ID` are identifiers that are public by design (the
browser receives them), not secrets, and need no rotation.

## After every rotation

1. `curl -s https://<host>/api/health | jq` shows `status: ok`, with `database` and `storage` both `ok`.
2. Sign in to the dashboard, open a document, and upload a small PDF to a test folder (this uses the database, the
   viewer token key and storage).
3. Check Sentry and the error rate for ten minutes.
4. Only then revoke or delete the **old** secret. Record the date in the password manager so the next rotation is on time.

## `SUPERSHELF_SECRET_KEY` (viewer token signing key)

The key signs the viewing tokens that embeds carry (24 hours by default, 30 days at most). Rotating it naively makes
every token already issued invalid. The overlap below avoids that: the old key keeps *verifying* tokens while only the
new key *signs* them.

1. Generate a key: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
2. In the environment group set:
   - `SUPERSHELF_SECRET_KEY_PREVIOUS` to the **old** key,
   - `SUPERSHELF_SECRET_KEY` to the **new** key.

   Save. Render redeploys, and all instances must get both values from the same group.
3. Verify (see above). New tokens are signed with the new key, and old embeds keep working.
4. **Re-encrypt the organization signing secrets** (see below) while both keys are still set:
   `cd server && npm run db:reencrypt-secrets`, run against the same database as the app (a Render shell or a one-off
   job). It must print `Re-encrypted N of N`. **Do not go on if it reports a failure.**
5. Wait for the longest token lifetime you issue (24 hours unless integrations ask for longer).
6. Remove `SUPERSHELF_SECRET_KEY_PREVIOUS` and save. Tokens signed with the old key now stop working, which is the
   point.

The server refuses to start if either key is shorter than 32 characters.

### Organization signing secrets

Organizations can generate their own token-signing secret in **API & Keys, Token Signing Secret** (the same
flow as API keys: shown once, rotate, revoke). They are stored **encrypted** with a key derived from
`SUPERSHELF_SECRET_KEY`, because signing needs the plain value. Two consequences:

- Rotating the platform key means re-encrypting them (step 4 above). If `SUPERSHELF_SECRET_KEY_PREVIOUS` is removed
  first, organizations with their own secret fail to open private documents until the old key is put back; set it
  again, run the script, then remove it.
- After a database leak, the encrypted secrets are useless without `SUPERSHELF_SECRET_KEY`. After a leak of **that
  key** as well, every organization should rotate its secret (**Rotate Secret**, then revoke the old one).

**If `SUPERSHELF_SECRET_KEY` is replaced without keeping the old value in `SUPERSHELF_SECRET_KEY_PREVIOUS`** (for example `server/.env` was recreated, or a new environment was started with a new key), the stored organization secrets can no longer be decrypted. Nothing breaks: they are ignored, tokens fall back to the platform key, one warning per secret is logged (`signing secret cannot be decrypted`), and **API & Keys, Token Signing Secret** shows them as *Unreadable* with an explanation. An administrator revokes the unreadable secret and, if wanted, generates a new one. If the old key is still known, setting it as `SUPERSHELF_SECRET_KEY_PREVIOUS` and running `npm run db:reencrypt-secrets` makes them readable again.

A customer rotates their own secret without any downtime: **Rotate Secret** makes a new one active while the previous
one keeps verifying existing tokens; revoke the old one once those tokens have expired. Revoking a secret ends every
token signed with it at once, which is the right response to a leaked secret.

## `ADMIN_PASSWORD`

The server creates the bootstrap admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and updates that password to the
environment value whenever they differ at start-up (existing sessions of that account end). Set a new value of at least 12 characters in the environment group and save. The
old password stops working at the next start. Other admins change theirs by being re-invited. Prefer named admin
accounts for people, and keep this account for emergencies.

## Database

If Render's database page offers to reset the credentials, use it. `DATABASE_URL` in `render.production.yaml` is read from
the database, so the web service and the backup jobs follow it, and a restart picks up the change (a few seconds of
errors; do it in a quiet hour). Check that the next backup run succeeds.

If you manage Postgres yourself, rotate without downtime by creating a second login role first:

```sql
CREATE ROLE supershelf_next LOGIN PASSWORD '<new>' IN ROLE supershelf;
```

Point `DATABASE_URL` at it, deploy, verify, then `DROP ROLE supershelf_old` (reassign anything it owns first). Do the
same for the restore-test database. A leaked database credential is an emergency: change it at once and then
review the [audit log](#emergency-rotation-after-a-leak).

## Cloudflare R2 tokens

Old and new tokens work at the same time, so this needs no downtime.

1. Cloudflare, R2, Manage API tokens, create a new token with **Object Read & Write on that bucket only** (separate
   tokens for `supershelf-<env>` and `supershelf-backups`).
2. Put the new access key ID and secret into `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` (or the `BACKUP_S3_*` pair in
   `supershelf-backup-secrets`). Save and let Render redeploy.
3. Verify. For the backup token, run the cron job once from Render ("Trigger run") and check that a new dump appears.
4. Delete the old token in Cloudflare.

## Monitoring tokens

- **`METRICS_TOKEN`**: set the new value in Render and in Grafana Alloy's environment at the same moment, then restart
  Alloy. Expect one or two missed scrapes. `SuperShelfInstanceDown` fires after three minutes, so keep the gap
  shorter than that.
- **Sentry auth token**: create a new internal-integration token with `project:releases` and `org:read`, update the
  `SENTRY_AUTH_TOKEN` GitHub secret, run a staging deploy to confirm source maps still upload, and revoke the old token.

## Deploy and CI credentials

- **Render deploy hooks**: regenerate the hook in the service's settings, then update `RENDER_DEPLOY_HOOKS` in the
  matching GitHub environment (the web service and its cron jobs, separated by spaces). A deploy from the Actions tab
  confirms it works.
- **Cloudflare API token** (`CLOUDFLARE_API_TOKEN`, cache purge only): roll it in Cloudflare and update the secret in both
  GitHub environments.
- **GHCR pull token**: create a new token with `read:packages`, update the `ghcr` registry credential in Render, trigger a
  deploy to prove the image still pulls, then revoke the old token.

## Customer-facing credentials

- **API keys**: a customer creates a new key (Dashboard, Developers, API keys), switches over, then revokes the old one.
  Only a hash is stored, so a key cannot be recovered or shown again. Prefer keys scoped to `documents:read` or
  `tokens:create`.
- **Webhook secrets**: the secret is shown only when the webhook is created. To rotate, create a new webhook with the
  same URL, update the receiver to verify with the new secret, and delete the old webhook.
- **All sessions** (after a suspected account compromise): every user must sign in again.

  ```sql
  DELETE FROM sessions;
  ```

  One person: remove their membership, or delete only their rows (`DELETE FROM sessions WHERE user_id = '<id>'`).

## Emergency rotation after a leak

If a secret was exposed (in a log, a screenshot, a commit, or a laptop that was lost), skip the overlaps and the
waiting. Containment matters more than convenience.

1. **Rotate the exposed secret now**: new value, deploy, verify.
   - For `SUPERSHELF_SECRET_KEY`, set **only** the new key and leave `SUPERSHELF_SECRET_KEY_PREVIOUS` empty. All
     outstanding viewer tokens stop working at once, and embedded viewers will fail until their pages request new
     tokens. That is the intended trade.
2. Revoke the old credential at its source (Cloudflare, Render, GitHub, Sentry) rather than just replacing it.
3. If a database or admin credential was exposed, also delete all sessions (above) and review the audit log
   (Dashboard, Team, Activity) and the Render logs for the exposure window: unknown admins, API keys, webhooks,
   or downloads.
4. If the leak was a commit, rotating is what protects you. Deleting the commit does not, because clones and CI logs keep
   it.
5. Follow the [security incident steps](incident-response.md#suspected-security-incident) and write it up.

`client_secret_*.json` files from the Google console, if any are lying around in a working copy, are not used by this
app, which only verifies Google ID tokens with the public client ID. They are git-ignored. Delete them, and reset the
client secret in the Google console if one ever left your machine.
