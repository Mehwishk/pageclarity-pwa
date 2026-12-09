# PageClarity — Full App Context

What this app does, how it works, and how to continue building it

## What PageClarity Is

**PageClarity** is a mobile-first PWA for parents who want to know what's in a book before their child reads it. Parents scan a book's ISBN barcode or cover photo, or type a title, and the app returns a breakdown of 6 content categories — Violence, Sexual Content, Language, Substance Use, LGBTQ+ Themes, Mature Themes — each rated by presence and intensity.

Results are filtered through a **Profile Lens**: a parent sets up a child profile with age range and a content preset (Detailed / Selective / Custom). The same book analysis is always the same facts — only which flags get *emphasized* changes per profile. A parent can also scan without an account in guest mode with a one-time setup.

**Target users:** Parents and guardians (adults) choosing books for elementary/middle school age children. The app is for
parents, not directed to children. Child data (profile name, age range, preferences) stays on the device and is never sent
to the server. The privacy policy is `public/privacy-policy.html` (shown in the Privacy Policy screen); update it when data handling changes.

## Tech Stack

- **Framework:** React 18 + TypeScript
- **Build:** Vite 5.4.1 + vite-plugin-pwa (offline PWA)
- **Fonts:** Google Fonts — Inter (sans) + Lora (serif), loaded from index.html without blocking (never @import them in CSS:
  that kept the installed app on its launch screen on slow connections); the service worker caches them
- **Styling:** Single `src/index.css` — no CSS framework, pure custom properties
- **State:** React `useState` + `localStorage` for auth, profiles, accessibility prefs
- **Backend:** Vercel serverless functions in `api/` (Claude API via `@anthropic-ai/sdk`). Auth is still mocked (localStorage only)
- **Scanning:** `@zxing/browser` reads EAN-13 ISBN barcodes from the camera
- **Dev:** `npm run dev` → localhost:5173 (UI only; `/api` needs `vercel dev`) | **Build:** `npm run build`

## File Locations

```
Repo: github.com/Mehwishk/pageclarity-pwa (branch: main)

  src/App.tsx          <- ALL screens as React components (single file)
  src/main.tsx         <- React entry point
  src/index.css        <- ALL styles, formatted and split into ===== sections per screen.
                          Rules lower in the file win; append fixes at the bottom.
  src/assets/pageclarity-badge.svg     <- logo: rabbit-reading badge (from the purchased design.com file)
  src/assets/pageclarity-wordmark.svg  <- logo: "PAGE CLARITY" lettering
  src/assets/pageclarity-logo.svg      <- full stacked logo (badge over lettering), for splash/marketing
                                          Purchased on design.com (Standard licence, not a buyout: non-exclusive).
                                          Logo brown #8B653D (app uses #856743), cream #FDF6EC. Use these files as-is; don't redraw.
  public/              <- PWA icons (cream square + badge) and favicon.svg
  vite.config.ts       <- PWA manifest lives here (vite-plugin-pwa)
  index.html           <- app shell
```

## Commands

- `npm run dev` -> localhost:5173
- `npm run build` -> installable PWA in `dist/`
- `npm run build:preview` -> static preview in `preview-dist/` (relative paths, no service worker),
  used to publish the shareable preview link

## Scan & Analysis Pipeline

```
Home search (typed title) -> "choose" screen (BookChooser): searchBooks() lists matching books (Open Library works:
  one entry per book with its main cover, series in reading order; Google fallback; box sets/guides filtered out).
  One match is picked automatically; if no catalog answers it falls back to a direct lookup. Typed ISBNs skip it.
Home search pick / shelf chips / camera ISBN / manual ISBN / cover photo
  -> App.startBookAnalysis(query, chosenBook?)   chosenBook skips lookupBook          query = ISBN or "title author"; no query = Charlotte's Web demo
  -> guestSetup (guests only) -> loading
  -> lookupBook(query)                     src/bookService.ts: Google Books, then Open Library
  -> analyzeBook(book) -> POST /api/analyze   api/analyze.ts: Claude, structured JSON output
  -> results                               Results shows book + analysis, or an error card with retry
Cover mode: shutter -> POST /api/identify-cover (photo -> title/author) -> same pipeline
```

- `api/_lib/claude.ts` holds the model, the system prompt and the zod schema for the analysis.
- **Scoring guide:** `api/_lib/ratingGuide.ts` (data only) defines Mild/Present/Moderate/Strong per category. It goes into the
  prompt and is shown on the Sources screen, so parents see the AI's exact scale; edit it there only. Rules in the prompt:
  rate by the most intense moment, neutral wording (no `JUDGMENT_WORDS`), spoilers only when they affect a rating
  (e.g. a main character dies), `ageRange` only "8–12" or "12+".
- `normalizeAnalysis` (claude.ts) runs on new and saved results: presence/intensity made to agree with status
  (None -> None; above None never None), age range cleaned, categories ordered, 2 starters.
- **Child age** (`src/childAge.ts`): a profile stores `ageYears` + `ageSetOn` (date saved) and `currentAge()` adds a year on
  each anniversary. Parents pick an age or a grade (grade -> age: K = 5, grade n = n + 5); only the age is stored.
  Old bands ("7–8 years") are moved to their lower number on start (`migrateProfileAges` in main.tsx).
  Age fit on Results: within the book's range "Fits X's age"; one year under "A little young for this"; more "Written for
  older readers"; above "Written for younger readers".
- **Saved results:** `api/_lib/cache.ts` stores each analysis in Supabase table `book_analyses` (schema in `supabase/schema.sql`),
  keyed by `bookKey(title, authors)`: one row per book, shared by all editions. `/api/analyze` checks it before calling Claude.
  Caching turns itself off when the Supabase env vars are missing. Never store child or parent data there.
- **Pre-built library:** `npm run library -- submit|status|collect|run` sends `scripts/popular-books.txt` to the Batch API
  (half price) and saves results; already-saved books are skipped. Also runnable from GitHub Actions ("Build book library").
- **Flag levels** per category (profiles, guest setup): `any` (Mild+), `notable` (Present+), `strong` (Moderate+), `off`.
  Detailed/Selective presets fill these in (`valuesPresets` in App.tsx). Older saved numbers are converted by `toFlagLevel`;
  old preset names (Conservative -> Detailed, Moderate -> Selective) by `normalizeValuesProfile`.
  A category is a "PROFILE HIGHLIGHT" only when the book's status reaches the child's level.
- **Fit score** ("Fit for Maya: 40/100"): starts at 100, minus Mild 4 / Present 6 / Moderate 10 / Strong 16 per category,
  doubled for highlighted categories, clamped 30–99. These weights are a product choice, not a validated scale.
- **Free background:** on a cache miss, `api/_lib/context.ts` adds Open Library subject headings and the plot/themes/
  controversy sections of the book's Wikipedia article to the analysis prompt (also used by `npm run library`).
- **Tag cross-check:** Results fetches Open Library subjects (+ Google categories) in the browser and warns
  ("Worth a second look") when a tag points to a category the analysis rated None. Free, no AI call.
- **Camera:** uses the browser's BarcodeDetector when available, else ZXing (TRY_HARDER); 1080p + continuous focus,
  light button where the phone supports it, tips after 8 s, "Type the ISBN instead" at any time.
- **Parent reports:** the report sheet POSTs to `/api/report` -> Supabase table `book_reports` (no names, emails or IPs).
  Reports never change a result; `npm run reports [-- minimum]` lists them grouped by book, category and reason.
  Junk control: one report per book/category per device, and at most 30 stored reports per book per day.
- **Human check (Cloudflare Turnstile, `src/turnstile.ts`, `api/_lib/turnstile.ts`):** new-book analysis (cache misses only),
  cover reading and reports need a token. Off when `VITE_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` are unset.
  `/api/analyze` also stops new analyses after `DAILY_NEW_BOOK_LIMIT` (default 300) live analyses in 24 h.
- **Per-phone allowance (testing phase):** `MONTHLY_NEW_BOOK_LIMIT` (10, at most about $1 of AI at ~10¢ a new book) in src/bookService.ts.
  The owner's phone gets 100 (alert at 50, about $5) after opening the private link `?owner=<code>` once; only the code's
  SHA-256 is in the repo (public), the code itself is not. The phone counts
  cache misses (`X-PageClarity-Cache: miss`) in localStorage `pageclarity-usage`; over the limit it sends `savedOnly: true` and
  /api/analyze serves saved books only (429 `phone_limit` otherwise). Clearing the browser resets it; real limits need accounts.
- **Beta feedback:** `BetaButtons` in App.tsx ("Share feedback" opens the Google Form `FEEDBACK_URL`; "Tell a parent" uses the
  phone's share sheet, else copies the link). Shown on Profile (above Contact us) and at the bottom of Results.
  `npm run scans` also prints repeat use by week (active / new / returning phones) and how many phones came back in 2+ weeks.
- **Wording check:** `npm run audit-wording [-- --redo]` (GitHub Actions: "Check saved wording") lists saved analyses with
  outdated or judgmental wording (LGBTQ+ wording, and judging words like "objectionable" or "a clean read" in any text), or a rating above None that rests on a guess ("may mention"); `--redo` deletes them so they are analyzed again. No AI calls.
- **Book checks per phone:** the app sends a random phone ID (`getDeviceId()` in bookService.ts, localStorage
  `pageclarity-device`) with each /api/analyze request. The server records it with the book key and result (saved / new /
  not_saved / limit) in Supabase table `scan_events`; no name, email, child data or IP is stored. Invalid IDs aren't recorded.
  Counting never fails a request. To see the counts, run `npm run scans` or the GitHub Action "Book checks per phone".
  Deleting the account in Privacy also deletes the phone ID. The table must be created once from `supabase/schema.sql`.
- **Security:**
  - `vercel.json` sends security headers on every response: CSP, nosniff, SAMEORIGIN, Referrer-Policy, a Permissions-Policy
    with camera for this site only, and COOP. When the app needs a new outside host, add it to the CSP or it is blocked:
    `connect-src` for fetch, `img-src` already allows any https image.
  - The CSP allows the fonts `onload` handler by hash (`'unsafe-hashes' 'sha256-...'`). If that handler changes in
    index.html, update the hash or fonts stop applying.
  - `/api/analyze` saves a new analysis to the shared library only when `context.confirmed`, meaning Open Library
    (title + author) or Wikipedia knows the book. Otherwise only the requester gets it, so a made-up book can't be
    planted for everyone. The book details in the prompt are marked as data, not instructions.
- Env vars (see `.env.example`): `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (all server only), optional `VITE_GOOGLE_BOOKS_KEY`, optional `VITE_API_BASE`, optional `VITE_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`.
- The camera needs HTTPS and a real browser; it does not work inside the claude.ai preview link.

## CSS System

```
:root {
  --teal: #1C7A6E;        /* primary brand */
  --teal-light: #2A9D8F;
  --mint: #E8F5F3;        /* light teal background */
  --ink: #111827;         /* headings */
  --mid: #6B7280;         /* secondary text */
  --rule: #E5EEF2;        /* borders */
  --bg: #FFFFFF;
  --surface: #FFFFFF;
  --navy: #0D1E28;        /* dark editorial cards */
  --sky: #2AB5CC;         /* accent blue */
  --amber: #F5B940;       /* accent yellow */
  --font-sans: 'Inter', system-ui, sans-serif;
  --font-serif: 'Lora', Georgia, serif;
}
```

## Screen Map — All Screens & Components

**home** Logo with the active child's initial in the corner (tap to switch), "Reading for <name> ›" pill above the headline
(also opens the switcher; signed out it shows "Your family reading guide"), hero, scan trigger, ISBN search field, "On parents' shelves" chips. Thin tab bar (Home / History / Profile) at the top, under the header.

.home-screen .home-header .hero .scan-stage .finder .shelf-section

**guestSetup** One-time setup: pick age + per-category sensitivity. No account created.

.guest-setup-screen .guest-setup-scroll .guest-question .age-grid

**loading** Spinner with animated steps while "analysis" runs (2.2 s timer → results).

.loading-screen .loader .loading-steps

**results ✓** Book result (thin tab bar under the header): cover, clarity score, 6-tile content spectrum, editorial note, discussion starters, trust block, compare link. Bottom sheets: flag detail, profile lens switcher (lists the other child profiles too; picking one makes that child active and re-scores the book for them), feedback form.

.results-screen .clarity-strip .spectrum .spectrum-tile .flag-sheet .profile-sheet

**history** Books analyzed on this device (src/history.ts), with fit score/verdict for the active profile. Opening one reuses
the saved analysis (no API call). Empty state with a scan button. Thin tab bar (Home / History / Profile) at the top, under the header.

.history-screen .history-list .history-card

**settings ✓** (shown to parents as "Profile": tab label and "Your Profile" heading; the screen id stays `settings`) Account card (guest → sign-up CTA / logged-in → parent info), child profile list, app menu (Accessibility, Privacy, Sources). Thin tab bar (Home / History / Profile) at the top, under the header.

.settings-overview .guest-account-card .parent-card .child-summary .settings-menu

**profile** Create / edit child profile: name, age or grade (AgePicker), content preset (Detailed / Selective / Custom), per-category sensitivity toggles.

.settings-screen .settings-card .sensitivity-control .toggle-row

**accessibility** 4 toggles: larger text (zooms .phone 115%), reduced motion (stops animations; the phone's own setting also
applies), enhanced contrast (darker tokens), screen-reader detail (keeps the hidden `.sr-context` descriptions). CSS classes on \<html>, rules at the bottom of index.css.

.accessibility-screen .accessibility-options .access-switch

**privacy** Data explainer, delete history, delete profile, export JSON, delete account.

.privacy-screen .privacy-scroll .data-actions .never-sell

**privacyPolicy** Iframe loading public/privacy-policy.html. Header + back button.

.policy-screen .policy-document

**sources** 3-step methodology, scoring guide per category (from api/_lib/ratingGuide.ts), limitations notice, flag-for-review link.

.sources-screen .method-step .category-definitions .limitations

**contact** Form: name, email, subject, message. Confirmation state. Used both for "flag a book" and general contact.

.contact-page .auth-field .contact-page-success

**login / signup** Email + password form. Stores to localStorage. Shared component (AuthScreen) with mode prop.

.auth-screen .auth-top .auth-body .auth-field .auth-trust .auth-switch

**bookstore ✓** Live camera scanner: ISBN barcodes scan automatically; cover mode sends a photo to /api/identify-cover. Falls back to typed ISBN when there is no camera. Books analyzed from here are added to the compare tray, which the scan tray shows.

.bookstore-screen .camera-header .camera-mode-switch .camera-view .shutter-row .scan-tray

**compare ✓** Side-by-side table for up to 3 real books from the compare tray (added from Results, History picker or the camera).
Rows: fit score, age range, 6 categories; green = least in the group, underlined = reaches the profile's flag level.
Module helpers `readActiveProfile`, `readFlagSettings`, `fitFor` in App.tsx compute the same fit score as Results.

.compare-screen .compare-books .comparison-table .comparison-row .comparison-pick

## User Flow

**Navigation:** `setScreen` in App mirrors screens into browser history, so the phone's Back button / swipe-back moves
between screens and in-app back arrows call `goBack()` (the screen you came from). Pass-through screens (choose, guestSetup,
loading, login, signup) are replaced by the next one so Back skips them; tab screens (home, history, settings) return to
an earlier copy instead of stacking.

HomeScan trigger → bookstore screen (camera) OR search field → startBookAnalysis()

startBookAnalysisIf no account OR guest mode → guestSetup, else → loading (2.2s) → results

guestSetupPick age + sensitivities → sessionStorage → loading → results

resultsShows the analyzed book (saved to History), or the Charlotte's Web demo with no query. "Compare" adds the book to the tray → compare screen. Flag → contact screen.

bookstoreCamera view + shutter. "Open last result" → results. "Compare tray" → compare.

settingsGuest → CTA to sign up/in. Logged-in → child profiles, menu to sub-screens. Sign out clears auth, goes home.

login / signupForm → localStorage sets pageclarity-account + pageclarity-authenticated=true → settings screen.

profile editorCreate/edit child profile → saved to localStorage pageclarity-profiles array.

## localStorage Keys

```
pageclarity-authenticated   "true" / null
pageclarity-account         JSON: { name, email }
pageclarity-profiles        JSON array: [{ id, name, ageYears, ageSetOn, values, sensitivities }]  (old: age "7–8 years")
pageclarity-active-profile  String number: the last picked child. Signed in with profiles there is no guest mode (a missing
                            or "0" id falls back to the first child); signing out keeps it so logging in shows that child again
pageclarity-accessibility   JSON: { largeText, reducedMotion, highContrast, screenReader }
pageclarity-history         JSON array (newest first, max 50): [{ key, book, analysis, savedAt }]  <- src/history.ts
pageclarity-compare         JSON array of history keys in the compare tray (max 3)
pageclarity-usage           JSON: { month: "YYYY-MM", newBooks }  <- per-phone monthly allowance
pageclarity-device          random UUID for this phone, sent with book checks (scan counts); removed on account delete

sessionStorage:
pageclarity-guest-context   JSON: { age: "9", sensitivities }  ← guest one-time setup
```

## Content Categories (hardcoded in App.tsx)

```
{ name: "Violence",        status: "Mild",    tone: "mild",    icon: "flame"    }
{ name: "Sexual Content",  status: "None",    tone: "clear",   icon: "heart"    }
{ name: "Language",        status: "None",    tone: "clear",   icon: "language" }
{ name: "Substance Use",   status: "None",    tone: "clear",   icon: "leaf"     }
{ name: "LGBTQ+ Themes",   status: "Present", tone: "present", icon: "user"     }
{ name: "Mature Themes",   status: "Mild",    tone: "mild",    icon: "sparkle"  }

Profile sensitivity storage key for LGBTQ+ is "Homosexuality" (kept so saved profiles still load); it is always
shown to parents as "LGBTQ+ Themes". Keep all user-facing wording neutral and respectful (see the rules in api/_lib/claude.ts).
```

## Known Bug Pattern — CRITICAL

**Root cause:** JSX `className` attributes and CSS class names don't match — CSS was written with prototype names while JSX was updated. Result: elements render inline/unstyled.

**Fix pattern every time:**

1. Read the JSX component to find actual `className` values
2. Search `src/index.css` for those class names
3. Append missing CSS rules to the bottom of `src/index.css`
4. Run `npm run build` to confirm no errors

**Never modify App.tsx class names** — fix CSS to match JSX, not the other way.

## Screen Status

**login / signup** — CSS fixed

**settings (SettingsOverview)** — CSS fixed

**results** — CSS fixed

**bookstore** — CSS fixed

**compare** — CSS fixed

**history** — CSS fixed

**guestSetup** — audited, OK

**loading** — audited, OK

**profile (ProfileEditor)** — audited, OK

**accessibility** — CSS fixed

**privacy** — CSS fixed

**sources** — CSS fixed

**contact** — CSS fixed

## Pending / Roadmap

- ~~CSS audit of all screens~~, ~~Google Books API~~, ~~Claude API analysis~~, ~~real History and compare tray~~ — done
- **Privacy policy:** draft in `public/privacy-policy.html`. Fill in the operator name and contact email (highlighted
  placeholders), have it reviewed, and keep it in sync with what the app sends.
- **Later:** make the contact form (ContactPage) and contact sheet actually send messages (e.g. Supabase table or email);
  today they only show a confirmation
- Turn on the Turnstile keys before public launch (see .env.example); per-IP rate limiting is still open
- ~~Supabase result caching~~ — done. Still to do with Supabase: sync profiles across devices
- **TO DO: real sign-in** (before public launch). Today login/signup only exists on the phone (localStorage, no password
  check). Use Supabase Auth: email + password with email verification, or magic links. Then:
  - move child profiles to the server only after a privacy review (COPPA),
  - link scan counts to the account instead of the phone,
  - enforce the monthly allowance per account on the server instead of in localStorage,
  - add a real delete-account that also removes server data.
- COPPA compliance audit — no child PII collected or stored server-side
- ~~Connect **pageclarity.app** domain~~ — done (Namecheap DNS -> Vercel; pageclarity.app redirects to www.pageclarity.app).
  The Turnstile widget must list both hostnames, or the human check fails on the domain.
