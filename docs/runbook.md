# Runbook

How to put HTML-to-PDF online and keep it running. The files are in `deploy/`.

Nothing here has been run on real hosting yet, because the host is not chosen (decision D-7). The compose files, the Caddy configuration and the firewall script were tried on one computer.

## What you need

| Item | Notes |
|---|---|
| App machine | Linux with Docker. 2 processors and 4 GB of memory is a starting guess. Public ports 80 and 443. |
| Converter machine | Linux with Docker, in the same private network. Five converters and three checkers can use up to 13 GB of memory at their limits, so start with 8 processors and 16 GB. No public ports. IPv6 off. |
| Database | Managed PostgreSQL 18, private network only, encrypted storage, daily snapshots kept for 30 days |
| Bucket | Private S3-compatible storage, encrypted, no public access |
| Email | An SMTP account and a sending domain |
| Domain | An A record that points to the app machine |

Keep production keys apart from the keys of any other environment.

## 1. Build the images

Merge to `main`, then add a version tag:

```sh
git tag v1.0.0
git push origin v1.0.0
```

The Release workflow stores four images at `ghcr.io/<owner>/<repository>/`. If the packages are private, sign in on both machines with a token that can only read packages.

## 2. Prepare the database

Run once, as the owner of the database:

```sh
psql "$OWNER_URL" -v ON_ERROR_STOP=1 -v app_password=... -v migrator_password=... -f deploy/roles.sql
```

This makes two accounts. `app_migrator` owns the tables. `app_user` can only read and write rows, and the web app uses that one.

## 3. Prepare the bucket

- Block all public access.
- Create a key that can read, write and delete objects in this bucket only.
- Allow `GET` requests from the app's own address if the provider asks for a CORS rule.
- Add a lifecycle rule that deletes objects after 31 days, in case the cleanup task fails.

## 4. Prepare email

Add the SPF, DKIM and DMARC records your email provider gives you. Send a test message to two providers and check that all three pass.

## 5. Start the app machine

1. Copy `deploy/app/` to the machine.
2. Next to it, write `.env` with the App values of `.env.example` and the four values named at the top of `deploy/app/compose.yaml`. Set `APP_ENV=production`, use an `https` address in `APP_ORIGIN`, and end `DATABASE_URL` and `MIGRATION_DATABASE_URL` with `?sslmode=verify-full`.
3. Restrict the file: `chmod 600 .env`. If the host has a secret store, create the file from it.
4. Create the tables: `docker compose run --rm tools node apps/web/cli/migrate.ts`
5. Start: `docker compose up -d`
6. Create the first admin: `docker compose run --rm tools npm run admin:create -- you@your-domain`

Caddy gets the public certificate by itself once the domain points to the machine.

## 6. Start the converter machine

1. Copy `deploy/converter/` to the machine.
2. On the app machine, save the certificate that signs the private connection: `docker compose exec caddy cat /data/caddy/pki/authorities/local/root.crt > caddy-root.crt`. Copy it next to the converter's `compose.yaml`.
3. Write `.env` with the values named at the top of `deploy/converter/compose.yaml`. `CONVERTER_TOKEN` is the only secret on this machine. `DENIED_HOSTS` must hold the app's own domain and public address.
4. Run `sudo sh firewall.sh 10.0.0.5:8443` with the private address of the app machine. Run it again after each restart, for example from a systemd unit that starts after Docker.
5. Start: `docker compose up -d`

In the host's own firewall, allow the converter machine to reach port 8443 on the app machine and nothing else in the private network. This backs up the script.

## 7. Watch it

- Let the host call `https://your-domain/api/health` every minute and email the owner when it fails. An alert from inside the app cannot report that the app is down.
- The app emails `OWNER_ALERT_EMAIL` when fewer than 80% of at least 20 conversions in an hour succeed, and when SMS use reaches 80% of the daily cap.
- Set `ERROR_MONITORING_DSN` to send errors to a Sentry-compatible service. Personal data is removed first.
- Read the logs with `docker compose logs`. Docker keeps up to 200 MB for each container. The privacy page promises to delete logs after 30 days, so check the age of the oldest lines once the service has real traffic.

## Release a new version

1. Read the changes and wait for all checks to pass.
2. Push a new tag and wait for the images.
3. On the app machine, set `TAG` in `.env`, then run `docker compose pull`, the migration command and `docker compose up -d`.
4. On the converter machine, set the same `TAG`, then run `docker compose pull` and `docker compose up -d`. A job that is interrupted runs again once.
5. Convert one page.

To go back, set the previous `TAG` and run `docker compose up -d`. Migrations are not undone, so a change to the tables must still work with the version before it.

## When something is wrong

| Sign | Look at |
|---|---|
| Jobs wait and never start | `docker compose logs egress converter` on the converter machine. A wrong token or certificate shows here. |
| Many `ACCESS_BLOCKED` or `SITE_UNREACHABLE` failures | The failure list in the admin overview. A site may be refusing the service. |
| One user or site causes trouble | Suspend the user or block the site in the admin screens |
| A key leaked | Replace it first, then restart. A new `BETTER_AUTH_SECRET` signs everyone out, and each admin needs `npm run admin:reset-second-factor` before the next sign-in. A new `CONVERTER_TOKEN` must be changed on both machines. |
| Data was lost | [restore.md](restore.md) |

## Regular work

- Weekly: read the results of the Monday check. Fix critical problems within 2 days and high ones within 7.
- Monthly: repeat the security scans and install system updates on both machines.
- Yearly: repeat the outside audit. Do the same after a large change to sign-in or the converter.
- When Playwright changes, change its version in `package.json`, `apps/converter/package.json` and `apps/converter/Dockerfile` together.

## Launch checklist

- [ ] Decisions made on the SMS provider (D-2), hosting (D-7), the auditor (D-9) and the product name (D-10)
- [ ] Legal pages completed by a lawyer, and `TERMS_VERSION` changed from `draft-1`
- [ ] Every line of [manual-checks.md](manual-checks.md) done, with a date
- [ ] Database restore tried on the real host
- [ ] The 40-page quality set agreed and passed
- [ ] Outside audit finished, with no open critical or high finding
- [ ] Uptime check and owner alert tested
- [ ] Owner's sign-off
