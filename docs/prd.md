# Product Requirements Document (PRD) — Digital Wedding Invitation Suite

- **Product:** Personalized Digital Wedding Invitation & Event Operations Suite
- **Document Status:** Baseline As-Built + Gap Analysis & Pre-Event Roadmap
- **Last Audited:** December 7, 2026 (against source in `src/`, `api/`, `server/`, `shared/`, `supabase/migrations/`, and `vercel.json`)
- **Related Docs:** [Current Features](current-features.md) · [Production Operations](production-configuration.md) · [App README](../README.md)

---

## 1. Executive Summary & Product Vision

The Wedding Invitation Suite is a mobile-first, privacy-conscious web application built to deliver personalized bilingual (Indonesian/English) wedding invitations and manage end-to-end guest operations—from link creation and WhatsApp/multi-channel distribution to RSVP seat tracking, wish moderation, live content publishing, and wedding-day (`Hari-H`) QR check-in.

### 1.1 Product Goals
1. **Intimate, High-Craft Guest Experience:** Deliver an editorial watercolor ("Ivory Garden Theatre") invitation tailored to each invited guest (`?to=Name&ref=XXXXXX`) with smooth performance on mid-range mobile browsers, strict light-palette preservation, and graceful offline RSVP recovery.
2. **Privacy by Default:** Never expose couple personal details, bank accounts, or guest lists on bare root URLs (`/`), search engines, or unverified tokens; allow per-guest toggling of Wedding Gift (Digital Envelope) visibility.
3. **Zero-Rebuild Content Agility:** Allow the couple to edit bilingual copy, schedules, logistics, audio, and artwork slots in a live Studio with instant phone preview, atomic version history, diffing, and one-click rollback.
4. **Reliable Wedding-Day (`Hari-H`) Operations:** Equip reception ushers and organizers with fast QR verification, attendance headcounts, and practical day-of guest guidance.

### 1.2 Explicit Non-Goals (Deliberate Design & Operational Boundaries)
- **No Photo Gallery or Guest Photo Uploads:** Intentionally excluded per visual art direction (verified illustrations replace prewedding photo grids).
- **No OTP or Single-Browser Lock for Guests:** Possessing a valid `ref` or legacy `slug-token` link grants access across devices so families can open invitations seamlessly without login friction.
- **No Automated Bulk WhatsApp API Blasting:** Messages are previewed and opened/copied manually by the organizer to prevent WhatsApp account bans and ensure human verification before marking delivery.
- **No In-App Payment Gateway:** Digital Envelope provides one-tap account/address copying only.

---

## 2. System Architecture & Application Suite

The repository hosts **four user-facing applications** in a single React 18 + Vite 7 codebase (with route-level code splitting so guests never download admin/scanner bundles), backed by same-origin **Vercel Functions** (`sin1`), **Supabase PostgreSQL + Storage**, and an optional **VPS SMTP Availability Monitor**.

```mermaid
flowchart TD
  subgraph Client["Browser Applications (React 18 + Vite)"]
    INV["1. Guest Invitation (/)\nCover, Story, RSVP, Wishes, Gift, Hari-H"]
    DASH["2. Admin Dashboard (/dashboard)\nGuests, WA Queue, CSV, QR, Wish Moderation"]
    STU["3. Invitation Studio (/studio)\nCMS, Slot Uploader, Live Preview, Version History"]
    CHK["4. Reception Check-In (/checkin)\nCamera/Photo QR Scanner & Confirmation"]
  end

  subgraph Edge["Vercel Serverless Functions (sin1)"]
    HTML["GET /api/invitation\nDynamic OG Metadata + Shell"]
    PUB["POST /api/public\nRate-limited Guest Actions"]
    AUTH["GET/POST /api/auth\nScrypt Login + HttpOnly Session + CSRF"]
    ADM["POST /api/admin\nAuthenticated Admin & Check-in Actions"]
    KA["GET /api/keep-alive\nBearer Cron & Health Probe"]
  end

  subgraph Data["Supabase Backend"]
    PG[("PostgreSQL (RLS + service_role RPCs)\nguests, wishes, events,\ninvitation_config, invitation_config_versions")]
    ST[("Supabase Storage\ninvitation-assets (images)\ninvitation-audio (signed uploads)")]
  end

  MON["Vercel Cron + Optional VPS Monitor\n(scripts/monitor-availability.mjs + SMTP)"]

  INV -->|Document Load| HTML
  INV -->|bootstrap, rsvp, wishes, track| PUB
  DASH & STU & CHK -->|Session Gate| AUTH
  DASH & STU & CHK -->|CRUD, Publish, Check-in| ADM
  STU -->|Signed PUT| ST
  HTML & PUB & ADM & KA --> PG
  ADM --> ST
  MON -->|Bearer Secret| KA
```

---

## 3. User Personas & Access Model

| Persona | Primary App(s) | Device Context | Access Mechanism |
| --- | --- | --- | --- |
| **Invited Guest** | Guest Invitation (`/`) | Mobile in-app browsers (WhatsApp, Instagram, iOS Safari, Chrome, Samsung Internet) | Personal query link (`/?to=Name&ref=6CHAR` or legacy `/?to=slug-8digits`). No password required. |
| **Couple / Primary Admin** | Dashboard (`/dashboard`), Studio (`/studio`) | Desktop/Laptop & Mobile | Shared Admin Password (`ADMIN_PASSWORD_HASH` via `scrypt`), 8-hour `HttpOnly; SameSite=Strict` cookie + CSRF header + Same-Origin enforcement. |
| **Reception Usher (`Panitia Hari-H`)** | Check-In (`/checkin`), Dashboard (`/dashboard`) | Mobile phone at venue entrance | Currently shares the same 8-hour Admin session via `AdminGate` *(see Section 5, Gap P1-1 for recommended role separation)*. |

---

## 4. As-Built Functional Requirements Across All Setup Apps

### 4.1 App 1: Guest Invitation (`/`)
- **Link Verification & Privacy Gate:**
  - Supports compact 6-character base-32 references (`?to=Display+Label&ref=ABC234` mapped deterministically to 8-digit `invite_token`) and legacy `?to=slug-12345678` links.
  - URL `to` label is truncated to 20 Unicode characters for clean sharing and is never trusted for rendering; canonical guest name is fetched from Supabase via `invitation_bootstrap`.
  - Bare `/` or invalid tokens show a polite private/invalid state without hydrating cached couple configuration.
- **Cover & Envelope Animation:**
  - Displays monogram, greeting, canonical guest name, ID/EN toggle, and "Buka Undangan" CTA.
  - Plays `/assets/ivory-garden/open-envelope-alpha.mp4` reconstructed on `<canvas>` with an embedded lower-half alpha matte (`EnvelopePlayback.tsx`), transitioning via parting paper flaps into the Hero section. Respects `prefers-reduced-motion`.
- **Editorial Sections & Navigation:**
  - Unmounts main sections while cover is closed to avoid downloading ~1.3 MB of below-the-fold ornaments prematurely.
  - Sections: Watercolor Hero, Hashtag Ribbon, Optional Wedding-Day (`Hari-H`) Card, Quranic Quote (`QS. Ar-Rum 21`), Couple Character Duo & Introductions (with parent honorific translation `Bapak/Ibu` → `Mr./Mrs.` and Instagram links), Countdown + Ceremony Agenda + Google Calendar CTA + Embedded Google Map, 4-Chapter Red-Thread Love Story, RSVP Form, Conditional Digital Envelope (`GiftSheet` modal with swipe-down dismiss & focus trap), Paginated Wish Wall, and Closing section.
  - Floating 4-item bottom dock (`Mempelai`, `Acara`/`Hari Ini`, `Cerita`, `RSVP`) + top-right Language (`ID`/`EN`) and Music toggles.
- **Background Music Lifecycle:**
  - Unlocks audio during cover tap (`prepare()`), starts playback at 30% volume when Hero appears, pauses automatically on tab/app hide, and preserves `wantsPlayback` across OS MediaSession interruptions so returning to the page (including while the Digital Envelope modal is open) resumes music automatically on visibility/focus or first touch/click (`touchend`, `click`, `pointerup`, `keydown`). Supports bundled files, Supabase Storage tracks (`<= 10 MB`), YouTube embeds, and Web Audio synth fallback.
- **RSVP & Offline Outbox:**
  - Records `yes`/`no` and guest count (`1–2`), syncing across devices via `invitation_bootstrap`.
  - Failed network submissions queue in `localStorage` (`rsvp-outbox-v2`) and auto-flush on `online` / `visibilitychange`.
  - Displays guest check-in QR code upon `rsvp === 'yes'`.
- **Wishes & Prayers Wall:**
  - Enforces a strict **2-wish maximum per invitation** in PostgreSQL (`FOR UPDATE` row lock on `guests`), counting both `approved` and `hidden` wishes.
  - Includes hidden `website` honeypot field and client-generated `requestId` for idempotent retries.
  - Displays 4 approved wishes per page, auto-refreshing every 25 seconds, with per-wish `max-height: 135px` and thin internal vertical scrolling so long wishes stay compact within their own card.
- **Per-Guest Wedding Gift Visibility (`showWeddingGift`):**
  - When `false` for a guest, `invitation_bootstrap` strips all 9 bank/address keys server-side before returning JSON, and the frontend hides both the gift section and modal.
- **Dynamic Share Preview (`/api/invitation`):**
  - Rewrites `<title>`, `og:title`, `og:description` (formatted date from `dateISO` in published language), and `og:image` (`/share-logo-small-v2.png`) at request time without rebuilding static assets.

### 4.2 App 2: Organizer Dashboard (`/dashboard`)
- **Shared Admin Switcher (`AdminNav`):** Instant SPA switching across Dashboard (`/dashboard`), Studio (`/studio`), Scanner Check-in (`/checkin`), live Invitation Preview (`/?preview=1`), and Logout.
- **KPI Summary Cards:** Total Invited (`Diundang`), Opened (`Dibuka`), Attending (`Hadir`), Not Attending (`Tidak hadir`), Confirmed Seats (`Total kursi`), and Checked-in Invitations (`Check-in`).
- **Separated Multi-User Guest Management:**
  - **Section 1 — Add Guest Card:** Collapsible form with guest name, optional WhatsApp phone, 2-option side category (`Pihak CPP` / `Pihak CPW`), seat quota auto-defaulting to `2` seats (`1` optional), and `showWeddingGift` toggle.
  - **Section 2 — Guest List & Distribution Card:** Search by name/phone/side/ref, combinable `Pihak` filter (`Semua Pihak`, `Pihak CPP`, `Pihak CPW`) and `Status` filter (`Semua`, `Sudah RSVP`, `Belum RSVP`, `Hadir`, `Tidak hadir`, `Belum dikirim`, `Sudah dikirim`, `Check-in`), sticky bottom viewport pagination (`10 / 30 / 50` rows with zero scroll jump), and icon-only per-guest actions (preview message, copy link, QR modal, edit, delete).
- **Invitation Distribution & WhatsApp Queue:**
  - Bilingual (`ID` / `EN`) message template generator with phone normalization (`+` international preserved, `08…`/`8…` normalized to `62…`).
  - Routes desktop browsers directly to `web.whatsapp.com` and mobile devices to `wa.me`, plus full-body clipboard copy for Instagram DM, email, or Telegram.
  - Sequential queue modal for unsent guests with valid WhatsApp numbers, paired with an explicit manual delivery confirmation switch (`wa_sent_at`).
- **Data Export & Wish Moderation:**
  - One-click UTF-8 BOM `tamu.csv` export.
  - Wish moderation tab showing hidden count, toggle `approved`/`hidden`, and permanent deletion.

### 4.3 App 3: Invitation Studio (`/studio`)
- **Live Draft & Preview:**
  - Edits persist immediately to `localStorage` (`wedding-config-v1`) and broadcast via `CustomEvent` + `postMessage` to the embedded `408×818` phone preview (`/?preview=1`), with sample guest name input and `Hari H` card toggle (`&previewDay=1`).
- **Structured Content & Asset Management:**
  - Form groups for Couple, Typography & Hashtag, Ceremonies, Location, Wedding-Day Info, Bilingual 4-Chapter Love Story, Digital Envelope (2 bank accounts + physical gift address), and Music & Default Language.
  - English translation completeness indicator (% of date, parking, and story fields translated).
  - Client-side image resizer (`<= 1600px`, WebP preserving alpha for ornaments/illustrations, JPEG for photos) uploaded via `/api/admin` (`<= 3 MB`), plus unified Supabase Storage music library (`invitation-audio`, `<= 10 MB` per song for MP3, M4A, MP4, WAV, OGG, AAC) supporting in-Studio playback preview and deletion of both Storage tracks and built-in tracks.
- **Reset Modes & Versioned Publishing:**
  - **Reset (`Soft Reset`):** Reverts unsaved draft edits back to the latest published configuration without losing real wedding content.
  - **Hard Reset:** Reverts all fields, ornaments, and deleted built-in track preferences back to factory `DEFAULT_CONFIG` after explicit confirmation.
  - Atomic `publish_invitation_config` RPC writes to `invitation_config` and appends to `invitation_config_versions` with optional release notes (`<= 120` chars).
  - Displays latest 30 versions with field-by-field diff against live config and one-click restore (which creates a new auditable version).

### 4.4 App 4: Reception Check-In (`/checkin`)
- **Multi-Input QR Scanning:**
  - Lazy-loads `@zxing/browser` to scan via rear camera (`facingMode: environment`), decode uploaded QR screenshots/photos from gallery, or open `/checkin?g=<code>` directly.
  - Resolves `ref:<6CHAR>`, legacy `slug-8digits`, or internal `slug` via `getGuestById`, displays guest name for human verification, and records `checked_in_at = coalesce(checked_in_at, now())`.

### 4.5 App 5: Security, CI Preflight & Availability Operations
- **Database Isolation:** RLS enabled on all public tables with `anon` and `authenticated` privileges revoked; all runtime access mediated by Vercel Functions using server-only `SUPABASE_SECRET_KEY`.
- **Keep-Alive & Alerting:** Daily Vercel Cron (`17 3 * * *`) hits `GET /api/keep-alive` to prevent Supabase free-tier pausing; standalone `scripts/monitor-availability.mjs` supports stateful 6-hourly VPS checks with SMTP failure/recovery/reminder emails.
- **Preflight Gate (`npm run preflight`):** Enforces ESLint, client & server TypeScript checks, static client↔API↔SQL contract verification (`check-contracts.mjs`), 109 automated unit tests via unified `npm test` (`scripts/run-unit-tests.mjs`), production bundle build, and secret-leak scanning (`check-security.mjs`).

---

## 5. Technical & Product Audit: Bugs, Risks & Discrepancies

The following issues were identified from direct source inspection and prioritized by impact ahead of invitation distribution and wedding day (`Sunday, January 3, 2027`).

### 5.1 P0 — Critical Bugs (Resolved in Current Codebase; Apply Migration `202612070001_p0_fixes.sql` in Production)

| ID | Status | Area | Issue & Resolution Summary |
| --- | --- | --- | --- |
| **P0-1** | **Resolved** | Guest Invitation + Studio (`Love Story` EN) | **Fixed:** Replaced hardcoded `englishFallback` in `Invitation.tsx` with `resolveStoryChapters` (`src/lib/story.ts`). Blank chapters stay hidden in both languages, and empty English story fields fall back to the couple's Indonesian text. |
| **P0-2** | **Resolved** | Reception Check-In (`/checkin` + QR) | **Fixed:** `getGuestById` (`server/supabase.ts`) and `CheckIn.tsx` now surface `category`, RSVP/seat summary, and an immediate amber **Duplicate Check-In Warning** (with WIB arrival timestamp). `check_in_guest` (`202612070001_p0_fixes.sql`) also returns `{ ok, alreadyCheckedIn, checkedInAt }` atomically. |
| **P0-3** | **Resolved** | QR Security (`Invitation` + `Dashboard` + `CheckIn`) | **Fixed:** `checkInQrUrl` and `codeFromQr` (`src/lib/checkin-qr.ts`) encode opaque `ref:<6CHAR>` references instead of raw `guest.id` slugs, and fix direct `/checkin?g=ref:XXXXXX` URL parsing. |
| **P0-4** | **Resolved** | RSVP + Dashboard + DB (Flexible 1–2 Pax) | **Fixed:** Per couple preference, upfront seat quota input is removed from Dashboard so guests freely choose `1` or `2` attendees during RSVP (`clampGuestCount` in `src/lib/rsvp-allowance.ts`, `server/supabase.ts`, and `submit_rsvp` in `202612070001_p0_fixes.sql` allow 1–2 seats cleanly). |

### 5.2 P1 — High-Priority Bugs & Operational Gaps (Resolved in Current Codebase)

| ID | Status | Area | Issue & Resolution Summary |
| --- | --- | --- | --- |
| **P1-1** | **Resolved** | Auth & Check-In (`/checkin`, `api/auth.ts`, `api/admin.ts`) | **Fixed:** Added optional `USHER_PASSWORD_HASH` (`role: 'usher'`) restricted strictly to `/checkin` (`getGuestById`, `checkIn`) while returning `403` on all `/dashboard` & `/studio` actions and scoping `AdminNav`/`AdminGate`. Updated `/api/auth` login rate limiting to count **only failed login attempts** (`15 failures / 10 min` per IP) so multiple reception staff logging in on shared venue Wi-Fi never lock each other out. |
| **P1-2** | **Resolved** | Music (`Studio.tsx`, `src/lib/youtube.ts`, `vercel.json`, `Invitation.tsx`) | **Fixed:** Exposed YouTube / YouTube Music link input inside Studio's `MusicLibraryManager`, added `&origin=` to privacy-enhanced YouTube embed URLs (`youtubeEmbedUrl`), and set `referrerPolicy="strict-origin-when-cross-origin"` on the YouTube `<iframe>` and `vercel.json` `Referrer-Policy` header (sending bare origin without leaking `?to=&ref=`). |
| **P1-3** | **Resolved** | Deployment / CSP (`vercel.json`) | **Fixed:** Replaced hardcoded Supabase project subdomain in `vercel.json` `Content-Security-Policy` `connect-src` with `https://*.supabase.co`. |
| **P1-4** | **Resolved** | Studio UX (`src/config/slots.ts`, `Studio.tsx`) | **Fixed:** Pruned the 24 unrendered legacy asset slots from `SLOTS` (`src/config/slots.ts`, keeping `SLOT_SRC` for backward compatibility) so 100% of the 26 slots shown in Studio's *Aset gambar* tab actively render in `Invitation.tsx`, and corrected the hashtag field hint. |

### 5.3 P2 — Medium Bugs & Polish Opportunities

| ID | Area | Issue Summary | Root Cause & Exact Source Location | Impact |
| --- | --- | --- | --- | --- |
| **P2-1** | RSVP (`submit_rsvp`, `Invitation.tsx`) | **Edited guest name in RSVP form is silently discarded by server** | `Invitation.tsx:834` lets guests edit `"Nama kamu"` (e.g., changing `"Keluarga Bpk. Budi"` to `"Budi & Sari"`), passing `p_name` to `submit_rsvp` (`202609160001_initial_schema.sql:141-170`), which validates `p_name` is non-empty **but never stores it**. | Reloading or opening on another device reverts the thanked name to `guest.name`; organizers never see the respondent's entered name. |
| **P2-2** | CSV Export (`src/lib/csv.ts`, `Dashboard.tsx`) | **CSV export omits personal invitation URLs/`ref` & lacks formula-injection escaping** | `Dashboard.tsx:81` dumps raw `Guest` objects (missing computed `?to=...&ref=...` URL and `ref` code). `src/lib/csv.ts:6` only checks `/[",\n]/` (missing `\r` and leading `=`, `+`, `-`, `@` spreadsheet formula neutralization). | Organizers exporting CSV to share links with family helpers must reconstruct URLs manually; untrusted text if exported to Excel is not formula-escaped. |
| **P2-3** | Public API & Loader (`api/public.ts`, `Invitation.tsx`) | **Shared NAT IP rate limit on wishes, hardcoded loader names, & time-range formatting** | 1) `api/public.ts:7` limits `addWish` to `5 / 10 min` per IP—6 colleagues on the same office Wi-Fi trigger `429`.<br>2) `Invitation.tsx:221` hardcodes `coupleShort="Hanif & Afi"` in `<InvitationLoading>` instead of dynamic/neutral text.<br>3) `splitTime` (`Invitation.tsx:95-98`) splits `"11.00 - 13.00 WIB"` into large `"11.00"` and tiny `"- 13.00 WIB"`. | Minor friction for office groups sending wishes simultaneously, hardcoded fallback during initial load, and awkward typography when time ranges are used. |

---

## 6. Recommended Feature Roadmap

Given the wedding timeline, new features are strictly prioritized into **Phase 1 (Pre-Distribution)** and **Phase 2 (Pre-Hari-H Reception Readiness)**, avoiding scope creep into non-goals.

### Phase 1: Pre-Distribution Essentials (Before Mass Link Sharing)
1. **Fix P0-1 (Bilingual Story Fallback) & P1-4 (Prune Dead Studio Slots):**
   - Only render chapters where Indonesian `title` or `body` is non-empty; fall back empty `TitleEn`/`BodyEn` to the couple's Indonesian `Title`/`Body` (matching Studio's documented behavior).
   - Hide or archive the 24 unused legacy slots in Studio so every visible slot affects the live page.
2. **End-to-End Seat Allowance (`invited`: 1 vs 2 Pax) & Guest Category (`category`):**
   - Expose `invited` (`1 orang` / `2 orang`) and `category` (`Keluarga`, `VIP`, `Teman`, `Kantor`) in Dashboard's Add Guest & Edit Guest forms (columns already exist in `public.guests`!).
   - Return `invited` in `invitation_bootstrap`, hide/lock the `+` stepper in `Invitation.tsx` when `invited === 1`, and enforce `p_guest_count <= v_guest.invited` inside `submit_rsvp`.
3. **CSV Bulk Guest Import (with Duplicate Detection) & Enriched CSV Export:**
   - **Import:** Upload/paste CSV (`name, phone, category, invited, showWeddingGift`) in Dashboard with preview, phone normalization, and duplicate name/phone warnings before batch insert.
   - **Export:** Include `ref`, full `invitationUrl`, `category`, `invited`, `rsvp`, `guests`, `checkedInAt`, and `waSentAt`, plus CSV formula sanitization (`csv.ts`) and a separate `ucapan.csv` export for keepsake archiving.
4. **Universal `.ics` Calendar Download:**
   - Alongside Google Calendar, offer an instant `.ics` download (data URI / Blob) for iOS Safari / Apple Calendar / Outlook guests, parsing optional ceremony end times (`08.00 - 10.00 WIB`).

### Phase 2: Wedding-Day (`Hari-H`) Reception Readiness
5. **Upgraded Reception Check-In Desk (`/checkin`):**
   - **Tokenized QR Codes:** Switch QR payloads in `Invitation.tsx` and `Dashboard.tsx` from `?g=<id>` to `?g=ref:<6CHAR>` and require valid token/ref for QR check-in.
   - **Rich Arrival Card & Duplicate Scan Alert:** Return `{ id, name, category, invited, rsvp, guests, checkedInAt }` on scan. Display a prominent amber banner (**"Sudah check-in pukul 09:14 WIB"**) on repeat scans instead of a silent green confirmation, and show `category` (e.g., **VIP / Keluarga**) + RSVP seat count.
   - **Actual Arriving Headcount (`checked_in_count`) & Undo Check-In:** Allow ushers to confirm actual arriving pax (`1` or `2`, defaulting to RSVP count) and undo accidental check-ins.
   - **Manual Name / Ref Search Fallback:** Let ushers search guests by name or 6-character `ref` directly inside `/checkin` when a guest's phone battery is dead or QR cannot be scanned.
6. **Dedicated Usher Role (`PETUGAS_PIN` / Scoped Session):**
   - Add an optional `USHER_PASSWORD_HASH` environment variable issuing a `role: 'usher'` session restricted strictly to `/checkin` actions (`getGuestById`, `searchGuestsForCheckIn`, `checkIn`, `undoCheckIn`), protecting `/dashboard` destructive actions and `/studio` from reception devices. Increase/partition login rate-limit keys so shared venue Wi-Fi does not lock out staff.
7. **Dashboard RSVP Follow-Up Filter & Reminder Template:**
   - Add a **"Sudah dikirim · Belum RSVP"** compound filter and a polite H-14 / H-7 RSVP reminder message template in the WhatsApp preview modal.

---

## 7. Non-Functional Requirements & Release Acceptance Criteria

| Category | Requirement / Target |
| --- | --- |
| **Privacy & Access Control** | `GET /` without valid `?ref=` or legacy `?to=slug-8digits` returns zero guest PII and zero bank/gift details. Guests with `show_wedding_gift = false` receive zero bank/address fields in network payloads. |
| **Security** | Zero Supabase keys or hashes in client bundle (`npm run security:check`). All state-changing `/api/admin` and `/api/auth` endpoints enforce `SameSite=Strict` HttpOnly session, `X-CSRF-Token`, and `Origin` validation. |
| **Mobile & Browser Compatibility** | Supports iOS Safari >= 12, Android Chrome >= 7, Samsung Internet >= 8 (`@vitejs/plugin-legacy`), `color-scheme: only light`, `16px` minimum input font size on mobile (no iOS auto-zoom), and `>= 44×44px` touch targets. |
| **Accessibility** | Full keyboard navigation, focus restoration and `inert` background locking on `GiftSheet`, `aria-live` status announcements on forms, and complete animation bypass under `prefers-reduced-motion: reduce`. |
| **Verification Gate** | Every release must pass `npm run preflight` (lint, client/server typecheck, contract check, unit tests, production build, and secret scan) with 0 errors. |
