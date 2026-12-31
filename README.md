# HTML-to-PDF

HTML-to-PDF turns a public web page into a PDF, an EPUB, or both. It keeps the article and drops the menus and ads, or keeps the page's own design if you prefer that. Arabic and other right-to-left pages keep their direction. You can also join up to 25 pages of one site into a single file with a table of contents.

![The home page, where a visitor pastes a link](docs/images/home.png)

## Screens

Choose the format, layout and paper. The sheet on the right follows your choices.

![The convert screen with PDF and EPUB selected](docs/images/convert.png)

The result screen shows the finished files and the date they expire.

![The result screen with download buttons](docs/images/result.png)

To make a book from one site, pick the pages from its links and put them in order.

![Choosing several pages from one site](docs/images/several-pages.png)

My files lists earlier conversions for 30 days.

![The list of files](docs/images/my-files.png)

Admins see totals and failure reasons. They never see a user's files or full addresses.

![The admin overview](docs/images/admin.png)

All user screens work from 360 pixels wide.

<img src="docs/images/phone.png" alt="The convert screen on a phone" width="320">

## Run it on your computer

This starts the whole app with invented data. Nothing is sent to the outside: every email and text message lands in a local inbox.

### 1. Install the tools

- [Git](https://git-scm.com/downloads)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), or Docker Engine with Compose on Linux. Give it at least 6 GB of memory and 10 GB of free disk space.
- [Node.js 26](https://nodejs.org/en/download) or newer. Check with `node --version`.

### 2. Get the code

```sh
git clone https://github.com/samehsamirismail/HTML-to-PDF.git
cd HTML-to-PDF
npm ci --ignore-scripts
```

### 3. Create the settings file

```sh
npm run setup
```

This writes `.env` with new random keys. The file is excluded from git. Do not share it.

### 4. Start the app

```sh
docker compose up -d --build
```

The first build downloads a browser image, so it takes several minutes. A container named `setup` creates the tables and the file store, then stops. That is expected. Check the rest with:

```sh
docker compose ps
```

### 5. Convert a page

1. Open http://localhost:3000 and create an account. Any invented address works, such as `me@example.com`. The password needs 15 characters or more.
2. Open http://localhost:8025 to read the code the app sent, and type it in.
3. Enter an address and select Check page. These sample pages work without the internet. Type `http://` in full, because the app tries https when it is left out:
   - `http://samples.test/article.html` is a short article
   - `http://samples.test/arabic.html` is the same article in Arabic
   - `http://samples.test/tables.html` has wide tables
   - `http://samples.test/index.html` has links for a file of several pages
4. Confirm that you have the right to convert the page, select Convert, and download the file.

### 6. Create an admin

```sh
docker compose run --rm setup npm run admin:create -- admin@example.com
```

Use an address that has no account yet. The command asks for a password and prints a setup key for an authenticator app. The key is shown once. Then sign in at http://localhost:3000/admin/sign-in.

If the phone is lost, run the same command with `admin:reset-second-factor` in place of `admin:create`.

### Stop or start over

```sh
docker compose down        # stop and keep the data
docker compose down -v     # stop and delete all accounts and files
```

After `down -v` you can keep the same `.env`.

### If something goes wrong

| What you see | What to do |
|---|---|
| `Run "npm run setup" first` | `.env` is missing. Do step 3. |
| `port is already allocated` | Another program uses 3000, 5432, 8025, 1025 or 8333. Stop it, then repeat step 4. |
| The app does not open | Read `docker compose logs setup web`. If a setting is wrong, the log names it. |
| `password authentication failed` after you deleted `.env` | The database still has the old passwords. Run `docker compose down -v`, then step 4. This deletes the local data. |
| A conversion stays in the queue | Read `docker compose logs converter checker egress`. |
| Chromium reports a sandbox error on Linux | Unprivileged user namespaces are switched off on the host. On Ubuntu 24.04 this setting allows them: `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`. It weakens one host protection, so use it on a development machine only. Never switch the sandbox off. |

## Change the code

Run the web app outside Docker to see your changes at once:

```sh
docker compose stop web
docker compose up -d db mail bucket setup
npm run dev
```

In a second terminal, point the converter at it:

```sh
LOCAL_APP_URL=http://host.docker.internal:3000 docker compose up -d --no-deps egress converter checker samples
```

After a change in `apps/converter` or `apps/egress`, build that container again with `docker compose up -d --build converter checker egress`.

To change the database, edit `apps/web/src/server/db/schema.ts`, run `npm run db:generate`, read the SQL file it writes, and apply it with `npm run db:migrate`.

### Where things are

```
apps/web         Next.js app: screens, API, accounts, job list
apps/converter   Opens pages in Chromium and builds the files
apps/egress      The only way out for the converter. Refuses private addresses.
packages/shared  Address rules and messages used by all three
deploy           Files for the two production machines and the database accounts
tests            Unit, integration, security, converter and browser tests
docs             Runbook, restore steps, security report, manual checks
```

The web app stores jobs in PostgreSQL. A converter asks for a job with a token, receives one page address, opens it through `egress`, and sends the finished file back. It has no database password and no keys to the file store.

### Tests

| Command | What it checks | Needs |
|---|---|---|
| `npm run lint` and `npm run typecheck` | Code style and types. On a fresh copy run `npm run build` once first. | Nothing |
| `npx vitest run --project unit` | Address rules, file names, logs | Nothing |
| `npx vitest run --project integration` | Accounts, limits, access between users, network rules | `docker compose up -d db mail bucket` |
| `npx vitest run --project converter` | The PDF and EPUB files | Linux, Chromium, poppler, Java, PDFBox and EPUBCheck. See the `converter` job in `.github/workflows/check.yml`. |
| `npm run test:e2e` | Whole journeys in a browser, with accessibility checks | The app from step 4, and `npx playwright install chromium` |
| `npm run check:bundle` | No secrets or source maps in the public files | `npm run build` first |
| `npm run check:requirements` | Every requirement has a test or a written manual check | Nothing |

GitHub runs these on every pull request.

## Settings

[.env.example](.env.example) lists every variable with its purpose. The app stops at start if a required one is missing or wrong, and names it without showing its value.

Facebook sign-in stays hidden until `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET` are set. Create the app at [Meta for Developers](https://developers.facebook.com/) and register `https://your-domain/api/auth/callback/facebook` as the return address.

Mobile sign-in works locally, where messages go to the inbox at http://localhost:8025. It stays off in production until an SMS provider is chosen and connected in `apps/web/src/server/integrations`.

## Put it online

Production uses two machines, a managed PostgreSQL database and a private S3-compatible bucket. The converter has its own machine because it opens pages that strangers choose. Follow [docs/runbook.md](docs/runbook.md) from top to bottom. It ends with a launch checklist.

## Look of the files

- PDF body text is Noto Serif at 11 pt with 1.5 line height. Arabic text is Noto Naskh Arabic at 12.5 pt with 1.8, because its letters look smaller at the same size.
- Headings use Noto Sans and Noto Sans Arabic. Code uses Noto Sans Mono at 9 pt.
- Margins are 20 mm on every side.
- An EPUB leaves the font and size to the reader's own settings.

These are set in `apps/converter/src/document-style.ts`.

## Versions

Node.js 26, TypeScript 6.0.3, Next.js 16.5.3, React 19.3.1, Better Auth 1.7.32, Drizzle ORM 0.45.4, PostgreSQL 18, Playwright 1.66.1 with its Chromium, Readability 0.6.0. Exact versions of everything else are in `package-lock.json`. Renovate can keep them current once it is switched on for the repository.

## Known limits

- Pages behind a sign-in, paywall or CAPTCHA are refused. The app does not try to get around them.
- PDFs are tagged for accessibility, but they are not certified as PDF/UA.
- The legal pages are drafts with gaps in brackets. A lawyer should complete them before launch.
- Browser tests run in Chromium only. Safari and Firefox are on the list of [manual checks](docs/manual-checks.md).
- The outside security audit and the 40-page quality set have not been done. The [security report](docs/security-report.md) says what was checked and what was not.
