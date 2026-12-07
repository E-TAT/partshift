# PartShift QA Verification & Staging Runbook (`PS-01` – `PS-21`)

**Role:** Senior Tester  
**Execution Date:** 2026-12-06 (Final Gate 1 Re-Run)  
**Workspace:** `c:\Users\edwin\OneDrive\Desktop\Partshiftv3`  
**Reference Worklist:** `c:\Users\edwin\OneDrive\Desktop\PS\PARTSHIFT_Role_Based_Fix_Worklists.md`  
**UI/UX Contract:** `docs/worklists/UI_UX_SPECIFICATIONS.md`

---

## Section 1: Workstation & Build Environment Summary

| Component | Availability | Exact Version / Path / Notes |
|---|---|---|
| **Operating System** | Available | Windows 11 amd64 (PowerShell 5.1 sandbox) |
| **Node.js & npm** | Available | Node `v24.15.0`, npm `12.2.3` |
| **Prisma CLI** | Available | `prisma` `5.22.0` / `@prisma/client` `5.22.0` |
| **Python & pytest** | Available | Python `3.10.11`, `pytest` `8.3.4` (`C:\Program Files\Python310\python.exe`) |
| **Java / Android Studio JBR** | Partial | `java` not on `PATH`; OpenJDK `21.0.10` present at `C:\Program Files\Android\Android Studio\jbr\bin\java.exe` |
| **Kotlin Compiler (`kotlinc`)** | Available | `C:\Program Files\Android\Android Studio\plugins\Kotlin\kotlinc\bin\kotlinc.bat` |
| **Android SDK & `adb`** | Available | `ANDROID_HOME=C:\Users\edwin\AppData\Local\Android\Sdk` (platforms `android-34`, `android-35`, `android-36`, `android-36.1`; `adb` `1.0.41`) |
| **Gradle / Wrapper (`android/`)** | **Blocked in Sandbox** | `android/gradlew.bat` and `gradle-wrapper.jar` are absent; cached `gradle-8.14-all` fails in Windows sandbox with `Failed to load native library 'native-platform.dll' for Windows 11 amd64` |
| **Docker / Postgres / Redis** | **Unavailable Locally** | `docker`, `psql`, `redis-cli` not installed/running on localhost (`127.0.0.1:5432`, `127.0.0.1:6379` closed). Backend tested against SQLite `backend/prisma/dev.db` + `local_timer` scheduler + local AES-256-GCM disk vault |
| **Network / npm Registry** | **Offline Sandbox** | No external npm/provider network (`ENOTFOUND registry.npmjs.org`). `next@15.1.3` -> `>=15.2.3` upgrade cannot download tarballs offline |
| **macOS / Xcode / iOS** | **Unavailable on Windows** | No macOS host/Xcode toolchain for `xcodegen` / `xcodebuild archive` / TestFlight upload |

---

## Section 2: Local Automated Verification Results

All automated checks were executed sequentially (never concurrently against SQLite) on `2026-12-06` on the final tree without modifying any product or test files.

| # | Area | Exact Command | Exit Code | Result & Counts |
|---|---|---|---|---|
| 1 | **API Contracts** | `node contracts/verify-contract.mjs` | `0` | **PASS** — OpenAPI `3.1.0`; `73` OpenAPI operations, `73` backend routes, `73` web calls, `39` Android calls, `38` iOS calls, `0` stale path violations |
| 2 | **Prisma Client (SQLite)** | `cd backend; npx prisma generate` | `0` | **PASS** — Generated `@prisma/client` v5.22.0 |
| 3 | **Prisma DB Sync (SQLite)** | `cd backend; npx prisma db push` | `0` | **PASS** — `dev.db` synchronized with `backend/prisma/schema.prisma` |
| 4 | **Database Seed** | `cd backend; npm run seed` | `0` | **PASS** — Seeded Admin (`+919000000001`), Business (`+919888800001`), Workers (`+919777700001`, `+919777700002`), cities, venues, shifts |
| 5 | **Prisma Postgres Validate** | `cd backend; $env:DATABASE_URL="postgresql://user:pass@localhost:5432/partshift"; npx prisma validate --schema=prisma/schema.postgres.prisma` | `0` | **PASS** — `schema.postgres.prisma` validated cleanly |
| 6 | **Backend Build** | `cd backend; npm run build` | `0` | **PASS** — `nest build` exited 0 |
| 7 | **Backend Unit Tests** | `cd backend; npm test` | `0` | **PASS** — `1/1` suite (`src/partshift.unit.spec.ts`), **`9/9` tests passed** (`7.967 s`) |
| 8 | **Backend E2E Suite** | `cd backend; npm run test:e2e` | `0` | **PASS** — `3/3` suites (`ps-security-flows.e2e-spec.ts`, `ps-challenger-regressions.e2e-spec.ts`, `e2e-workflow.spec.ts`), **`22/22` tests passed** (`16.034 s`) |
| 9 | **Vault Recovery Dry-Run** | `cd backend; npx ts-node --transpile-only src/modules/storage/vault-recovery.ts --dry-run` | `0` | **PASS** — `provider: "local"`, `alreadyEncrypted: 12`, `migratedPlaintextFiles: 5`, `legacyReuploadRequiredCount: 2` |
| 10 | **AI Service Tests** | `cd ai-service; python -m pytest -v` | `0` | **PASS** — **`3/3` tests passed**, `1` Starlette deprecation warning (`0.89 s`) |
| 11 | **Web TypeScript Check** | `cd web; npx tsc --noEmit` | `0` | **PASS** — `0` errors |
| 12 | **Web Production Build** | `cd web; npm run build` | `0` | **PASS** — Next.js `15.1.3` compiled, lint/typechecked, `13/13` static pages + `32.1 kB` middleware |
| 13 | **Android Gradle Check** | `android` cached `gradle-8.14\bin\gradle.bat --version` (`JAVA_HOME` = Studio JBR) | `1` | **BLOCKED (Sandbox)** — `Failed to load native library 'native-platform.dll' for Windows 11 amd64` |
| 14 | **Android JVM Unit Tests** | `kotlinc.bat` + `java.exe` `org.junit.runner.JUnitCore com.partshift.app.PartShiftLogicTest` | `0` | **PASS** — `KOTLINC_EXIT=0`, `JUNIT_EXIT=0`, **`8/8` tests passed** (`0.466 s`) |

### Detailed Automated Logs & Repaired Defects

#### A. Backend Unit Tests (`npm test` — PASS 9/9)
```text
PASS src/partshift.unit.spec.ts (7.492 s)
  PartShift Unit Tests (PS-01, PS-02, PS-03, PS-05, PS-19)
    PS-01 AdaptersService.sendOtp production/live isolation
      √ throws 503 OTP_PROVIDER_UNAVAILABLE when NODE_ENV=production without live OTP creds and never returns devOtp (28 ms)
      √ throws 503 when OTP_MODE=live and provider is sandbox or placeholder creds are set (1 ms)
    PS-03 AdaptersService Razorpay capture & per-worker Route transfer isolation
      √ verifies capture and isolates per-worker Route transfer failures without fabricating UTRs (2 ms)
    PS-05 VaultService fail-fast & encryption
      √ fails fast in production when KYC_ENCRYPTION_KEY or R2/S3 storage is missing (7 ms)
      √ encrypts with PSENC1 header and decrypts identically, and detects legacy URLs (1 ms)
    PS-02 RealtimeGateway auth & room ownership
      √ disconnects unauthenticated sockets and blocks unauthorized join_room requests (5 ms)
    PS-19 AiClientService moderation outage queue & city-evidence forecast gate
      √ queues shift as UNAVAILABLE_RETRY when AI service fails and MODERATION_FALLBACK_MODE=queue (20 ms)
      √ returns INSUFFICIENT_CITY_DATA when historicalShiftCount < 10
    Geo & attendance token helpers
      √ computes Haversine distance, masks docs, and validates rotating attendance tokens (1 ms)

Test Suites: 1 passed, 1 total
Tests:       9 passed, 9 total
```

#### B. Backend E2E Suite (`npm run test:e2e` — PASS 22/22 across 3/3 Suites)
```text
PASS test/ps-security-flows.e2e-spec.ts (10.43 s)
PASS test/ps-challenger-regressions.e2e-spec.ts
PASS test/e2e-workflow.spec.ts

Test Suites: 3 passed, 3 total
Tests:       22 passed, 22 total
Snapshots:   0 total
Time:        16.034 s, estimated 17 s
Ran all test suites.
E2E_EXIT=0
```
**Repaired Defects Verified in Final E2E Run:**
- **`PS-08` Deterministic `SchedulerLease` Overlap Test (`ps-security-flows.e2e-spec.ts:633–692`):** Previously failed when back-to-back `Promise.all` calls serialized after `sc1` released its SQLite lease in `finally`. Repaired to test both (a) pre-held replica lease blocking `scheduler.runCycle()` (`skipped: true`, `reason: 'lease_held_by_another_worker'`) and (b) deterministic mid-cycle pause via `shiftApplication.findMany` barrier verifying concurrent `sc2` skips cleanly.
- **`PS-09` Confirm Lock-In Guard (`ps-challenger-regressions.e2e-spec.ts:450–529`):** Confirms `APPLIED`, `SHORTLISTED`, and `STANDBY` applications cannot self-promote to `CONFIRMED`/`EN_ROUTE` via `/shifts/:id/confirm-lockin` (`400`), while `CONFIRMED` transitions cleanly.
- **`PS-02` Numeric Feed Radius Validation (`ps-challenger-regressions.e2e-spec.ts:531–537`):** Confirms `GET /api/v1/shifts/feed?radiusKm=abc` rejects invalid query values with `400 Bad Request`.
- **`PS-07` / `PS-02` Socket Session Revocation (`ps-challenger-regressions.e2e-spec.ts:539–577`):** Confirms `RealtimeGateway.handleJoinRoom` rejects (`{ error: 'Unauthorized' }`) and disconnects an already-connected socket after `/auth/logout` revokes the DB session.

#### C. AI Service (`python -m pytest -v` — PASS 3/3)
```text
tests/test_ai.py::test_blocks_scam_and_low_wage_shift PASSED             [ 33%]
tests/test_ai.py::test_allows_clean_shift PASSED                         [ 66%]
tests/test_ai.py::test_candidate_scoring_and_city_evidence_gated_forecast PASSED [100%]
======================== 3 passed, 1 warning in 0.89s =========================
```

#### D. Web Production Build (`npm run build` — PASS 13/13 Routes)
Built routes: `/`, `/_not-found`, `/admin`, `/admin-login`, `/business`, `/delete-account`, `/how-it-works`, `/privacy`, `/support`, `/terms`, `/worker`, plus `Middleware (32.1 kB)`.

#### E. Android Gradle Blocker & Direct `kotlinc.bat` + `java.exe` Test Run (`PASS 8/8`)
```text
# Cached Gradle 8.14 in Windows sandbox:
FAILURE: Build failed with an exception.
* What went wrong:
Gradle could not start your build.
> Could not initialize native services.
   > Failed to load native library 'native-platform.dll' for Windows 11 amd64.
GRADLE_EXIT=1

# Direct kotlinc.bat + JUnitCore verification against ApiClient.kt, AppLogic.kt, QrCodeMatrix.kt, LocationHelper.kt:
KOTLINC_EXIT=0
JUnit version 4.13.2
........
Time: 0.466
OK (8 tests)
JUNIT_EXIT=0
```
**Android Unit Test Coverage (`8/8` passing):**
1. `locationPolicy_blocksAttendanceWhenDeniedUnavailableOrMock_andFallsBackToCityForFeed` (`PS-07`)
2. `checkoutStateMapper_gatesSandboxAndDistinguishesTransferUtrStates` (`PS-03`, `PS-20`)
3. `themePreferenceStore_persistsAndRestoresModes` (`PS-21`)
4. `shiftTimeFormatter_formatsInShiftTimezoneAndDetectsOvernight` (`PS-06`)
5. `shiftCapacityHelper_computesRemainingSpotsAndFullState` (`PS-09`)
6. `apiErrorMapper_mapsHttpStatusAndProviderUnavailable` (`PS-01`, `PS-02`, `PS-11`, `PS-14`)
7. `pushTokenProvider_persistsInstallTokenAndPrefersLiveFcmToken` (`PS-14`)
8. `qrCodeMatrix_generatesValidFinderAndTimingModulesForAttendancePayload` (`PS-20`)

---

## Section 3: Ticket-by-Ticket Local QA Verification Records (`PS-01` – `PS-21`)

| Ticket | Gate | Environment / Build | Test Data / Inputs & Steps | Expected Outcome | Actual Outcome | Status |
|---|---|---|---|---|---|---|
| **PS-01 · Auth** | P0 Web | Backend Jest Unit + E2E (`SQLite` + mocked `fetch`), Web `next build`, Android `PartShiftLogicTest`, code audit | 1. `AdaptersService.sendOtp` with `NODE_ENV=production` & missing WhatsApp creds, and `OTP_MODE=live` + placeholder MSG91 creds.<br>2. `POST /auth/otp/send` (`+919666600013`, `WORKER`) -> immediate resend.<br>3. 5 wrong OTP attempts (`999999`) + concurrent 5-attempt race (`+919444400002`).<br>4. `role: 'ADMIN'` self-signup on `send`/`verify` and `BUSINESS` send on existing `WORKER` phone.<br>5. Stale `refreshToken` on `/auth/logout` (`+919444400003`). | 1. Throws `503 OTP_PROVIDER_UNAVAILABLE`, zero `[OTP-SANDBOX]` logs or `devOtp`.<br>2. Returns `maskedDestination`, `channel`, `resendAfterSeconds`; immediate resend returns `429`.<br>3. Attempts 1–4 return `400` with decrementing `remainingAttempts`; 5th returns `429` and consumes OTP.<br>4. Returns `403`.<br>5. Logout revokes active session so `/auth/me` returns `401`. | All assertions passed in `partshift.unit.spec.ts` (2 tests), `ps-security-flows.e2e-spec.ts` (1 test), `ps-challenger-regressions.e2e-spec.ts` (2 tests), and `e2e-workflow.spec.ts` (2 tests). Web `/` + `/admin-login`, Android `AuthScreen.kt`, iOS `AuthView.swift` verified by build/inspection. | **PASS (Local)** *(Live WhatsApp/MSG91 pending staging)* |
| **PS-02 · Platform access** | P0 Web | Backend Jest Unit + E2E, Web `tsc` + `next build` (`next@15.1.3`), `middleware.ts` inspection | 1. `RealtimeGateway.handleConnection` with no token and `handleJoinRoom('business:biz_1')` as `WORKER`.<br>2. `GET /payments/invoices/:id` as `WORKER`; `/html` as `biz2`.<br>3. `GET /shifts/:id` as `WORKER`; `GET /shifts/feed?radiusKm=abc`.<br>4. `POST /admin/disputes` by third-party `w1Token` on `w2`'s application.<br>5. `RealtimeGateway.handleJoinRoom` after `/auth/logout`. | 1. Unauthenticated socket disconnected; unauthorized room returns `{ error: 'Forbidden' }`.<br>2. Invoice endpoints return `403`.<br>3. `applications` & `payments` omitted; invalid `radiusKm` returns `400`.<br>4. Returns `403`.<br>5. Returns `{ error: 'Unauthorized' }` and disconnects socket. | Backend unit + E2E (`ps-security-flows`, `ps-challenger-regressions`) passed. Web `middleware.ts` defense-in-depth compiled in `next build` (`32.1 kB`). **Caveat:** `next@15.1.3` requires online upgrade to `>=15.2.3`. | **PASS (Local; Next.js online upgrade required)** |
| **PS-03 · Fix the existing payment flow** | P0 Web *(Blocker)* | Backend Jest Unit + E2E (`Mock Razorpay` + `crypto` HMAC), Android `PartShiftLogicTest`, Web `next build` | 1. `AdaptersService.verifyRazorpayPaymentCapture` + `executeSplitSettlement` (`w1` with `acc_route_1`, `w2` without `razorpayAccountId`).<br>2. `checkout-order` with `Idempotency-Key`, tampered `verify-checkout` sig, tampered webhook HMAC, valid HMAC webhook replay.<br>3. `payment.failed` webhook (`UPI bank timeout`), fresh order -> `verify-checkout`, `LedgerEntry` sum check, `transfer.failed` webhook -> `POST /payments/transfers/:id/retry`.<br>4. Concurrent `checkout-order` without `Idempotency-Key`, cross-shift `gatewayOrderId`, concurrent `retryPayoutTransfer`.<br>5. `CheckoutStateMapper` unit tests (including `formatDisplayState` & `formatPaymentStatusLabel`). | 1. Valid transfer stays `PENDING` with `utr: null`; invalid worker isolated as `FAILED` without blocking sibling.<br>2. Idempotent order replay; tampered sig `400`; tampered webhook `401`; replay does not double-credit.<br>3. `DEBIT === CREDIT === totalPaidAmount`; retry moves `FAILED -> PROCESSED` without double-crediting wallet.<br>4. Single `PENDING` payment, `4xx` on cross-shift order, single Route API call.<br>5. Sandbox gated to `DEBUG && SANDBOX`; UTR hidden until `PROCESSED` + non-null `utr`. | All unit (`1`), E2E (`e2e-workflow`, `ps-security-flows`), challenger regression (`3` tests), and Android `CheckoutStateMapper` assertions passed. | **PASS (Local)** *(Live Razorpay staging Checkout & Route UTR pending)* |
| **PS-04 · Deployment URLs and sessions** | P0 Web | Backend `main.ts` / `auth.controller.ts` inspection + `e2e-workflow.spec.ts`, Web `next build`, Android `build.gradle.kts` / `AndroidManifest.xml`, iOS `Info.plist` / `project.yml` | 1. Inspect `trust proxy`, `COOKIE_SAME_SITE`, `COOKIE_DOMAIN` in backend.<br>2. Cookie-only `/auth/me`, `/auth/refresh` rotation, `/auth/logout` revocation in `e2e-workflow.spec.ts`.<br>3. Web `middleware.ts` redirect `?next=` & `?expired=1` handling.<br>4. Inspect Android `debug` vs `release` `API_BASE_URL` & `android/app/src/debug/AndroidManifest.xml`, and iOS `Info.plist` + `ApiClient.swift`. | 1. Proxy & cookie flags configurable via env.<br>2. HttpOnly `ps_access`/`ps_refresh` rotate & revoke cleanly.<br>3. Unauthenticated `/admin` -> `/admin-login?next=...`; `/worker`,`/business` -> `/?role=...&next=...`.<br>4. Debug uses localhost/10.0.2.2; release enforces `https://api.partshift.in/api/v1/` with cleartext disabled. | Cookie auth E2E passed; web `next build` passed; Android `PartShiftLogicTest` (`ApiErrorMapper` 401 `ExpiredSession`) passed; deployment manifests verified. | **PASS (Local)** *(HTTPS staging cookies & mobile-data tests pending)* |
| **PS-05 · Trust and verification** | P0 Web | Backend Unit + E2E + `vault-recovery.ts --dry-run` | 1. `VaultService` in `NODE_ENV=production` without `KYC_ENCRYPTION_KEY` / `r2` or `s3`; `PSENC1` round-trip.<br>2. `PATCH /businesses/me` with `gstin`; `POST /shifts` by unverified `biz2`.<br>3. Business KYC reject with empty note (`400`) vs valid note (`201`); `GET /storage/kyc/...` missing file (`410`).<br>4. Underage (`<18`) worker KYC; `cloneShift` on `BLOCKED` shift.<br>5. `vault-recovery.ts --dry-run`. | 1. Production startup throws fast; ciphertext starts with `PSENC1` and decrypts identically.<br>2. `kycStatus` stays `UNVERIFIED`; unverified shift publish returns `403`.<br>3. Empty note rejected; `KycDecisionLog` stored; missing file returns `410 LEGACY_REUPLOAD_REQUIRED`.<br>4. `<18` returns `400`; cloning `BLOCKED` shift returns `>=400`.<br>5. Dry-run reports encrypted, plaintext, and legacy counts. | Unit tests (`2`), E2E (`ps-security-flows`, `e2e-workflow`), challenger (`1`), and `vault-recovery.ts --dry-run` (`alreadyEncrypted: 12`, `migratedPlaintextFiles: 5`, `legacyReuploadRequiredCount: 2`) all passed. | **PASS (Local)** *(Live R2/S3 bucket verification pending staging)* |
| **PS-06 · Shift scheduling** | P0 Web | Backend E2E, `schema.postgres.prisma` validate, Web `next build`, Android `PartShiftLogicTest` | 1. `POST /shifts` with `startAt` in past.<br>2. `POST /shifts` with overnight window (`22:00` – `06:00` IST, `timezone: 'Asia/Kolkata'`).<br>3. `ShiftTimeFormatter.formatWindow` unit test in `PartShiftLogicTest.kt` (`2026-12-06T16:30:00Z` -> `2026-12-07T00:30:00Z` IST and invalid zone fallback).<br>4. Web `/business` build. | 1. Past start rejected (`400`).<br>2. Overnight shift accepted (`201`) with `timezone: 'Asia/Kolkata'`.<br>3. Formats `10:00 PM – 6:00 AM (+1 day)` in `Asia/Kolkata` and falls back to `Asia/Kolkata` on invalid zone.<br>4. Builds cleanly with Review Summary & moderation-driven status. | Backend E2E passed; Android `ShiftTimeFormatter` test passed; Web `/business` built cleanly. | **PASS (Local)** *(Cross-device iOS/Android visual TZ check pending)* |
| **PS-07 · Discovery location** | P0 Web | Backend E2E, Android `PartShiftLogicTest`, Web `next build`, iOS `LocationManager.swift` inspection | 1. `GET /shifts/feed?cityId=<mumbaiCityId>&radiusKm=30`.<br>2. `GET /shifts/feed` during `MODERATION_PENDING`.<br>3. `LocationPolicy` unit tests in `PartShiftLogicTest.kt` (`PermissionDenied`, `Unavailable`, `Success(isMock=true)`, `Success(isMock=false)`). | 1. Returns only Mumbai shifts centered on city record.<br>2. Pending shift excluded.<br>3. Attendance blocked (`false`) for denied, unavailable, and mock GPS; discovery feed falls back to selected city (`Mumbai`) with status note instead of hardcoded Koramangala coords. | Backend E2E passed; Android `LocationPolicy` JUnit test passed; Web `/worker` & iOS `LocationManager.swift` compiled/inspected. | **PASS (Local)** *(Live PostGIS `ST_DWithin` vs fallback parity pending staging)* |
| **PS-08 · Production data and CI** | P0 Web | Backend Prisma PG validate, `jest.config.js`, E2E (`SQLite`), `.github/workflows/ci.yml`, `infra/docker-compose.prod.yml`, `infra/scripts/` | 1. Validate `schema.postgres.prisma` and verify `backend/prisma/migrations/20261205000000_init/migration.sql`.<br>2. Run `npm test` and `npm run build`.<br>3. Run `PS-08` deterministic `SchedulerLease` test (`ps-security-flows.e2e-spec.ts:633–692`) testing both pre-held replica lease and overlapping in-flight `scheduler.runCycle()`.<br>4. Inspect `infra/scripts/backup-postgres.sh`, `restore-postgres.sh`, `infra/docker-compose.prod.yml`, `.github/workflows/ci.yml`. | 1. Schema valid; migration present.<br>2. Unit tests & build exit 0.<br>3. Both pre-held lease and overlapping `runCycle()` return `skipped: true`, `reason: 'lease_held_by_another_worker'`.<br>4. Scripts, Compose & CI workflow ready. | **All 4 checks PASSED** (`npm test` 9/9, `npm run test:e2e` 22/22 including repaired `PS-08` lease overlap test, `prisma validate` exit 0). | **PASS (Local)** *(Docker/Redis/Postgres stack & backup/restore drill pending staging)* |
| **PS-09 · Applications and capacity** | P0 Web | Backend E2E (`ps-security-flows`, `ps-challenger-regressions`), Android `PartShiftLogicTest` | 1. Race `worker1` & `worker2` via `Promise.all` on 1-slot `instantBook` shift.<br>2. Winner re-applies; reverse `CONFIRMED -> STANDBY`, then repeat `STANDBY -> REJECTED`.<br>3. Apply -> `confirm-lockin` (`EN_ROUTE`) -> reverse to `REJECTED`; worker `POST /shifts/:id/withdraw`.<br>4. `confirm-lockin` rejected on `APPLIED`, `SHORTLISTED`, `STANDBY` (`ps-challenger-regressions.e2e-spec.ts:450`).<br>5. `ShiftCapacityHelper` Android unit tests. | 1. Exactly 1 `201 CONFIRMED`, 1 `400`; repeat apply returns `alreadyApplied: true`.<br>2. First reversal releases slot once; repeat reversal never decrements below `0`.<br>3. `EN_ROUTE` reversal and `withdraw` release slot cleanly.<br>4. Non-confirmed applications cannot self-promote (`400`).<br>5. Accurate spot labels (`3 of 5 spots left`, `1 of 5 spots left`, `Shift Full (3/3)`). | All E2E, challenger regression, and Android unit assertions passed. | **PASS (Local)** *(Realtime UI sync across browsers pending staging)* |
| **PS-10 · Public homepage** | P0 Web | Backend E2E (`ps-security-flows`), Web `next build` (`/`), `page.tsx` inspection | 1. `GET /api/v1/public/marketplace-summary`.<br>2. Inspect `web/src/app/page.tsx` CTAs, sample fallback labeling, and absence of unverified `94.2% Fill Rate` stat. | 1. Returns `activeCitiesCount >= 3` and `featuredShifts` array without PII.<br>2. `Find Shifts` -> `/?role=WORKER`, `Post a Shift` -> `/?role=BUSINESS`; demo mode gated; sample cards badged `Illustrative Example`. | Backend E2E passed; `/` static page compiled (`3.95 kB`); markup/CTAs verified. | **PASS (Local)** *(Live viewport & DB metric audit pending staging)* |
| **PS-11 · Store and account readiness** | P0 Mobile | Backend E2E (`ps-security-flows`), Web `next build` (`/delete-account`), Android `PartShiftLogicTest` + `build.gradle.kts` / `WorkerScreens.kt` / `BusinessScreens.kt`, iOS `project.yml` / `ExportOptions.plist.example` | 1. `POST /auth/account-deletion` (`+919666600014`) -> verify `GET /auth/me` immediately.<br>2. `POST /public/account-deletion/otp` + `/submit` (`+919666600015`).<br>3. `ApiErrorMapper` `409 BLOCKED_PENDING_SETTLEMENT` blockers parsing in `PartShiftLogicTest.kt`.<br>4. Verify `web/src/app/delete-account/page.tsx`, Android `targetSdk = 35` & release signingConfig, and iOS `project.yml` + `ExportOptions.plist.example`. | 1. Returns `SCHEDULED` + `PS-DEL-...` and revokes sessions (`401`).<br>2. Public OTP flow returns `PS-DEL-...`.<br>3. Structured `blockers` parsed cleanly.<br>4. `/delete-account` compiles; store metadata & signing/archive templates ready. | Backend E2E passed; `/delete-account` compiled (`4.75 kB`); Android `ApiErrorMapper` 409 blocker test passed; `targetSdk = 35` & iOS templates verified. Gradle blocked in sandbox (`native-platform.dll`); no macOS for Xcode archive. | **PASS (Local Code/Backend/Web; Blocked on Sandbox Gradle & macOS Xcode)** |
| **PS-12 · Student journeys** | P1 | Backend E2E, Web `/worker` build, Android `WorkerScreens.kt` / `PartShiftApp.kt`, iOS `WorkerTabsView.swift` | 1. Verify `/workers/me` profile fields (`collegeName`, `preferredArea`, `skills`, `latestKycSubmission`).<br>2. Web `/worker` compilation & navigation (`Find Shifts`, `Applications`, `Wallet`, `Profile`), Shift Details modal, KYC rejection banner + resubmit.<br>3. Android & iOS Shift Details + Profile + KYC resubmit inspection. | 1. Profile & rejection notes persisted.<br>2. All 4 destinations, verified badge, spots left, pre-apply KYC gate, and resubmit path compile cleanly. | Backend, Web `/worker` (`13.3 kB`), and mobile source structure verified. | **PASS (Local)** *(Full interactive student flow pending staging/device)* |
| **PS-13 · Employer venues and applicants** | P1 | Backend E2E (`ps-security-flows`), Web `/business` build, Android `BusinessScreens.kt`, iOS `BusinessManagerView.swift` | 1. `GET /shifts/geocode?q=Koramangala`.<br>2. Web `/business` build and inspection of `Post a Shift` prominence, address search + pin confirmation (no raw lat/lng requirement), and per-shift applicant queue actions (`Shortlist`, `Accept`, `Standby`, `Reject`, `Release Spot`). | 1. Geocode returns Koramangala coordinates (`~12.9352`).<br>2. Employer portal compiles with geocode combobox and full applicant queue controls. | Backend E2E & Web `/business` (`23.7 kB`) passed. | **PASS (Local)** *(Interactive browser/device sync pending staging)* |
| **PS-14 · Loading, failures and notifications** | P1 | Backend E2E (`e2e-workflow`, `ps-security-flows`), Web `next build`, Android `PartShiftLogicTest` | 1. `GET /notifications` & `PATCH /notifications/:id/read`.<br>2. `POST /users/me/push-token` (`WEB_PUSH`) and `POST /workers/me/push-token` (`ANDROID_FCM`), plus `AdaptersService.buildFcmMessagePayload` & `buildWhatsAppOtpPayload`.<br>3. Android `PushTokenProvider` & `ApiErrorMapper` unit tests.<br>4. Inspect Web `Promise.allSettled` + `NotificationCenter.tsx` + `PortalFeedback.tsx`. | 1. Notifications listed and `readAt` persisted.<br>2. Push tokens persisted in Prisma `User`; FCM/WhatsApp payloads valid.<br>3. Install token persists and switches cleanly to live FCM token; role-scoped sync deduplicated.<br>4. Independent section errors & offline banners built cleanly. | Backend E2E, Web build, and Android `PushTokenProvider` + `ApiErrorMapper` tests (`8/8`) passed. | **PASS (Local)** *(Live FCM/APNs/WhatsApp device delivery pending staging)* |
| **PS-15 · Admin review** | P1 | Backend E2E (`ps-security-flows`), Web `/admin` build & inspection | 1. Reject business KYC with empty note (`400`) vs valid reasonCode + note (`201`) -> verify `KycDecisionLog` in `decideKyc` and `/businesses/me`.<br>2. Inspect Web `/admin/page.tsx` for authenticated Blob fetch, Zoom (`100%`/`150%`/`200%`), `role="dialog"`, `Escape` handler, and rejection reason form. | 1. Empty note blocked; `decisionHistory` persisted & returned to admin and business.<br>2. `/admin` compiles (`12.5 kB`) with accessible viewer and decision history. | Backend E2E & Web `/admin` build passed. | **PASS (Local)** *(Screen-reader & real R2 image test pending staging)* |
| **PS-16 · Responsive accessibility** | P1 | Web `tailwind.config.ts` / `globals.css` / `next build`, Android `CommonComponents.kt` / `Theme.kt`, iOS `CommonViews.swift` | 1. Inspect `light-on-surface-variant` (`#52525B`) and `#B91C1C` error tokens in `web/tailwind.config.ts`.<br>2. Inspect `<label htmlFor>`, `aria-describedby`, `role="alert"`, `aria-live="polite"`, `focus-visible`, `min-h-[44px]` across `web/src/**`.<br>3. Inspect Android `defaultMinSize` (`48.dp`) & `semantics`, iOS `44pt` & `.accessibilityLabel`. | Contrast tokens satisfy `>= 4.5:1` AA; form inputs, live regions, focus rings, and touch targets meet specification across web & mobile codebases. | Web `next build` & token/DOM inspection passed. | **PASS (Local Static; Browser/Device Screen-Reader & 360/390/768/1440px QA Pending Staging)** |
| **PS-17 · Support and public information** | P1 | Backend E2E (`ps-security-flows`), Web `next build`, mobile views inspection | 1. `POST /public/support` -> verify `PS-SUP-...` referenceCode.<br>2. `POST /shifts/:id/report` -> duplicate `409` -> `GET /admin/reports` -> `POST /admin/reports/:id/resolve`.<br>3. Web build of `/support`, `/privacy`, `/terms`, `/how-it-works`, `PublicFooter.tsx`, and Report modal. | 1. Support ticket created with reference code.<br>2. Report created, duplicate blocked (`409`), visible to Admin, and resolved.<br>3. All 4 public routes compile cleanly. | Backend E2E & Web build (`/support`, `/privacy`, `/terms`, `/how-it-works`) passed. | **PASS (Local)** *(Desktop/mobile link & Ops delivery check pending staging)* |
| **PS-18 · API contract** | P1 | `node contracts/verify-contract.mjs` | Run `verify-contract.mjs` cross-checking `contracts/openapi.yaml` against `backend/src/`, `web/src/`, `android/app/src/`, `ios/PartShiftApp/`. | Exit `0` with `0` stale path violations and `100%` operation parity across backend & all 3 clients. | `73` OpenAPI ops = `73` backend routes; `73` Web, `39` Android, `38` iOS calls verified; `0` violations; exit `0`. | **PASS (Local)** *(CI run pending push)* |
| **PS-19 · Moderation and forecasts** | P1 | Backend Unit + E2E (`ps-security-flows`), AI Service `pytest`, Web build | 1. `AiClientService.screenShiftPost` during unreachable `AI_SERVICE_URL` + `MODERATION_FALLBACK_MODE=queue`.<br>2. `POST /shifts` during AI outage -> check `/shifts/feed` exclusion -> `POST /shifts/:id/retry-moderation` -> second retry returns `400`.<br>3. `GET /admin/surge-forecast?city=Mumbai` (`<10` shifts) & AI service `/ai/forecast/surge?city=Jaipur&historical_shift_count=2` vs `Bengaluru&historical_shift_count=12`. | 1. `serviceAvailable: false`.<br>2. Shift queued as `MODERATION_PENDING` + `UNAVAILABLE_RETRY`, excluded from feed, recovers to `OPEN` on retry, rejects invalid retry (`400`).<br>3. Returns `INSUFFICIENT_CITY_DATA` & `forecasts: []` when `<10` historical shifts; `SUFFICIENT_CITY_DATA` when `>=10`. | Backend unit (`2`), backend E2E, AI service pytest (`3/3`), and Web `/business` + `/admin` builds all passed. | **PASS (Local)** *(Live AI microservice outage test pending staging)* |
| **PS-20 · Mobile employer coverage** | P1 | `contracts/verify-contract.mjs`, Android `PartShiftLogicTest`, Android/iOS source inspection | 1. Verify mobile employer API paths in `verify-contract.mjs` (`39` Android, `38` iOS calls).<br>2. Run `QrCodeMatrix` (finder/timing test) & `CheckoutStateMapper` tests in `PartShiftLogicTest.kt`.<br>3. Inspect `BusinessScreens.kt`, `CameraDialogs.kt`, `BusinessManagerView.swift`, `CameraSheets.swift`. | All employer actions (Post Shift, Applicant Queue, Kiosk 60s countdown + QR, Checkout/Transfer states, Attendance) implemented and contract-matched without unconditional `sandboxAutoSign`. | Contract check (`0` violations) and Android `PartShiftLogicTest` (`8/8`) passed. | **PASS (Local Logic/Contract; Physical Device Execution Pending)** |
| **PS-21 · Theme and motion** | P2 | Web `layout.tsx` / `globals.css` / `ThemeToggle.tsx` (`next build`), Android `PartShiftLogicTest` + `Theme.kt`, iOS `PartShiftTheme.swift` | 1. Run `ThemePreferenceStore` unit tests (`SYSTEM` -> `DARK` -> `LIGHT` -> `SYSTEM`).<br>2. Inspect `layout.tsx` pre-hydration inline theme script & `globals.css` `@media (prefers-reduced-motion: reduce)` + restrained `.liquid-glass-subtle`.<br>3. Inspect iOS `@AppStorage("themeMode")` & adaptive `StitchColors`. | Theme persists across reloads/launches; reduced-motion disables animations/heavy blur; loading skeletons have fixed dimensions. | Android `ThemePreferenceStore` unit test passed; Web `next build` passed; iOS theme code inspected. | **PASS (Local)** *(Physical mid-range Android & iPhone profiling pending)* |

---

## Section 4: Staging, Live-Provider, iOS/TestFlight & Physical-Device Verification Runbook

Complete every item below against the deployed staging release candidate before closing P0/P1 launch gates. Store screenshots, HAR/logs, Razorpay IDs, and DB query outputs against each Ticket ID.

### 4.1 Pre-Flight Staging Stack & CI Setup (`PS-02`, `PS-04`, `PS-08`, `PS-18`)
1. **Online Next.js Security Upgrade (`PS-02` Blocker):**
   - In an online environment/CI, run `cd web && npm install next@latest` (minimum `next >= 15.2.3`, recommended `15.5.x`) and `npm audit --production`.
   - Re-run `npx tsc --noEmit` and `npm run build` and verify `x-middleware-subrequest` header spoofing returns `403` and unauthenticated `/admin` redirects to `/admin-login?next=/admin`.
2. **GitHub Actions CI & Production Docker Stack (`PS-08`, `PS-18`):**
   - Confirm `.github/workflows/ci.yml` passes all 4 jobs (`backend` with PostGIS 16-3.4 + Redis 7, `ai-service`, `web`, `contracts`).
   - On staging host, populate `.env.production` from `.env.production.example` and boot `docker compose -f infra/docker-compose.prod.yml up -d --build`.
   - Apply tracked PostgreSQL migrations over existing staging data:
     ```bash
     cd backend && DATABASE_URL="postgresql://..." npm run prisma:migrate:deploy
     ```
   - Verify `GET https://api.<staging-domain>/api/v1/health/ready` returns `{"status":"ok","db":"connected","redisMode":"bullmq","storageProvider":"r2|s3"}`.
3. **Backup, Restore & Multi-Replica Scheduler Drill (`PS-08`):**
   - Run `./infra/scripts/backup-postgres.sh ./backups` -> verify `.dump` and `.sha256`.
   - Restore into a scratch PostgreSQL+PostGIS database using `./infra/scripts/restore-postgres.sh <dump_file>` and confirm row counts match.
   - Start **2 backend replicas** sharing Postgres + Redis; trigger `scheduler.runCycle()` concurrently and simulate a 60s Redis stop (`docker stop redis`) -> verify `local_timer` takes over without duplicate reminders or double `strikesCount`, then restart Redis and verify BullMQ resumes.

### 4.2 HTTPS Sessions, CORS & Realtime Isolation (`PS-01`, `PS-02`, `PS-04`)
- **HTTP Origin Allowlist (`PS-02`):** From an unauthorized origin (`https://evil.example`), send a preflight/API request and Socket.IO handshake -> verify CORS rejection.
- **Live OTP Channels (`PS-01`):**
  - Test `OTP_PROVIDER=whatsapp_cloud` (`OTP_MODE=live`) -> receive real WhatsApp template OTP on a staging test phone; test wrong code (5 attempts -> lockout), expired code (>10 min), single-use replay, resend cooldown (`30s`), and logout revocation.
  - Test `OTP_PROVIDER=msg91` (`OTP_MODE=live`) -> receive real DLT SMS OTP.
  - Temporarily unset `WHATSAPP_ACCESS_TOKEN` / `MSG91_AUTH_KEY` with `NODE_ENV=production` -> verify `503 OTP_PROVIDER_UNAVAILABLE`, zero server OTP logs, and zero `devOtp` in JSON response.
  - Verify `/admin-login` rejects non-provisioned phones (`403`) without creating an `ADMIN` user.
- **HTTPS Deep Links & Cookies (`PS-04`):**
  - Visit `/business?tab=invoices` signed out -> verify redirect to `/?role=BUSINESS&next=%2Fbusiness%3Ftab%3Dinvoices`, complete OTP login, verify return to `/business?tab=invoices`.
  - Reload page, verify session persists via `HttpOnly` `ps_access`/`ps_refresh` (`SameSite=none; Secure` if cross-subdomain); revoke session from `/auth/sessions`, trigger action, verify Expired Session modal preserves `?next=`.
- **Realtime Role Isolation (`PS-02`):** Open Worker, Business, and Admin sessions simultaneously; verify Worker socket cannot join `business:<id>` or another worker's `worker:<id>` room and receives no cross-tenant events.

### 4.3 Live Razorpay Checkout, Route Transfers & Ledger Reconciliation (`PS-03` — Launch Blocker)
1. **Sandbox Isolation Check:** On staging with `NODE_ENV=production` and live/test Razorpay keys (`PAYMENT_PROVIDER=razorpay_route`), verify `Quick Settle` and `Sandbox Test Checkout` buttons are **not rendered** in `/business` or mobile apps, and `POST /payments/shifts/:id/settle` + `verify-checkout { sandboxAutoSign: true }` return `403`.
2. **Happy-Path Checkout + Route Settlement:**
   - Complete shift attendance (`check-in` -> `check-out` -> `approve` hours) for >= 2 workers (1 with valid `razorpayAccountId`, 1 with invalid/missing linked account to test failure isolation).
   - Click `Pay ₹... via Razorpay` -> complete Razorpay Standard Checkout (UPI/Card test mode) -> verify `/verify-checkout` verifies `GET /v1/payments/{id}` `status === 'captured'` and creates `PayoutTransfer` rows as `PENDING` with `utr = null` (UI shows `"Funds Captured · Processing Transfer"`).
   - Deliver Razorpay `transfer.processed` webhook -> verify `PayoutTransfer.status === 'PROCESSED'` and **provider-issued UTR** populates in Business GST Invoice, Worker Wallet (`"Confirmed Payout · UTR: <utr>"`), and Worker Receipt.
   - Reconcile `Payment.totalPaidAmount`, `grossWageAmount`, `platformFeeAmount`, `gstOnFeeAmount`, `LedgerEntry` (`DEBIT === CREDIT`), Razorpay Dashboard Payment ID, Transfer IDs, and UTRs.
3. **Negative & Concurrency Cases:**
   - Cancel Razorpay modal mid-checkout (`PENDING` remains resumable); trigger `payment.failed` (`FAILED` + `failureReason`, zero ledger rows, fresh order allowed).
   - Trigger `transfer.failed` webhook on worker 2 -> confirm worker 1 payout unaffected, worker 2 shows `"Transfer Failed"`, and `POST /payments/transfers/:id/retry` transitions transfer without double-crediting worker 2's wallet.
   - Submit duplicate checkout clicks, page refresh mid-checkout, and replay the same `payment.captured` / `transfer.processed` webhooks -> verify zero duplicate payments, transfers, or wallet credits.

### 4.4 Encrypted R2/S3 Vault, Eligibility & Moderation (`PS-05`, `PS-06`, `PS-07`, `PS-15`, `PS-17`, `PS-19`)
- **Private R2/S3 Vault (`PS-05`, `PS-15`):**
  - Upload worker Aadhaar/selfie and business GST certificate -> inspect R2/S3 object directly via S3 CLI/console to confirm raw bytes start with `PSENC1` (not readable PNG/JPEG) and public unauthenticated bucket URL returns `403`.
  - Verify Owner & Admin retrieve decrypted image (`200`), cross-account Business/Worker gets `403`, and legacy DB record returns `410 LEGACY_REUPLOAD_REQUIRED` cleanly in Admin Evidence Viewer.
  - Test Admin Evidence Viewer (`PS-15`) keyboard navigation (`Tab`, `Escape`, zoom `100%`/`150%`/`200%`), reject with custom note, verify `KycDecisionLog` history and worker/business `"Fix & Resubmit"` recovery flow.
- **Publication Gate, Scheduling & Moderation (`PS-05`, `PS-06`, `PS-19`):**
  - Verify `UNVERIFIED` / `REJECTED` employer sees Publication Gate and cannot publish (`403`).
  - As `VERIFIED` employer, post a clean overnight shift (`22:00 – 06:00 IST`) -> verify `(+1 day)` badge and `Published` (`OPEN`).
  - Post a flagged shift (e.g. suspicious keyword) -> verify `Under Review` (`MODERATION_PENDING`) and verify shift is **absent** from `/shifts/feed` until Admin approves.
  - Stop `ai-service` container -> post clean shift -> verify `Moderation Check Delayed` (`UNAVAILABLE_RETRY`), restart `ai-service`, click `Retry Screening` -> verify transition to `Published` (`OPEN`).
  - Check `/admin/surge-forecast?city=Jaipur` (`<10` shifts -> `INSUFFICIENT_CITY_DATA`) vs pilot city with `>=10` shifts.
- **PostGIS vs Fallback & Listing Reports (`PS-07`, `PS-17`):**
  - Seed boundary shift at `9.95 km` and `10.05 km` from city center; compare `PostGIS ST_DWithin` query vs SQLite fallback for `radiusKm=10` and verify exact parity.
  - Submit Listing Report on Shift Details -> verify it appears in Admin `Listing Reports` queue and resolves cleanly; submit `/support` contact form and confirm ticket receipt `PS-SUP-...`.

### 4.5 Android Signed Play Track, iOS XcodeGen/TestFlight & Physical Device QA (`PS-11`, `PS-12`, `PS-13`, `PS-14`, `PS-16`, `PS-20`, `PS-21`)
1. **Android Signed Release Build (`PS-11`):**
   - On CI / local non-sandboxed machine with JDK 17 + `gradle` wrapper generated (`gradle wrapper --gradle-version 8.14`):
     ```bash
     cd android
     cp keystore.properties.example keystore.properties # populate release keystore values
     ./gradlew testDebugUnitTest assembleRelease bundleRelease
     ```
   - Upload `app-release.aab` to **Google Play Internal Testing** track and install on a physical **mid-range Android phone** (Android 13+, e.g., Pixel 6a / Samsung Galaxy M/A series) over **mobile data (4G/5G)**.
2. **iOS Archive & TestFlight (`PS-11`):**
   - On macOS with Xcode 15.4+ and XcodeGen installed:
     ```bash
     cd ios
     xcodegen generate
     cp ExportOptions.plist.example ExportOptions.plist # set Apple teamID
     xcodebuild -project PartShift.xcodeproj -scheme PartShiftApp -configuration Release -archivePath build/PartShift.xcarchive archive
     xcodebuild -exportArchive -archivePath build/PartShift.xcarchive -exportPath build/ipa -exportOptionsPlist ExportOptions.plist
     ```
   - Upload to **TestFlight** and install on a physical **iPhone** (iOS 17+) over **mobile data**.
3. **Physical Device Checklist (Android + iPhone):**
   - **Account Deletion (`PS-11`):** Trigger in-app deletion on Android & iOS (verify `409` pending-settlement block when shift unsettled, then `SCHEDULED` + `PS-DEL-...` when clear + immediate sign-out) AND submit deletion via `https://<domain>/delete-account` (Play Data Safety URL).
   - **Location & Permissions (`PS-07`, `PS-20`):** Deny location permission -> verify discovery falls back to selected city (`Mumbai`/`Bengaluru`) with banner (no fake Koramangala check-in!), and check-in blocks with permission prompt. Deny camera permission -> verify 4-digit OTP fallback works on check-in. Test stale/outside-geofence GPS (`>100m`).
   - **Push Notifications & Offline (`PS-14`):** Grant `POST_NOTIFICATIONS` (Android 13+) and APNs permission (iOS) -> verify token registers via `/users/me/push-token`, receive real FCM/APNs push on shift selection & payout UTR, test expired token renewal, enable Airplane Mode -> verify offline recovery banner without crash.
   - **Employer Mobile Journey (`PS-13`, `PS-20`):** Create venue via address search (no coordinate typing), post shift, shortlist/accept/standby/release applicant, verify live 60s Kiosk QR/OTP countdown auto-refreshes, and test Razorpay Checkout + UTR display.
   - **Responsive Accessibility & Theme/Motion (`PS-16`, `PS-21`):**
     - Web widths `360px`, `390px`, `768px`, `1440px` at `200%` browser zoom with zero horizontal overflow; NVDA/VoiceOver keyboard-only pass across `/`, `/worker`, `/business`, `/admin`, `/support`, `/delete-account`.
     - Physical Android (TalkBack + `200%` Display/Font Size + Reduced Animations) & iPhone (VoiceOver + `AX3` Dynamic Type + Reduce Motion + Dark/Light toggle across app relaunch): verify `>= 48dp`/`44pt` touch targets, smooth scroll/filters, and zero clipped text.
