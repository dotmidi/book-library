# Shelfkeeper

A web app for your collection of books, manga, CDs and records that uses **each user's own Google Sheet as its
database**. Scan a barcode with your phone, laptop webcam or a USB scanner, or search by title; the item is looked up
and saved to a spreadsheet in your Google Drive.

(The app was called *Book Library* until December 2026. The repository name and the web address still use
`book-library`, so installed apps and friends' share links keep working.)

- **Live app:** <https://dotmidi.github.io/book-library/>
- **For users:** [docs/user-guide.md](docs/user-guide.md)
- **Google Cloud setup (maintainer, once):** [docs/google-setup.md](docs/google-setup.md)

It's a static site with no backend and no server database, hosted free on GitHub Pages. Every user owns their data,
and nobody else ever has a copy.

## Architecture

```
Browser (installable PWA, static files on GitHub Pages)
 ├─ ui/        Svelte 5: Library · Add (type/search, camera) · Series pick · Book · Edit · Stats · Friends · More · Import
 │             (src/routes, src/components)
 ├─ auth/      Google Identity Services token model; full-page redirect on iPhone Home Screen
 ├─ store/     books in memory + IndexedDB cache + outbox of unsaved changes
 ├─ sheets/    schema, column resolution, row ⇄ book mapping, batched writes
 ├─ lookup/    region-aware ISBN chain: openBD · NDL · BnF · Open Library · Google Books · Crossref → manual form;
 │             MusicBrainz (then Discogs) for CD/vinyl barcodes; title search (Google Books · Open Library · MusicBrainz · Discogs) grouped by
 │             series; series facts (AniList, Google Books, Open Library); cover search (Amazon, Google Books)
 ├─ friends/   opt-in sharing (Drive "anyone with link") + reading friends' sheets with the API key
 └─ scan/      camera (BarcodeDetector / zxing-wasm), feedback, scan session, title search state
        │                    │                              │
   Google OAuth      Sheets API + Drive API         the catalogues above (all CORS, no proxy)
```

### Google permissions

Only two **non-sensitive** scopes, so Google verification isn't needed:

| Scope | Used for |
|---|---|
| `drive.file` | create and use the one "Shelfkeeper" spreadsheet (no access to anything else) |
| `drive.appdata` | `config.json` in the hidden app-data folder, holding the spreadsheet ID |

**Finding the sheet on any device:**
1. Read `config.json` from appdata.
2. If it's missing, search Drive for files this app created with the `appProperties.bookLibrary=1` marker.
   `drive.file` sees files the same OAuth client created on any device. (The marker keeps its old name, so sheets
   created as "Book Library" are still found; the sheet's title doesn't matter.)
3. Only if both come up empty, create a new sheet.

So a second device never creates a duplicate.

**Tokens:**
- The token model has no refresh tokens; an access token lasts about 1 hour.
- The token is kept in `localStorage` until it expires, so reopening the app within the hour needs no tap.
- After it expires the app shows a **Reconnect** banner. Google's popup needs a user tap; for an already-consented user
  it closes by itself.
- Changes never wait on the network. They're written to an IndexedDB **outbox** first and flushed when the token is valid
  and the device is online.
- On an iPhone Home Screen app (standalone mode), popups are unreliable, so sign-in uses a full-page OAuth redirect
  instead (`src/lib/auth/google.ts`).

### The sheet

**Tab `Books`**, frozen header row:
`id, isbn13, isbn10, barcode, title, subtitle, title_en, authors, publisher, year, pages, language, cover_url, cover_preview, location, tags, category, read_status, date_read, notes, copies, lent_to, lent_since, date_added, needs_details, wishlist`

**Schema version 4.** Version 2 added `barcode`, `category` and `wishlist`; version 3 added `title_en` (both Nov
2026); version 4 added `read_status` and `date_read` (Dec 2026). Older sheets get missing columns appended automatically, without a warning, and `_meta.schema_version` is
bumped. Hidden tab `_friends` (code, name, added) holds your friend list; `_meta.display_name` is the name friends see.

| Column | Format |
|---|---|
| `authors` | separated by `; ` |
| `tags` | separated by `, ` |
| `language` | readable English name ("Dutch") |
| `lent_to` | a name means the book is lent out; empty means it is at home |
| `barcode` | EAN-13/UPC-A of a non-book item (CD, vinyl); empty for books |
| `title_en` | optional English title for a book in another language, typed by the user (never machine-translated) |
| `category` | filled in automatically when empty: Book (ISBN or added by hand), Magazine (977 barcode), CD (other barcodes; MusicBrainz may say Vinyl, Cassette or DVD). Can be changed to Novel, Manga, Comic, Artbook, Non-fiction, Children's, Poetry, Other, or any text |
| `read_status` | dropdown: Read, Currently reading, Not read, Did not finish, or empty. Hand-typed English, Dutch and Turkish words ("gelezen", "okundu", "dnf") are understood. The column is never named `status`: early sheets still have an old, unused `status` column. Ignored for wishlist items and music |
| `date_read` | real date cell, only while `read_status` is Read; never filled in automatically |
| `wishlist` | checkbox: on the wishlist, not owned yet (excluded from stats) |
| `location` | free text; if it names a country (Turkey, Türkiye, Nederland…) the app shows its flag |
| title volumes | normalised to "Title, Vol. 2" (`src/lib/volume.ts`) |
| `lent_since`, `date_added` | real date cells (`yyyy-mm-dd`) |
| `needs_details` | checkbox |
| `cover_preview` | `=IFERROR(IMAGE(INDEX(K:K,ROW())),"")`. It uses `ROW()`, so the same formula works on every row, and Sheets updates `K:K` if columns move. |
| `cover_url` | Open Library covers are stored by cover ID (`covers.openlibrary.org/b/id/<id>-M.jpg`), not by ISBN |

**Tab `_meta`** (hidden, protected with a warning) holds `schema_version`, `created_at`, `app_url` and `books_sheet_id`.

**Robust to hand edits** (`src/lib/sheets/mapping.ts`, `backend.ts`):

- **Columns:** every column carries a Sheets **developer-metadata tag** (`bl.field = title`). Tags move with the column
  and survive header renames. Each field is located by:
  1. its tag,
  2. otherwise the header name (case/accent-insensitive, with Dutch/Turkish aliases),
  3. otherwise the column is recreated after the last used column.
- **Unknown columns** are ignored and preserved.
- **The Books tab** is tagged too, so renaming it is fine.
- **Rows:**
  - Rows without an id get one, written back.
  - Duplicate ids are re-issued.
  - Rows with no title and no ISBN are skipped with a warning (More page).
  - Numbers typed into ISBN columns are repaired.
- **Writing:**
  - Strings are always written as `stringValue`, so a title starting with `=` never becomes a formula.
  - Updates write only the changed cells.
  - Before updating or deleting, the app re-reads the `id` column so sorted or inserted rows are handled.

**API budget:**
- Load: 3 reads.
- A flush: 1–2 reads + 1 `batchUpdate`, debounced 1.5 s and at least 3 s apart.
- Scanning 10 books ≈ 3–5 writes, well under the per-user limit of 60 reads + 60 writes per minute.

### Lookups

The ISBN's registration group tells us where the book was published (`src/lib/isbnRegion.ts`: 978-4 Japan, 978-90/94
Dutch, 978-605/975/9944 Turkish, 978-89/979-11 Korean, …). The app uses that to:

1. ask region **specialists** first, and skip specialists for other regions, so they cost nothing;
2. pre-fill the **language** when no source gives one, including books nobody knows. This makes manual entry of Dutch
   and Turkish books quicker.

| Source | Used for | Format | Notes |
|---|---|---|---|
| openBD | 978-4 (Japan) | JSON | covers most books sold in Japan, sometimes with a cover |
| NDL Search | 978-4 (Japan) | XML | National Diet Library; no covers (blocked for other sites) |
| BnF SRU | 978-2, 979-10 (French) | XML | Bibliothèque nationale de France |
| Open Library | all | JSON | `jscmd=data` (+ `jscmd=details` for the language), 1 request/s, backoff on 429 |
| Google Books | all | JSON | referrer-restricted API key |
| Crossref | all, **last resort** | JSON | academic / museum / art books; only asked when nothing else found the book |
| MusicBrainz + Cover Art Archive | non-book barcodes (CD, vinyl) | JSON | 1 request/s; category from the medium format |
| Discogs | CD/vinyl barcodes MusicBrainz doesn't know, and title search | JSON | app key + secret (`VITE_DISCOGS_KEY` / `VITE_DISCOGS_SECRET`, search only); 60 requests/min |
| Open Library / Google Books search | CSV rows without ISBN | JSON | title + author; only clear matches (≥80% title words, author overlap) |
| Google Books · Open Library · MusicBrainz · Discogs search | title search on the Add page | JSON | one request per source per page (Google: no retries, skipped for the day once its shared quota is used up); merged, duplicates dropped by ISBN/barcode, English first (`findByTitle.ts`) |
| AniList GraphQL | series pages and the book page's series shelf | JSON | finished or not and the total number of volumes; 30 requests/min |
| Google Books | series volumes | JSON | ISBNs, covers and release dates of each volume in your language (`seriesInfo.ts`) |
| Open Library works/series | novel series ("Harry Potter") | JSON | books without a volume number in the title (`bookSeries.ts`, `seriesVolumes.ts`) |
| Amazon images · Google Books | covers for anything without one | JPEG / JSON | Amazon by ISBN-10 (a 1×1 pixel image means none), then another edition on Google Books (`covers.ts`) |

Comic single issues are not supported: they have UPC barcodes shared by every issue of a series, and no free database
identifies them.

- How results combine: the first source to find the book wins, and later sources only fill empty fields. So a Japanese
  title from openBD is never replaced by a romanised one from Google.
- The chain stops as soon as authors, language, cover, pages, year and publisher are all filled in.
- All sources allow browser (CORS) requests, so there's no proxy.
- Results are cached in IndexedDB. A "not found" result is cached for a day.
- Checked and not used:
  - Library of Congress: behind a bot check.
  - DNB (German national library): refuses browser requests.
  - Wikidata: too sparse, and needs hyphenated ISBNs.

### Title search and series

- Words typed on the Add page (anything that isn't a valid ISBN or barcode) search by title, only on Enter / Look up.
- Results are grouped (`seriesResults.ts`): one row per series per language. Manga and comics are recognised by the
  volume number in titles (`parseVolume` in `src/lib/series.ts`: "Vol. 4", "tome", "T03", "2. Cilt", "3巻"); novels by
  Open Library's `series_key`. Editions of a series without a volume number are dropped; a series named exactly like
  the query comes first.
- A series row opens `#/add/series`: every volume from AniList's total, Google Books and the search itself (or Open
  Library's list for novels). Volumes you own in any edition are marked; ticked volumes are saved straight away with an
  Undo toast, and the rest of their details are filled in from the ISBN in the background.

### Friends (opt-in sharing)

- **Share:** `permissions.create {type: anyone, role: reader, allowFileDiscovery: false}` on your own spreadsheet. This
  is allowed with `drive.file`, because the app created the file. **Stop sharing** deletes that permission.
- **Friend code:** the spreadsheet id. The share link is `#/friends?add=<id>`.
- **Reading a friend's library:** Sheets API GETs with the app's API key, no OAuth: sheet properties, the header row with
  column tags, and `values:batchGet`. The key must allow the **Google Sheets API** as well as the Books API (Credentials
  → key → API restrictions).
- **No central directory, no server:** friends find each other by exchanging links.

## Credits

Country flags on Windows use the Twemoji flag font (CC-BY 4.0, Twitter/X) via `country-flag-emoji-polyfill` (MIT), bundled with the app.

## Local development

You need Node 22+.

```bash
npm install
```

```bash
cp .env.example .env.local
```

Fill in `VITE_GOOGLE_CLIENT_ID` and `VITE_GOOGLE_BOOKS_API_KEY` in `.env.local` (see docs/google-setup.md). Then:

```bash
npm run dev
```

That serves <http://localhost:5173>, which must be an authorised origin of the OAuth client.

| Command | What it does |
|---|---|
| `npm test` | unit tests (Vitest) |
| `npm run check` | type-check (svelte-check) |
| `npm run build` | production build into `dist/` |
| `npm run test:a11y` | accessibility check (axe, WCAG 2.2 AA) of every main screen of the build, in light, dark and phone size. Needs `npm run build` first and, once, `npx playwright install chromium`. No Google account needed: it uses a sample library saved in the browser |
| `npm run icons` | regenerate the PNG icons |

The camera needs HTTPS or `localhost`. To test on a phone, use the deployed site, or `npx vite --host` behind an HTTPS
tunnel that is added as an authorised origin.

## Deployment

On every push to `main`, `.github/workflows/deploy.yml`:
1. runs the tests and the type check,
2. builds with `BASE_PATH` from GitHub Pages,
3. runs the accessibility check on that build,
4. deploys to GitHub Pages,
5. tags the version in `package.json` (`v1.11.0`) and makes a GitHub release from its `CHANGELOG.md` lines,
   unless that version was already released.

If any step fails, nothing is deployed.

**Versions.** One version per deploy: the middle number for new features, the last for fixes, the first only
when something stops working the old way. Before pushing, bump `version` in `package.json` and add a plain,
short entry to the top of `CHANGELOG.md` (a test fails if they differ). The app shows the version on the More
page, links it to What's new (made from `CHANGELOG.md`), and after an update offers that page once.

One-time repo setup:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables:** add `GOOGLE_CLIENT_ID` and `GOOGLE_BOOKS_API_KEY`.

## Adding a metadata provider

1. Create `src/lib/lookup/myprovider.ts` implementing `MetadataProvider` (`src/lib/lookup/provider.ts`):

   ```ts
   export class MyProvider implements MetadataProvider {
     id = 'myprovider';
     name = 'My Catalogue';
     async lookup(isbn13: string, signal?: AbortSignal): Promise<BookMetadata | null> {
       const res = await fetch(`https://example.org/isbn/${isbn13}`, { signal });
       if (res.status === 404) return null;               // not found → next provider
       if (!res.ok) throw new Error(`HTTP ${res.status}`); // error → next provider
       const j = await res.json();
       return { title: j.title, authors: j.authors, language: languageName(j.lang) /* … */ };
     }
   }
   ```

   Return `null` for "not found" and throw for errors; the chain handles both. Use a `Throttle` if the API has rate
   limits.
2. Add it to `defaultProviders()` in `src/lib/lookup/service.ts`, in the order it should be tried. Earlier providers
   win; later ones only fill blank fields.
   - For a regional catalogue, set `prefixes = ['97889', '97911']`. It is then asked first for those ISBNs and never
     for others.
   - For a sparse fallback, set `lastResort = true`. It is then only asked when nothing else found the book.
3. The API must allow CORS. If it doesn't, put a tiny Cloudflare Worker in front of it.
4. Add a mapping test in `tests/lookup.test.ts`.

## Project layout

```
src/
  lib/isbn.ts               ISBN-10/13 parsing & checksums
  lib/sheets/schema.ts      columns, aliases, A1 helpers
  lib/sheets/mapping.ts     pure row ⇄ book mapping (unit-tested)
  lib/sheets/backend.ts     find/create/repair/load/write the spreadsheet
  lib/google/               fetch wrappers for Drive & Sheets
  lib/auth/google.ts        sign-in, token storage, redirect flow
  lib/store/                app state, IndexedDB, outbox coalescing
  lib/lookup/               ISBN providers, throttle, fallback chain, title search, series, covers
  lib/series.ts             volume numbers in titles, grouping your books by series
  lib/scan/                 camera scanner, beep, scan session, title search state
  lib/strings.ts            every piece of text the app shows
  routes/, components/      UI
public/privacy.html         privacy policy (linked from the consent screen)
tests/                      Vitest unit tests
```
