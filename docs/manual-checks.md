# Manual checks

Each requirement of the product document has an automated test or a line here. `npm run check:requirements` fails if one is missing. Write the date and the result when you do a check.

## Before launch

| Requirement | How to check | Last result |
|---|---|---|
| US-03, INT-01 | Sign in with a real Facebook account, with and without an email address. Check Meta's review rules again. | Not done, needs a Meta app |
| INT-02 | After an SMS provider is chosen, receive a code on a phone of each Saudi network | Not done, waits for D-2 |
| INT-03 | Send a code to two mail providers and confirm that SPF, DKIM and DMARC pass | Not done, needs a domain |
| US-06 | Open an EPUB in Apple Books, Google Play Books and Kindle through Send to Kindle, in English and in Arabic | Not done |
| US-08, OUT-03 | Compare 5 Arabic and 5 English results with their pages. Letters are joined, lists and tables are mirrored, images keep their shape and place. | 2026-12-31: sample pages looked at, fine. Agreed pages not done. |
| NFR-01 | Measure the largest contentful paint of the home and convert pages on a slowed mobile connection | Not done |
| NFR-02 | Time 20 conversions of agreed pages on the real machines | 2026-12-31: 6 public pages took 2 to 6.4 seconds each on a development machine |
| NFR-03 | Convert 25 pages on the real machines | 2026-12-31: 67 seconds with local sample pages |
| NFR-05 | Read the monthly report of the uptime check | After launch |
| NFR-08 | Go through sign-up, conversion and download in Chrome, Edge, Safari and Firefox, on a computer and a phone | Chromium only, by automated tests |
| NFR-12 | Restore a snapshot on the real host with [restore.md](restore.md) | 2026-12-31: done with a local copy |
| SEC-11 | Cause an error on the production machine and confirm that the page shows only the general message | Not done |
| SEC-13 | Request `/.env`, `/.git/config`, `/package.json` and a backup name on the real domain. Each answers 404. | 2026-12-31: 404 on the local app |
| SEC-17 | Outside audit against OWASP ASVS level 2 | Not started, waits for D-9 |

## On every review of a change

| Requirement | How to check | Last result |
|---|---|---|
| AUTH-05 | No Instagram button or route exists | 2026-12-31: none |
| CNV-07 | The converter sends its own name, fills in no forms and solves no CAPTCHA | 2026-12-31: confirmed in the code |
| OUT-10 | Fonts are Noto, under the SIL Open Font License | 2026-12-31: confirmed |
| NFR-10, DAT-06 | No new data is stored. Temporary files are removed after each job. | 2026-12-31: the converter ends after each job and its `/tmp` is in memory |
| NFR-13 | One web app, one database, one converter and one file store. `egress` is a filter that belongs to the converter. | 2026-12-31: confirmed |
| INT-05 | No page address goes to an outside conversion service | 2026-12-31: confirmed |
| DAT-02 | New tables use random IDs | 2026-12-31: confirmed |
| DAT-04 | Dates are stored with a time zone and shown through `LocalDate` | 2026-12-31: confirmed |
| NFR-14 | `npm run check:requirements` passes | Runs on each pull request |
| SEC-01, SEC-12, SEC-16 | The bundle check, the audits, the image scan and the secret scan pass | Runs on each pull request |
