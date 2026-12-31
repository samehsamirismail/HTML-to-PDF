# Security report

State on 2026-12-31, before launch. "Test" means an automated test that runs on every pull request. Nothing in this file is secret.

This is the developer's own check. The outside audit (SEC-17) has not been done, and the product should not launch without it.

| ID | What was built | Proof | State |
|---|---|---|---|
| SEC-01 | Keys are read on the server from the environment only | `check:bundle` searched the public files for every key in `.env`: none found. Gitleaks runs on each pull request. | Done |
| SEC-02 | Every setting is checked at start | Test: the app names wrong variables and never their values. The web container was also started without them and stopped with the names. | Done |
| SEC-03 | Admin role checked on each page and action, authenticator app required, session ends after 30 minutes without use | Tests call every admin route as a visitor and as a user | Done |
| SEC-04 | Email, Facebook and mobile sign-in through Better Auth, with one-time codes in our own table | Tests for expired, reused and wrong codes, wrong state in the Facebook flow and unsafe return paths | Facebook was tested against a stand-in, not against Meta. SMS has no provider yet. |
| SEC-05 | Every query is limited to the owner. Download links end within 5 minutes. | Test: a second user gets the same answer for someone else's record as for a missing one | Done |
| SEC-06 | Input is checked on the server, unknown fields and other origins are refused | Test on each kind of route | Done |
| SEC-07 | Queries take parameters. Titles are escaped. Scripts are removed from the files. | Tests with an SQL string in the search and a hostile page with a script in its title | Done |
| SEC-08 | Limits of PRD section 13.2, kept in the database | Tests go over the limits for sign-in, sign-up, codes, downloads and other requests | Done |
| SEC-09 | No CORS headers. Requests from another origin are refused. | Test | Done |
| SEC-10 | Security headers and a new script nonce for each page. Caddy redirects to HTTPS. | Test on the local app | A header scan of the real domain is still needed |
| SEC-11 | General error page, no source maps | `check:bundle` found no source maps | An error on the production machine is still to be tried |
| SEC-12 | Lock file, audit on each pull request and every Monday, image scan | `npm audit` found nothing high or critical. It lists 4 moderate findings in Drizzle Kit, which is a development tool and is not in the images that run. | Done |
| SEC-13 | Only build files, the icon and the six sample files on the home page are public | Requests for `.env`, `.git/config`, `package.json`, `next.config.ts`, a backup and the build ID gave 404 on the local app | Repeat on the real domain |
| SEC-14 | Two database accounts. The app's account cannot change tables or the activity log. | Test, and the same check on a restored copy | Closing the public network is a hosting step |
| SEC-15 | Argon2id for passwords, keyed hash for codes and session tokens | Test reads the stored rows | Done |
| SEC-16 | Gitleaks searches the full history on each pull request | See the Secrets job of the latest check | Done. The only match in the history is the list of common passwords, which is not a secret. |
| SEC-17 | Outside audit | None | Not started, waits for decision D-9 |
| SEC-18 | The converter can only leave through `egress`, which checks the address it connects to. A firewall script repeats the rule on the machine. | Tests with private addresses in many notations, redirects, names that point inside, and tunnels. The hostile page reached none of its targets. | The firewall script was tried in a separate network on one computer, not on a real machine |
| SEC-19 | Limited account, Chromium sandbox on, no added privileges, read-only disk, memory and processor limits, a token for one job at a time | Tests on job tokens and on cookies between jobs | Done |
| SEC-20 | Downloads, pop-ups and device permissions are blocked | Hostile page test | Done |
| SEC-21 | Contacts, address queries and secret fields are removed from logs | Tests on the log filter | Done |

## Points for the auditor

- `deploy/converter/seccomp.json` allows a few calls that Docker's default profile refuses, among them `chroot` and user namespaces. Chromium's own sandbox needs them. All capabilities are dropped.
- PostgreSQL holds the rate limit counters, so a very large flood reaches the database. Put a network filter from the host in front if this becomes a problem.
- After a database restore, accounts deleted since the snapshot come back. See [restore.md](restore.md).
- A running site scan, such as OWASP ZAP, has not been run.
