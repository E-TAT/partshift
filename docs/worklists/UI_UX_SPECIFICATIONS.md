# PartShift UI/UX Specifications (`PS-01` – `PS-21`)

**Role:** Senior UI/UX Designer  
**Sources of Truth:**
- `ORIGINAL_REQUEST.md`
- `SPEC.md` (Sections 1, 2.3, 2.4)
- `c:\Users\edwin\OneDrive\Desktop\PS\PARTSHIFT_Role_Based_Fix_Worklists.md`
- `docs/design/stitch_partshift/partshift_design_system.md` (Obsidian Green)
- `docs/design/stitch_partshift/partshift_screen_inventory_checklist.md`

---

## 1. Ticket Index & Coverage (`PS-01` – `PS-21`)

| Ticket | Gate | Title | UI/UX Scope | Primary Surfaces & Canonical Routes |
|---|---|---|---|---|
| `PS-01` | P0 Web | Auth | Design worklist | Web `/`, `/admin-login`; Android `PartShiftApp.kt`; iOS `AuthView.swift` |
| `PS-02` | P0 Web | Platform access | Design worklist | Web `/worker`, `/business`, `/admin`, middleware redirects; Android/iOS session recovery |
| `PS-03` | P0 Web | Fix the existing payment flow | Design worklist | Web `/business`, `/worker`; Android/iOS checkout, GST receipt, worker wallet |
| `PS-04` | P0 Web | Deployment URLs and sessions | Design worklist | Web `/`, `/admin-login`, `?next=` & `?expired=1` recovery; Android/iOS auth return |
| `PS-05` | P0 Web | Trust and verification | Design worklist | Web `/worker`, `/business`, `/admin`; Android/iOS KYC upload, review & publish gate |
| `PS-06` | P0 Web | Shift scheduling | Design worklist | Web `/business`; Android/iOS shift posting, review summary, timezone formatting |
| `PS-07` | P0 Web | Discovery location | Design worklist | Web `/worker`; Android `LocationHelper.kt`; iOS `LocationManager.swift` + `WorkerTabsView.swift` |
| `PS-08` | P0 Web | Production data and CI | **No UI/UX worklist deliverables (`—`)** | Platform / Backend / CI only |
| `PS-09` | P0 Web | Applications and capacity | Design worklist | Web `/worker`, `/business`; Android/iOS shift cards, details, applicant queue |
| `PS-10` | P0 Web | Public homepage | Design worklist | Web `/` (unauthenticated public view, mobile & desktop) |
| `PS-11` | P0 Mobile | Store and account readiness | Design worklist | Web `/delete-account`, `/worker`, `/business`; Android/iOS Profile & Business Settings |
| `PS-12` | P1 | Student journeys | Design worklist | Web `/worker`; Android `PartShiftApp.kt`; iOS `WorkerTabsView.swift` |
| `PS-13` | P1 | Employer venues and applicants | Design worklist | Web `/business`; Android/iOS Business Manager |
| `PS-14` | P1 | Loading, failures and notifications | Design worklist | Web `/worker`, `/business`, `/admin`; Android/iOS notification center & section isolation |
| `PS-15` | P1 | Admin review | Design worklist | Web `/admin` (KYC Queue, Evidence Viewer Modal, Flagged Shifts, Reports) |
| `PS-16` | P1 | Responsive accessibility | Design worklist | Web `/**`, Android Compose, iOS SwiftUI |
| `PS-17` | P1 | Support and public information | Design worklist | Web `/support`, `/privacy`, `/terms`, `/how-it-works`, footer & contextual help; Android/iOS Report Listing & Help links |
| `PS-18` | P1 | API contract | **No UI/UX worklist deliverables (`—`)** | `contracts/openapi.yaml` & `contracts/verify-contract.mjs` only |
| `PS-19` | P1 | Moderation and forecasts | Design worklist | Web `/business`, `/admin`; Android/iOS employer shift status & admin forecast card |
| `PS-20` | P1 | Mobile employer coverage | Design worklist | Android `PartShiftApp.kt` & `CameraDialogs.kt`; iOS `BusinessManagerView.swift` & `WorkerTabsView.swift` |
| `PS-21` | P2 | Theme and motion | Design worklist | Web `layout.tsx`, `globals.css`, `ThemeToggle`; Android `Theme.kt`; iOS `PartShiftTheme.swift` |

---

## 2. Global Design System, Responsive, Accessibility & Theme Baseline

All ticket specifications below inherit and enforce these shared Obsidian Green tokens and standards.

### 2.1 Color & Contrast Tokens (WCAG 2.1 AA Verified)

| Semantic Token | Light Mode Hex | Dark Mode Hex | Usage & Minimum Contrast |
|---|---|---|---|
| `background` | `#F7F8FA` | `#101112` | Page canvas |
| `surface` | `#FFFFFF` | `#1B1D1F` | Primary cards, sidebars, sheets |
| `surface-elevated` | `#F0F1F3` | `#292C30` | Nested containers, table headers, chips |
| `on-surface` / `on-background` | `#18181B` | `#F5F5F5` | Primary headings & body (`> 14:1` contrast) |
| `on-surface-variant` | **`#52525B`** *(updated from `#71717A`)* | `#A1A1AA` | Secondary labels, helper text (`#52525B` achieves `6.57:1` on `#F7F8FA`, `7.02:1` on `#FFFFFF`; `#A1A1AA` achieves `7.3:1` on `#1B1D1F`) |
| `outline` | `#E4E4E7` | `#303236` | 1px hairline card & input borders |
| `primary` | `#16804D` | `#35B87F` | Primary CTAs, active nav, Verified badges, settled payouts |
| `on-primary` | `#FFFFFF` | `#101112` | Button text on `primary` (`5.02:1` light, `7.9:1` dark) |
| `primary-container` / `on-primary-container` | `#C1FFD3` / `#00210F` | `#003822` / `#7EFABB` | Active status pills, verification highlights |
| `success-container` / `on-success-container` | `#C5FFC9` / `#002109` | `#003915` / `#6BFF8F` | Confirmed payout, Approved, Published |
| `warning-container` / `on-warning-container` | `#FFDDB8` / `#2A1700` | `#472A00` / `#FFDDB8` | Under Review, Standby, Processing Transfer |
| `error-container` / `on-error-container` | `#FFDAD7` / `#410004` | `#68000A` / `#FFDAD7` | Validation errors, Rejected KYC, Failed Transfer |
| `error-text` (inline on `#FFFFFF`/`#F7F8FA`) | **`#B91C1C`** / `#991B1B` | `#FCA5A5` | Inline form errors (`>= 4.5:1` contrast; never `#EF4444` text on `#F7F8FA`) |

### 2.2 Typography & Numeric Formatting
- **Primary Typeface:** `Plus Jakarta Sans` (`400` Regular, `500` Medium, `600` SemiBold, `700` Bold, `800` ExtraBold).
- **Monospace Typeface:** `JetBrains Mono` (`500`) strictly for 4-digit check-in OTPs, 6-digit auth OTP inputs, GSTINs, UTRs, and reference codes (`PS-DEL-...`, `PS-SUP-...`).
- **Tabular Figures:** Apply `font-variant-numeric: tabular-nums` (`.tabular-nums`) to all `₹` amounts, distances (`km`/`m`), countdown timers, shift time ranges, and capacity counts (`X of Y`).
- **Voice & Format:** Sentence case headings; `₹` with Indian comma grouping (`₹1,250`, `₹18,443.40`); 12-hour time ranges (`2:00 PM – 10:00 PM IST`) formatted in `shift.timezone`.

### 2.3 Responsive Breakpoints (`360px`, `390px`, `768px`, `1440px`)

| Breakpoint | Layout Grid | Navigation Pattern | Form & Action Stacking |
|---|---|---|---|
| `360px` (Small Android) | Single column, `12px`–`16px` horizontal padding, `0px` horizontal page overflow | Bottom bar (max 5 items) or collapsible drawer/pill-wrap on Web | All form fields & dual CTAs stack vertically (`w-full`, `min-h-[44px]`/`48.dp`); button labels wrap cleanly if 200% scaled |
| `390px` (Standard Mobile) | Single column, `16px` horizontal padding, `12px`–`16px` card gaps | Mobile bottom nav (`Shifts`, `Applications`, `Wallet`, `Profile`) or compact top bar + sheet | Primary CTA full-width above fold; secondary actions stacked below or in overflow sheet |
| `768px` (Tablet / Small Laptop) | 2-column card grid (`grid-cols-2`, `16px` gap), `24px` padding | Horizontal wrap-safe tab strip (`flex-wrap gap-2`) or collapsible rail | 2-column form rows (`date` + `timezone`, `start` + `end`), side-by-side Confirm/Cancel buttons |
| `1440px` (Desktop Web) | Persistent `240px` left sidebar (`bg-light-surface`) + `max-w-[1280px]` workspace (`24px` padding, `24px` gutters) | Persistent sidebar + sticky header (`h-16`) with Notifications & Theme toggle | Multi-column workspace (e.g., 8-col list + 4-col sticky summary/drawer) |

### 2.4 Global Accessibility & Theme/Motion Contract
- **Form Semantics:** Every Web input/select/textarea uses explicit `<label htmlFor="...">` and `aria-describedby` linking hint + error `<p id="..." role="alert">`. Android uses `semantics { contentDescription = ...; heading() }` and `imePadding()`. iOS uses `.accessibilityLabel(...)`, `.accessibilityHint(...)`, and `.accessibilityAddTraits(.isHeader)`.
- **Live Regions:** Global toast/status banners use `aria-live="polite"` (`role="status"`); destructive/blocking errors use `role="alert"`.
- **Keyboard & Focus:** Visible focus ring (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary focus-visible:ring-offset-2`). All dialogs/modals implement `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` key dismissal, Tab focus containment, and focus restoration to the triggering button on close.
- **Touch Targets & Text Scaling:** Minimum `44px × 44px` on Web, `48.dp × 48.dp` on Android (`Modifier.defaultMinSize(minHeight = 48.dp)`), `44pt × 44pt` on iOS. At `200%` text scaling (browser zoom / OS Large Font / Dynamic Type), cards and buttons grow vertically (`min-h`, never fixed `h-10` or `lineLimit(1)` on wrapped actions) with zero clipped text.
- **Theme Persistence & Reduced Motion:** Theme (`system` | `light` | `dark`) persists across reloads (`localStorage['partshift-theme']` applied pre-hydration in `layout.tsx`, Android `SharedPreferences`, iOS `@AppStorage("themeMode")`). Under `prefers-reduced-motion: reduce` / `accessibilityReduceMotion`, transitions/animations are disabled (`0ms`), `.liquid-glass-subtle` falls back to solid translucent surface without heavy blur, and skeletons render static muted fills without shimmer.

---

## 3. Detailed Ticket Specifications

---

### `PS-01` · P0 Web · Auth

#### 1. Annotated User Flow
- **Web Worker / Business Sign-In (`/`):**
  1. User lands on `/` or arrives via role CTA (`/?role=WORKER` or `/?role=BUSINESS`) or redirect (`/?role=WORKER&next=/worker&expired=1`).
  2. Sign-in card defaults to the requested role tab (`Worker` or `Employer`) — **no public `Admin Ops` signup tab on `/`**.
  3. Step 1 (Phone Entry): User enters 10-digit Indian mobile number (`+91` prefix locked) and clicks **`Send OTP`**.
     - *Backend validation before dispatch:* Checks role conflict (`403`) or resend cooldown (`429` with `retryAfterSeconds`) or live provider unavailability (`503 OTP_PROVIDER_UNAVAILABLE`).
  4. Step 2 (OTP Verification): Card transitions to OTP verification showing:
     - Active delivery channel badge (`WhatsApp` or `SMS` from response `channel`).
     - Masked destination (`+91 ••••• •0001` from `maskedDestination`).
     - **`Edit number`** link button returning to Step 1 with phone preserved.
     - 6-digit OTP input (`inputMode="numeric"`, `autoComplete="one-time-code"`), **`Resend OTP in 30s`** countdown -> becomes clickable **`Resend OTP`** when `resendAfterSeconds === 0`.
     - Helper link: **`Need help signing in?`** -> `/support#auth-help`.
     - *Demo gating:* Quick Demo / `123456` hint appears **only** when `NEXT_PUBLIC_DEMO_MODE === 'true'` and `channel` is sandbox; strictly hidden in production.
  5. User taps **`Verify & Continue`** -> `POST /auth/verify-otp` -> sets `ps_access`/`ps_refresh` cookies and routes to validated `?next=` path or `/worker` / `/business`.
- **Web Admin Sign-In (`/admin-login`):**
  1. Authorized operations staff visit `/admin-login` (or are redirected from `/admin`).
  2. Header explicitly displays **`Admin Operations Sign-In`** and notice: `"Restricted to provisioned PartShift administrators."`
  3. Step 1 -> Step 2 follows the exact OTP channel, masked destination, cooldown, and lockout rules; unauthorized phones receive `403` before or at verification without creating an `ADMIN` account.
- **Android (`PartShiftApp.kt`) & iOS (`AuthView.swift`):**
  1. Same 2-step flow (`Role Selector [Worker | Business]` -> `Phone Entry` -> `OTP Verify` with channel indicator, masked phone, `Edit number`, `Resend OTP` countdown, and `Help` link).
  2. Sandbox prefill (`123456`) gated behind `#if DEBUG` / `BuildConfig.DEBUG` and explicit sandbox flag; absent in release builds.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Primary button (`Send OTP` / `Verify & Continue`) shows inline spinner + `Sending OTP…` / `Verifying…`, `disabled=true` (`aria-busy="true"`) to block double-submit. Phone input locked during dispatch. |
| **Empty / Insufficient Data** | Initial Step 1 state: empty numeric input with `+91` prefix, helper `"We'll send a 6-digit verification code via WhatsApp or SMS."`, primary CTA disabled or validates `10 digits` inline on submit. |
| **Success / Confirmed** | Step 1 -> Step 2 banner (`aria-live="polite"`): `"Code sent via <WhatsApp/SMS> to +91 ••••• •0001. Expires in 10 minutes."` Step 2 -> authenticated redirect with `"Signed in. Opening your workspace…"`. |
| **Error / Outage / Recovery** | **Wrong OTP:** Inline `role="alert"` error showing remaining attempts (`"Incorrect code. 4 attempts remaining."`). **5 Failed Attempts:** OTP invalidated + `"Too many incorrect attempts. Request a new OTP to continue."` + `Request New OTP` CTA. **Expired OTP:** `"This code has expired. Request a new code."` **Role Conflict (`403`):** `"This number is registered as a <Role>. Switch to the <Role> sign-in tab to continue."` (with 1-click switch button). **Provider Unavailable (`503`):** Banner `"OTP delivery is temporarily unavailable. Please wait a moment and retry, or contact support."` + `Retry` button + `/support` link. **Rate Limited (`429`):** `"Please wait <N>s before requesting another code."` |
| **Offline** | Top inline alert: `"You appear to be offline. Connect to the internet to request or verify an OTP."` Primary CTA disabled until `online` event or manual retry. |
| **Permission Denied** | On `/admin-login` for non-provisioned phone (`403`): `"This phone number is not authorized for Admin Operations access. Use the Worker or Business portal instead."` + link back to `/`. |
| **Disabled / Gated** | `Resend OTP` disabled while cooldown timer > 0 (`aria-disabled="true"` with visible countdown `Resend OTP (24s)`). Sandbox quick-demo controls completely unrendered in production. |

#### 3. Exact User-Facing Copy
- Channel + Masked Destination: `"Enter the 6-digit code sent via {WhatsApp | SMS} to +91 ••••• •{last4}."`
- Actions: `"Send OTP"`, `"Verify & Continue"`, `"Edit number"`, `"Resend OTP"`, `"Resend OTP in {N}s"`, `"Need help signing in?"`
- Wrong OTP: `"Incorrect verification code. {remaining} attempts remaining."`
- Lockout: `"Verification code locked after 5 failed attempts. Request a new code to try again."`
- Expired OTP: `"This verification code has expired. Request a new code."`
- Provider Unavailable (`503`): `"We couldn't deliver your verification code right now because the messaging provider is unavailable. Try again shortly or visit Support."`
- Admin Restriction (`/admin-login`): `"Admin access is restricted to provisioned accounts. Self-registration is disabled."`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Full-width auth card (`p-4`), role tabs stack or sit in 2 equal-width `min-h-[44px]` segmented buttons (`Worker` / `Business`), OTP input centered with `text-center font-mono tracking-[0.35em]`, `Edit number` and `Resend OTP` placed on a wrapping row (`flex-wrap justify-between gap-2`) so neither clips at 200% font scale.
- **`768px`:** Centered card (`max-w-[440px] mx-auto`) with `24px` padding.
- **`1440px`:** Two-column hero + auth card on `/` (`7fr` value proposition / `5fr` auth card); `/admin-login` centered single card (`max-w-[440px]`).

#### 5. Accessibility & Theme/Motion Specifications
- `<label htmlFor="auth-phone">Mobile number</label>` and `<label htmlFor="auth-otp">6-digit verification code</label>` with `aria-describedby="auth-phone-hint auth-phone-error"`.
- Countdown updates do **not** spam `aria-live="assertive"`; announce only on initial send (`aria-live="polite"`) and on resend availability (`"You can now resend the code"`).
- Dark mode (mobile default `#101112` / `#1B1D1F`) and Light mode (web default `#F7F8FA` / `#FFFFFF`) preserve `>= 7:1` contrast on masked phone and helper text (`#52525B` light / `#A1A1AA` dark).
- Touch targets `>= 44px` (Web/iOS) / `48.dp` (Android) for role tabs, `Edit number`, `Resend OTP`, and `Verify & Continue`.

---

### `PS-02` · P0 Web · Platform access

#### 1. Annotated User Flow
- **Web Protected Route Entry (`/worker`, `/business`, `/admin`):**
  1. Edge middleware checks cookie presence + strips spoofed `x-middleware-subrequest`; missing cookies redirect cleanly:
     - `/admin/*` -> `/admin-login?next=/admin...`
     - `/worker/*` -> `/?role=WORKER&next=/worker...`
     - `/business/*` -> `/?role=BUSINESS&next=/business...`
  2. Client `AuthGuard` calls `GET /auth/me` before rendering private portal data (never relying solely on middleware and never silently calling `router.push('/')` on non-401 errors).
  3. **Wrong Role (`200` with mismatched `user.role` or `403`):** Renders dedicated **Access Denied** card explaining signed-in role vs required portal, with primary CTA **`Go to my <UserRole> workspace`** and secondary **`Sign out & switch account`**.
  4. **Expired / Revoked Session (`401`):** Renders **Session Expired** banner/modal preserving current path in `?next=`, with **`Sign in again`** CTA routing to `/` or `/admin-login`.
  5. **Realtime Socket.IO Connection:** Displays subtle connection pill in workspace header (`Connected` / `Reconnecting…` / `Live updates paused`). Unauthorized room joins or socket auth expiry show reconnect prompt instead of silent failure.
- **Android & iOS:**
  1. On `401` from any authenticated API call, clear local tokens, pause background polling, and present an **Expired Session** sheet preserving current tab/shift context so re-auth returns the user to where they were.
  2. On `403` role mismatch, show **Access Denied** alert with option to return to their role's home or sign out.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Initial `/auth/me` verification shows neutral workspace shell skeleton (`bg-light-surface-elevated` / `dark-surface-elevated`) with zero private KPI flash before role confirmation. |
| **Empty / Insufficient Data** | N/A (access guard resolves to Authorized, Access Denied, Expired, or Error). |
| **Success / Confirmed** | Role verified -> portal mounts; realtime status pill shows subtle emerald dot (`Live updates active`, or hidden behind accessible status label to reduce header clutter). |
| **Error / Outage / Recovery** | **API `5xx` / Network Error on `/auth/me`:** Show `"Unable to verify your session right now."` + **`Retry`** button (does **not** log user out or bounce to `/`). **Socket Disconnect:** Amber status pill `"Reconnecting to live updates…"` -> if retries fail after 15s, `"Live updates paused — Refresh"` clickable button (`min-h-[44px]`). |
| **Offline** | Persistent top warning bar: `"You're offline. Live shift and payout updates will resume automatically when you reconnect."` |
| **Permission Denied** | **Wrong Role (`403` / role mismatch):** Full-screen centered card (not a silent redirect) with lock icon, current signed-in phone/role, and two clear actions: **`Open <AllowedPortal>`** (primary) and **`Sign out & switch account`** (secondary). |
| **Disabled / Gated** | Protected invoice/shift details return only role-scoped data (workers never see other applicants' PII or business invoices). |

#### 3. Exact User-Facing Copy
- **Access Denied:**
  - Heading: `"Access Denied"`
  - Body: `"You're signed in with a {CurrentRole} account (+91 ••••• •{last4}), which doesn't have access to the {RequestedPortal} portal."`
  - Primary CTA: `"Go to {CurrentRole} Portal"`
  - Secondary CTA: `"Sign out & switch account"`
- **Expired Session:**
  - Heading: `"Your session has expired"`
  - Body: `"For your security, please sign in again. We'll bring you right back to this page."`
  - Primary CTA: `"Sign in to continue"`
- **Realtime Reconnect:**
  - Reconnecting: `"Reconnecting live updates…"`
  - Disconnected / Manual Refresh: `"Live updates disconnected. Tap to reconnect"`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Access Denied & Expired Session cards fill width with `16px` margin; primary/secondary CTAs stack vertically (`w-full`, `gap-3`). Realtime status pill sits in a dedicated compact sub-header strip (`flex-wrap`) so it never squeezes the page title.
- **`768px` / `1440px`:** Access Denied / Session Expired centered in `max-w-[480px]` card; Realtime status pill sits inline right-aligned in the workspace header next to Notifications.

#### 5. Accessibility & Theme/Motion Specifications
- Access Denied & Session Expired headings receive programmatic focus (`tabIndex={-1}`, `.focus()`) on mount so screen readers announce the state change immediately.
- Realtime status transitions use `aria-live="polite"` (only on state change between `Connected`, `Reconnecting`, and `Disconnected`).
- Under `prefers-reduced-motion`, pulsing dot on `"Reconnecting…"` is static amber (`#F59E0B` container `#FFDDB8` / `#2A1700`).

---

### `PS-03` · P0 Web · Fix the existing payment flow *(P0 Website Blocker)*

#### 1. Annotated User Flow
- **Employer Checkout & Split Settlement (Web `/business`):**
  1. Employer navigates to **Billing & Settlements** on `/business`, selects a completed shift (`APPROVED` attendance), and reviews the itemized GST quote:
     - Worker Wages (`grossWageAmount`), Platform Fee (`platformFeeAmount`), GST 18% on Fee (`gstOnFeeAmount`), and **Total Payable (`₹X,XXX.XX`)**.
  2. Employer clicks **`Pay ₹X,XXX.XX via Razorpay`** (`idempotency-key` generated per checkout attempt, button disabled with spinner while creating order).
  3. Backend `POST /payments/shifts/:shiftId/checkout-order` returns `order` with `mode: 'live' | 'sandbox'`.
     - **If `order.mode === 'live'`:** Web opens **Razorpay Standard Checkout JS** (`checkout.js`). On Razorpay success callback, web calls `POST /payments/shifts/:shiftId/verify-checkout` with `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`.
     - **If `order.mode === 'sandbox'` AND `NEXT_PUBLIC_DEMO_MODE === 'true'`:** Shows an explicitly badged **`Sandbox Test Checkout`** dialog (never rendered in production).
     - **Quick Settle button:** Completely hidden when `NODE_ENV === 'production'` or `NEXT_PUBLIC_DEMO_MODE !== 'true'`.
  4. **Post-Payment Reconciliation (`GET /payments/shifts/:shiftId/status`):**
     - **Step A (`PENDING`):** `"Payment Pending"` while checkout is incomplete or cancelled.
     - **Step B (`FAILED`):** `"Payment Failed — Retry Checkout"` displaying `payment.failureReason` and a clean **`Retry Checkout`** button creating a new order.
     - **Step C (`SETTLED` + transfer `PENDING`):** `"Funds Captured · Processing Transfer"` — displays Payment ID (`pay_...`) and GST Receipt link, **explicitly hiding UTR** until Razorpay `transfer.processed` confirms it.
     - **Step D (`PayoutTransfer.status === 'FAILED'`):** Per-worker row shows `"Transfer Failed"` + `failureReason` + **`Retry Transfer`** (`POST /payments/transfers/:transferId/retry`) without blocking sibling workers' transfers or re-crediting ledger balances.
     - **Step E (`PayoutTransfer.status === 'PROCESSED'` + non-null `utr`):** Per-worker row and GST Receipt show **`Confirmed Payout · UTR: <utr>`** in `JetBrains Mono`.
- **Worker Wallet (Web `/worker`, Android `PartShiftApp.kt`, iOS `WorkerTabsView.swift`):**
  1. Wallet header splits balances clearly: **Settled Payouts (`₹X,XXX`)** vs **Processing / Pending Transfer (`₹X,XXX`)**.
  2. Each payout row renders one of the 4 canonical states (`Processing Transfer`, `Failed Transfer` with **`Update UPI & Retry`** / contact support guidance, or `Confirmed Payout · UTR: <utr>`). Never displays a fabricated `UTRPS...` string.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Quote & ledger rows show fixed-height (`h-20`) skeleton cards; checkout CTA shows `Creating Razorpay Order…` / `Verifying Payment…` and prevents duplicate taps. |
| **Empty / Insufficient Data** | Business: `"No shifts awaiting settlement. Completed shifts with approved attendance will appear here."` Worker: `"No payouts yet. Earnings appear here as soon as a shift is completed and settled."` |
| **Success / Confirmed** | **Funds Captured:** Emerald/Warning split badge `"Funds Captured · Processing Transfer"` + Download GST Invoice CTA. **Confirmed Payout:** Emerald badge `"Confirmed Payout · UTR: <utr>"` with copy-to-clipboard button for UTR and GST Receipt modal. |
| **Error / Outage / Recovery** | **Checkout Cancelled / Failed:** `"Payment Failed — Retry Checkout"` with `failureReason` + `Retry Checkout` CTA. **Individual Route Transfer Failed:** Isolated amber/red row badge `"Transfer Failed"` + `failureReason` + `Retry Transfer` (Business/Admin) or `"Update UPI ID"` (Worker) — sibling worker transfers remain unaffected. **Verification Timeout:** `"We're confirming your payment with Razorpay. Check status before retrying."` + `Check Payment Status` (`GET /payments/shifts/:shiftId/status`). |
| **Offline** | Checkout & Retry Transfer CTAs disabled with `"Internet connection required to process or verify payments."` Previously loaded receipts remain viewable. |
| **Permission Denied** | Accessing another business's GST invoice returns `403`: `"You don't have permission to view this invoice."` |
| **Disabled / Gated** | Sandbox/Quick Settle controls **removed** in production (`order.mode === 'live'`). `Pay` button disabled if `required` attendance approvals are incomplete (`"Approve worker hours first to unlock settlement"`). |

#### 3. Exact User-Facing Copy *(verbatim alignment with `SPEC.md` Section 2.4)*
- `PENDING` payment: **`"Payment Pending"`**
- `FAILED` payment: **`"Payment Failed — Retry Checkout"`** (subtext: `{failureReason || "The payment was not completed. No funds were captured."}`)
- `SETTLED` payment + `PayoutTransfer.status === 'PENDING'`: **`"Funds Captured · Processing Transfer"`** *(UTR field omitted or shows `"Awaiting bank UTR"` — never fake `UTRPS...`)*
- `PayoutTransfer.status === 'FAILED'`: **`"Transfer Failed"`** + `{failureReason}` + CTA **`"Update UPI / Retry"`**
- `PayoutTransfer.status === 'PROCESSED'` + non-null `utr`: **`"Confirmed Payout · UTR: {utr}"`**
- Razorpay Checkout CTA: **`"Pay ₹{totalPayable} via Razorpay"`**
- GST Receipt header: **`"Tax Invoice & Settlement Receipt"`** (with GSTIN, Payment ID, Breakdown, and per-worker Transfer Status / UTR).

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** GST Quote lines align as `justify-between` label + `tabular-nums` right-aligned amount; per-worker transfer rows stack into cards (`Worker Name`, `Amount`, `Status Pill`, `UTR / Failure + Retry CTA full-width`).
- **`768px`:** 2-column billing summary (left: quote breakdown, right: worker transfer list).
- **`1440px`:** Ledger & invoices table (`table-standard`) with sticky right-side GST Receipt / Reconciliation drawer.

#### 5. Accessibility & Theme/Motion Specifications
- All `₹` amounts use `tabular-nums` and screen-reader-friendly labels (e.g., `aria-label="Total payable 18,443 rupees 40 paise"`).
- `JetBrains Mono` for `UTR`, `paymentId`, `transferId`, and `GSTIN`.
- `Failed Transfer` badge pairs icon + text + `#B91C1C` on `#FFDAD7` (`> 6:1` contrast) — never color alone.
- Payment status updates post-checkout announce via `aria-live="polite"`.

---

### `PS-04` · P0 Web · Deployment URLs and sessions

#### 1. Annotated User Flow
- **Canonical Login & `?next=` Deep-Link Return Flow (Web):**
  1. Unauthenticated user requests protected deep link (e.g., `/business?tab=invoices` or `/admin?queue=kyc`).
  2. Middleware redirects to:
     - `/?role=BUSINESS&next=%2Fbusiness%3Ftab%3Dinvoices` (for `/worker`, `/business`)
     - `/admin-login?next=%2Fadmin%3Fqueue%3Dkyc` (for `/admin`)
  3. If session expired during active use (`401` on API request), UI shows **Session Expired Recovery Modal/Banner** with **`Sign in again`** routing to `/?role=<ROLE>&next=<currentRelativePath>&expired=1` (or `/admin-login?next=...&expired=1`).
  4. Sign-in page detects `?expired=1` and displays an informational amber banner above the phone input: `"Your session expired. Sign in to return to your workspace."`
  5. After OTP verification succeeds, client validates `next` (must start with single `/`, never `//` or external `http`), checks role compatibility, and navigates back to the exact intended screen.
- **Mobile (`android/` & `ios/`):**
  1. Debug builds display a subtle non-blocking dev badge if pointing to emulator localhost (`10.0.2.2:4000` / `localhost:4000`); release builds connect strictly over HTTPS (`https://api.partshift.in/api/v1/`) with zero cleartext warnings or URL switchers.
  2. On `401` refresh failure, app preserves intended destination (`selectedTab`, `selectedShiftId`) in memory, opens `AuthView`, and restores destination upon successful re-auth.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | During silent token refresh (`/auth/refresh`), in-flight screen stays mounted with subtle non-destructive progress indicator; only transitions to expired modal if refresh fails (`401`). |
| **Empty / Insufficient Data** | N/A |
| **Success / Confirmed** | Re-auth completes -> `"Session restored"` brief toast (`aria-live="polite"`) -> immediate navigation to validated `?next=` screen. |
| **Error / Outage / Recovery** | **Unsafe `?next=` (e.g., `//evil.com`) or Role Mismatch on `?next=`:** Silently sanitized to the authenticated user's default portal (`/worker`, `/business`, `/admin`) with no open-redirect vulnerability. |
| **Offline** | Do **not** treat offline `TypeError: Failed to fetch` as session expiry (`401`); preserve session state and show Offline Retry banner. |
| **Permission Denied** | Non-admin trying `?next=/admin` after signing in as Worker on `/` is routed to `/worker` (or shown Access Denied if navigating directly to `/admin`). |
| **Disabled / Gated** | Production mobile builds omit debug endpoint/cleartext toggles. |

#### 3. Exact User-Facing Copy
- Expired entry banner (`?expired=1`): `"Your session expired due to inactivity or sign-out. Sign in again to return to where you left off."`
- In-app Session Expiry modal:
  - Title: `"Session expired"`
  - Body: `"Please sign in again to continue. Unsaved form entries on this screen should be reviewed after you return."`
  - CTA: `"Sign in again"`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Session-expiry recovery renders as a full-width bottom sheet / modal (`p-4`, `rounded-t-2xl` on mobile) with `min-h-[48px]` CTA.
- **`768px` / `1440px`:** Centered `max-w-[440px]` `role="dialog"` modal with backdrop scrim.

#### 5. Accessibility & Theme/Motion Specifications
- Session-expiry modal uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby="session-expired-title"`, `Escape` closes or focuses CTA, and focus is trapped inside while open.
- Banner contrast on `#FFDDB8` / `#2A1700` (`> 10:1`).

---

### `PS-05` · P0 Web · Trust and verification

#### 1. Annotated User Flow
- **Worker 18+ KYC Onboarding & Resubmission (Web `/worker`, Android, iOS):**
  1. Unverified worker sees persistent **Verification Required** card in Profile/KYC and an eligibility gate banner on Shift Details (`"Complete 18+ KYC verification to apply for shifts"`).
  2. KYC Form (with explicit requirements checklist):
     - Full legal name, Date of Birth (inline 18+ validation: rejects `< 18` years before upload), Document Type (`Aadhaar` / `PAN`), Document Number, ID Front upload, Live Selfie / Selfie upload.
     - File upload hits `POST /storage/kyc-upload` -> returns encrypted vault URL (`/api/v1/storage/kyc/...`).
  3. On submit -> status transitions immediately to **`Under Review`** (`PENDING_REVIEW`) with 24-hour SLA notice and disabled duplicate submission.
  4. **If Rejected by Admin:** Worker receives notification + sees **`Action Needed — Verification Rejected`** banner displaying exact `reviewerNote` (e.g., `"Selfie mismatch / poor lighting"`) + **`Fix & Resubmit`** CTA opening pre-filled form with clear photo tips.
  5. **If Approved:** **`Verified`** emerald badge (`#16804D` / `#35B87F`) appears on Profile and unlocks Shift Applications.
- **Employer Business Verification & Publication Gate (Web `/business`, Mobile Employer):**
  1. Updating GSTIN via `PATCH /businesses/me` saves GSTIN draft **without** auto-verifying (`kycStatus` remains `UNVERIFIED` until documents are submitted and Admin-approved).
  2. **Publication Gate Banner (when `kycStatus !== 'VERIFIED'`):** Positioned at top of **Post a Shift** panel, blocking publish and listing exact steps needed:
     - Step 1: Enter valid 15-character GSTIN & Business Name.
     - Step 2: Upload Business Registration / GST Certificate + Authorized Signatory ID.
     - Step 3: Submit for Ops Verification (Admin approval required before shifts go live).
  3. **Legacy Evidence Recovery (`LEGACY_REUPLOAD_REQUIRED`):** If stored evidence returns `410` / `LEGACY_REUPLOAD_REQUIRED`, UI displays `"Previous document could not be recovered from legacy storage. Please upload a fresh copy."` instead of a broken image icon.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Upload progress bar + `"Encrypting & uploading securely…"` (`aria-live="polite"`). KYC status card shows fixed-height skeleton while `/workers/me` or `/businesses/me` loads. |
| **Empty / Insufficient Data** | **`UNVERIFIED`:** Requirements checklist (`18+ age`, `Clear government ID`, `Front-facing selfie` or `GST Certificate`) + **`Start Verification`** CTA. |
| **Success / Confirmed** | **`PENDING_REVIEW`:** Amber info card `"Under Review"` + submission timestamp + `"Usually reviewed within 24 hours."` **`VERIFIED`:** Solid Emerald badge `"Verified"` + check icon. |
| **Error / Outage / Recovery** | **`REJECTED`:** Error-tinted card (`#FFDAD7` / `#410004` light, `#68000A` / `#FFDAD7` dark) showing `"Action Needed — Verification Rejected"`, `reviewerNote`, decision date, and **`Fix & Resubmit`** CTA. **Underage (`< 18`):** Inline DOB field error `"You must be at least 18 years old to work on PartShift."` **Legacy Media (`410`):** `"Legacy document unavailable — please re-upload."` **Upload Failure:** `"Upload failed. Check file size (max 5 MB, JPG/PNG/PDF) and retry."` |
| **Offline** | Upload buttons disabled with `"Connect to the internet to upload encrypted KYC documents."` |
| **Permission Denied** | Camera permission denied when taking live selfie (Android/iOS): shows `"Camera access is needed to capture your verification selfie."` + **`Open Settings`** / **`Choose from Files`** recovery. |
| **Disabled / Gated** | **Employer Publication Gate:** `Publish Shift` button disabled (`aria-disabled="true"`) when `biz.kycStatus !== 'VERIFIED'`, paired with visible explanation banner and **`Complete Business Verification`** CTA scrolling/routing to Verification tab. |

#### 3. Exact User-Facing Copy *(verbatim alignment with `SPEC.md` Section 2.4)*
- `UNVERIFIED`: **`"Verification Required"`** — `"Complete 18+ KYC / Business GST verification to unlock this action."`
- `PENDING_REVIEW`: **`"Under Review"`** — `"Submitted for verification. Usually reviewed within 24 hours."`
- `REJECTED`: **`"Action Needed — Verification Rejected"`** + `{reviewerNote}` + CTA **`"Fix & Resubmit"`**
- `VERIFIED`: **`"Verified"`**
- Employer Publication Gate Banner: `"Business Verification Required Before Publishing — Your business account must be verified by PartShift Ops before shifts can be published to workers. Complete GSTIN & document upload in Business Verification."`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Requirements checklist stacks cleanly (`12px` gaps); ID Front + Selfie upload dropzones stack vertically with `min-h-[88px]` tap area and `min-h-[44px]`/`48.dp` action buttons.
- **`768px` / `1440px`:** ID Front and Selfie upload cards sit side-by-side (`grid-cols-2`); checklist and guidance tips sit in a right-hand summary card on `1440px`.

#### 5. Accessibility & Theme/Motion Specifications
- File inputs use visually styled `<label htmlFor>` targets (accessible via keyboard `Enter`/`Space`), showing uploaded filename + remove/replace button with `aria-label`.
- All error text on `#FFDAD7` uses `#410004` (`> 11:1` contrast). Inline DOB/GSTIN validation uses `aria-describedby` + `role="alert"`.
- Underage or `403` publication blocks never rely solely on disabled button gray-out — always accompanied by readable explanation text linked via `aria-describedby`.

---

### `PS-06` · P0 Web · Shift scheduling

#### 1. Annotated User Flow
- **Employer Shift Creation & Review (Web `/business` & Mobile Employer):**
  1. Employer clicks primary **`Post a Shift`** CTA. (If `kycStatus !== 'VERIFIED'`, `PS-05` Publication Gate appears.)
  2. **Step 1 — Schedule & Role Form:**
     - Shift Title, Category, Venue selector (from verified/created business venues), Date picker (`YYYY-MM-DD`, min = today), Start Time (`HH:mm`), End Time (`HH:mm`), Timezone selector (default `Asia/Kolkata (IST)`), Required Headcount (`>= 1`), Pay Type (`HOURLY` | `FIXED`), Pay Rate (`₹`), Instant Book toggle, Duties & Dress Code.
     - **Overnight Shift Detection:** Whenever `endTime <= startTime` (and shift duration is `1h–24h`), UI automatically computes next-day end timestamp and displays an inline badge: **`Ends next day (+1 day) · {duration}h shift`**.
     - Validation enforces: `startAt` in the future (5-min clock skew tolerance), `1h <= duration <= 24h`, `headcount >= 1`.
  3. **Step 2 — Review & Confirm Summary:**
     - Clicking **`Review Shift Summary`** opens a structured summary card (inline step or confirmation sheet) showing:
       - Role & Venue (full readable address)
       - Schedule in shift timezone: e.g., `Sat, 14 Dec · 10:00 PM – 6:00 AM (+1 day) IST (8 hrs)`
       - Headcount & Estimated Payout (`₹500/hr × 8 hrs × 3 workers = ₹12,000 + platform fee & GST at settlement`)
       - **`Edit Details`** (secondary) and **`Confirm & Publish Shift`** (primary).
  4. **Post-Submit Status Screen/Banner (driven directly by `shift.status` / `moderationStatus`):**
     - **`OPEN`:** Shows **`Published`** badge + `"Visible to verified workers nearby."` + **`View Shift & Applicants`** CTA.
     - **`MODERATION_PENDING` (`FLAGGED`):** Shows **`Under Review`** badge + `"Your shift is pending Trust & Safety review and is hidden from discovery until approved."` + **`View Moderation Status`** CTA.
     - **`MODERATION_PENDING` (`UNAVAILABLE_RETRY`):** Shows **`Moderation Check Delayed`** badge + **`Retry Screening`** CTA (see `PS-19`).
- **Cross-Client Time Display (Web, Android, iOS):**
  - All shift cards and details format `startAt` and `endAt` using `shift.timezone` (e.g., `Asia/Kolkata`), appending `(+1 day)` / `Overnight` pill when local end date > start date.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Venues & categories dropdowns show `h-11` skeleton bars while `/businesses/me` & `/shifts/catalog` load. Submit button enters `Submitting shift…` (`aria-busy="true"`). |
| **Empty / Insufficient Data** | If employer has `0` venues: `"Add a venue first so workers know where to check in."` + **`Add Venue`** inline CTA before shift form. |
| **Success / Confirmed** | Distinct post-submit card driven by server response: **`Published`** (Emerald `#C5FFC9` / `#002109`) vs **`Under Review`** (Amber `#FFDDB8` / `#2A1700`) with exact next-step guidance. |
| **Error / Outage / Recovery** | **Past Start Time:** `"Start time must be in the future."` **Invalid Duration (`< 1h` or `> 24h`):** `"Shift duration must be between 1 hour and 24 hours."` **Moderation Service Outage:** Transitions safely to **`Moderation Check Delayed`** (`UNAVAILABLE_RETRY`) rather than losing form input or silently publishing. |
| **Offline** | `"You're offline. Your draft is preserved on screen—reconnect to publish."` |
| **Permission Denied** | Unverified employer (`403`): blocked by `PS-05` Publication Gate banner. |
| **Disabled / Gated** | `Confirm & Publish Shift` disabled during submission (`isSubmitting`) and when validation errors exist (`aria-describedby` lists why). |

#### 3. Exact User-Facing Copy *(verbatim alignment with `SPEC.md` Section 2.4)*
- Overnight indicator: **`"Ends next day (+1 day) · {hours}h {mins}m"`**
- Review step heading: **`"Review Shift Summary"`**
- `OPEN`: **`"Published"`** — `"Visible to verified workers nearby."` *(Next step: "Review incoming applicants in your Shift Roster.")*
- `MODERATION_PENDING` (`FLAGGED`): **`"Under Review"`** — `"Your shift is pending Trust & Safety review and is hidden from discovery until approved."` *(Next step: "Our team reviews flagged posts typically within 2 hours.")*
- `MODERATION_PENDING` (`UNAVAILABLE_RETRY`): **`"Moderation Check Delayed"`** — `"Automated screening was unavailable. Retry screening or wait for manual Ops review."`
- `BLOCKED`: **`"Blocked"`** + `{moderationReason}`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Date, Start Time, End Time, and Timezone stack vertically (`w-full`, `gap-3`); Review Summary renders key/value rows vertically; `Edit Details` stacks beneath `Confirm & Publish Shift`.
- **`768px`:** 2-column grid (`Date` | `Timezone`, `Start Time` | `End Time`, `Pay Type` | `Rate`).
- **`1440px`:** 8-column form on left + 4-column live **Shift Preview & Estimated Cost** sticky summary card on right.

#### 5. Accessibility & Theme/Motion Specifications
- Native/accessible `<input type="date">`, `<input type="time">`, and `<select>` with explicit `<label htmlFor>` (`Shift date`, `Start time`, `End time`, `Shift timezone`).
- Overnight indicator uses `aria-live="polite"` when triggered so screen-reader users hear `"Ends next day, 8 hour shift"` upon selecting `22:00` to `06:00`.

---

### `PS-07` · P0 Web · Discovery location

#### 1. Annotated User Flow
- **Mobile-First Discovery Hierarchy (Android, iOS, Web Mobile `360px`/`390px`):**
  1. **List-First Default:** Discovery opens directly to the **Shift List** with a compact sticky location/filter bar at top (`City / Area Selector` + `Radius` chip + `Filters`). Map view (where available on Web/mobile) is a secondary toggle, never obscuring the shift list on phones.
  2. **Location Resolution (Zero Fake Coordinates):**
     - On launch, app checks location permission (`LocationResult` on Android, `CLAuthorizationStatus` on iOS, `navigator.geolocation` on Web).
     - **Granted + Live GPS Fix:** Centers feed on live coordinates (`Using current location · <City/Area>`).
     - **Denied / Unavailable:** **Never** injects hardcoded `(12.9352, 77.6245)` Koramangala coordinates. Displays a calm dismissible/actionable location banner (`"Location permission off — browsing <Selected City>"`) and centers feed using `cityId` from `/shifts/catalog` cities.
  3. **Manual City & Area Selection:**
     - User taps location pill -> opens City & Area picker populated from `/shifts/catalog` cities -> selecting a city sends `cityId` (or selected city coordinates) and refreshes results cleanly.
  4. **Attendance Check-In Separation (Android / iOS / Web):**
     - Unlike discovery browsing, **attendance check-in strictly requires a live GPS fix** within the venue geofence. If permission is denied or GPS accuracy is unavailable, check-in is blocked with a clear permission/GPS recovery prompt (or Web -> mobile app handoff guidance).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | 4 fixed-height (`136px`) shift card skeletons below sticky filter bar so cards never jump when distance/data arrives. |
| **Empty / Insufficient Data** | **No shifts within radius/filters:** Centered empty card showing current city & radius (`10 km / 30 km (default) / 50 km`, e.g., `"No open shifts found within 30 km."`), with immediate recovery action **`Expand Radius to 50 km`** (when radius `< 50 km`) plus City/Filter controls to adjust filters or switch cities. |
| **Success / Confirmed** | Shift cards ordered by distance/relevance showing verified employer badge, `tabular-nums` distance (`1.4 km away`), pay rate, remaining spots, and shift time in local timezone. |
| **Error / Outage / Recovery** | **Feed API Error:** Inline section error `"Couldn't load nearby shifts."` + **`Retry`** button while keeping City/Filter controls usable. |
| **Offline** | `"Offline — showing last loaded shifts. Reconnect to refresh nearby openings."` (or offline retry card if cache empty). |
| **Permission Denied** | **Discovery:** Amber info banner `"Location access is off. Showing shifts in {CityName}."` with **`Select City`** & **`Enable Location`** buttons. **Attendance Check-In:** Blocking card `"Live GPS is required to verify attendance within {geofenceRadius}m of the venue."` + **`Grant Location Permission`** / **`Open Device Settings`**. |
| **Disabled / Gated** | Pending/unapproved shifts (`MODERATION_PENDING`) never appear in feed. |

#### 3. Exact User-Facing Copy
- Location Pill (Live GPS): `"Near your location · Within {radiusKm} km"`
- Location Pill (City Fallback): `"Browsing {cityName} · Within {radiusKm} km"`
- GPS Denied Banner (Discovery): `"Location permission is off. Browsing shifts in {cityName}—enable GPS for exact distances or pick another city."`
- GPS Denied Block (Check-In): `"Location required for check-in. Enable precise GPS so we can verify you're within {geofenceRadius}m of {venueName}."`
- Web GPS Accuracy Notice: `"If your browser cannot get a precise GPS fix, open the PartShift Android or iOS app to check in on-site."`
- Radius Selector Options: `10 km`, `30 km` (default), `50 km`
- Empty Feed: `"No open shifts found within {radiusKm} km."` (`"Try expanding your radius or switching cities."`) -> CTA: **`"Expand Radius to 50 km"`** (shown when `radiusKm !== '50'`)

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Single-column **list-first** shift feed; top bar stacks Location Pill + horizontal-scroll filter chips (`All`, `Instant Book`, `₹200+/hr`, `Within 5 km`, `More Filters`); Map toggle stays secondary in header/floating pill (`min-h-[44px]`).
- **`768px`:** 2-column shift card grid (`gap-4`); filter bar inline.
- **`1440px`:** Left filter rail or sticky top filter bar + 2–3 column shift card grid (`max-w-[1280px]`) or split list + map panel.

#### 5. Accessibility & Theme/Motion Specifications
- Location selector button includes `aria-label="Change discovery city or location, currently {locationLabel}"`.
- Distance values use `tabular-nums` and full screen-reader unit (`1.4 kilometers away`).
- Filter chips have `min-h-[44px]` (Web/iOS) / `48.dp` (Android) and `aria-pressed="true|false"`.

---

### `PS-08` · P0 Web · Production data and CI

**No UI/UX worklist deliverables (`—`).** *(Platform, PostgreSQL/PostGIS migrations, Jest unit suite, BullMQ/SchedulerLease concurrency, backup/restore, and GitHub Actions CI only.)*

---

### `PS-09` · P0 Web · Applications and capacity

#### 1. Annotated User Flow
- **Worker Application & Withdrawal Flow (Web `/worker`, Android, iOS):**
  1. Shift Card & Shift Details display real-time capacity pill: **`{remaining} of {requiredHeadcount} spots left`** (and `Instant Book` badge if enabled).
  2. Worker clicks **`Apply for Shift`** (or **`Book Instantly`**):
     - Button immediately enters `isSubmitting` (`Applying…`) to prevent double-taps.
     - **Success (`APPLIED`):** Button switches to status pill **`Applied`** + secondary **`Withdraw Application`** action.
     - **Success (`CONFIRMED` via Instant Book):** Button switches to **`Selected / Confirmed`** + **`View Check-In Schedule`** + **`Withdraw`** (pre-check-in).
     - **Duplicate / Already Applied (`alreadyApplied: true`):** Shows non-error informational toast/banner: `"You've already applied to this shift"` and syncs card badge to existing application status.
     - **Race Lost / Shift Just Filled (`409 Conflict`):** Card updates immediately to **`Shift Full (0 spots left)`** with inline recovery message: `"This shift just filled its last spot. Browse other open shifts nearby."`
  3. **Worker Withdrawal (`POST /shifts/:id/withdraw`):** Allowed for `APPLIED`, `SHORTLISTED`, or `CONFIRMED` (before check-in) via a confirmation dialog warning if already confirmed; releases confirmed slot once and returns card to open state.
- **Employer Applicant Decision & Slot Reversal Flow (Web `/business`, Mobile Employer):**
  1. Shift Roster card displays live capacity bar (`{filledHeadcount} / {requiredHeadcount} filled · {remaining} left`).
  2. For each applicant, Employer sees differentiated status badge (`Applied`, `Shortlisted`, `Confirmed`, `Standby`, `Rejected`, `Withdrawn`) and valid actions only:
     - `APPLIED` -> `Shortlist`, `Accept`, `Move to Standby`, `Reject`
     - `SHORTLISTED` -> `Accept`, `Move to Standby`, `Reject`
     - `CONFIRMED` (before check-in) -> **`Release Slot / Move to Standby`** or `Reject` (with confirmation explaining the spot reopens for other workers)
     - `CHECKED_IN` / `CHECKED_OUT` / `APPROVED` / `SETTLED` -> decision buttons hidden/locked (`"Attendance started — selection locked"`).
  3. If Employer tries to Accept when `filledHeadcount === requiredHeadcount` (`400`/`409`): inline alert `"All {requiredHeadcount} spots are filled. Move the worker to Standby or release an existing confirmed slot first."`

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Clicked action button (`Apply`, `Accept`, `Release Slot`, `Withdraw`) shows inline spinner + `aria-busy="true"` while sibling applicant rows remain interactive or safely queued. |
| **Empty / Insufficient Data** | Employer Applicant Queue with 0 applicants: `"No applicants yet. Verified workers nearby can see this published shift."` |
| **Success / Confirmed** | **Worker:** Distinct badges: `Applied` (neutral info), `Shortlisted` (primary outline), `Selected / Confirmed` (Emerald `#C5FFC9`/`#002109`), `Standby` (Amber `#FFDDB8`/`#2A1700`), `Selection Changed` (when reversed from Confirmed -> Standby/Rejected). **Employer:** Capacity bar increments/decrements immediately from server response (`3 of 4 filled` -> `4 of 4 filled · Full`). |
| **Error / Outage / Recovery** | **Concurrent Slot Taken (`409`):** `"This shift just filled."` (Worker) / `"Required headcount is already filled; move worker to Standby instead."` (Employer). **Invalid Post-Check-In Transition (`400`):** `"Cannot change selection after the worker has checked in."` **Repeated Reversal:** Idempotent response without changing capacity below 0. |
| **Offline** | Apply / Accept / Withdraw buttons disabled with `"Reconnect to update applications or shift capacity."` |
| **Permission Denied** | Unverified worker clicking Apply -> gated to `PS-05`/`PS-12` Verification prompt. |
| **Disabled / Gated** | `Shift Full` shifts show disabled `Shift Full` button (`aria-disabled="true"`). Reversal actions disabled once worker status reaches `CHECKED_IN`+. |

#### 3. Exact User-Facing Copy
- Spots Counter: **`"{remaining} of {total} spots left"`** (when `remaining === 1`: **`"1 spot left"`**; when `0`: **`"Shift Full"`**)
- Repeated Apply: **`"You've already applied to this shift."`**
- Worker Reversal Notice (when Employer moves `CONFIRMED` -> `STANDBY` or `REJECTED`):
  - Standby: **`"Selection Changed — Moved to Standby"`** (`"The employer moved your spot to Standby. You'll be notified if a spot opens."`)
  - Rejected: **`"Selection Changed — Not Selected"`** (`"The employer released this spot. Explore other open shifts nearby."`)
- Employer Reversal Confirm Dialog: `"Release {workerName}'s confirmed spot? This will reopen 1 spot on the shift for other applicants."`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Capacity pill sits on its own badge row beneath shift title (`flex-wrap gap-2`); Employer applicant decision buttons wrap cleanly in a `2×2` grid (`min-h-[44px]` each) rather than a cramped 4-button single row.
- **`768px` / `1440px`:** Spots counter right-aligned in card header; Employer decision buttons sit inline on the right of each applicant row.

#### 5. Accessibility & Theme/Motion Specifications
- Capacity bar includes `role="progressbar"`, `aria-valuenow={filled}`, `aria-valuemin={0}`, `aria-valuemax={required}`, `aria-label="{filled} of {required} spots filled"`.
- Status badge changes announce via `aria-live="polite"`.
- Color is never the sole indicator: each badge combines distinct label text + icon (`CheckCircle` for Confirmed, `Clock` for Applied/Standby, `AlertCircle` for Full/Changed).

---

### `PS-10` · P0 Web · Public homepage

#### 1. Annotated User Flow
- **Signed-Out Public Homepage (`/`):**
  1. Top Nav: PartShift wordmark, links (`/how-it-works`, `/support`), and right-side actions **`Sign In`** (scrolls/focuses auth or opens role tab) + **`Find Shifts`** + **`Post a Shift`**.
  2. Hero Section:
     - Genuine headline focused on 18+ local shift staffing & verified employers (zero unverified `"94.2% Fill Rate"` or fabricated stats).
     - **Primary CTAs:**
       - **`Find Shifts`** -> routes/selects `/?role=WORKER` (or `/worker` if already authenticated as `WORKER`) and focuses phone input; **never** triggers instant demo login.
       - **`Post a Shift`** -> routes/selects `/?role=BUSINESS` (or `/business` if already authenticated as `BUSINESS`); **never** triggers instant demo login.
     - Inline Sign-In Card (`/`): Clean 2-tab OTP sign-in (`Worker` | `Business`, no `Admin Ops` tab) right in the hero or focused cleanly on CTA click.
  3. **Live Marketplace Preview Section (`GET /api/v1/public/marketplace-summary`):**
     - **When DB returns live verified open shifts (`shifts.length > 0`):** Displays up to 3 real open shift cards (title, city/area, pay rate, timing — zero PII) + real DB-sourced counts (`{activeCitiesCount} active cities · {openPositionsCount} open positions`).
     - **When DB returns `0` open shifts (or endpoint unavailable):** Displays clearly badged **`Sample Shift Preview (Illustrative)`** cards, each carrying a visible **`Illustrative Example`** pill and footnote `"Sample listings shown for illustration. Sign in to view live shifts in your city."`
  4. Trust Pillars (18+ Verified Workers, GST-Verified Employers, Transparent GST & UPI Payouts) + Public Footer (`/how-it-works`, `/support`, `/privacy`, `/terms`, `/delete-account`, `/admin-login`).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Marketplace summary row renders 3 fixed-height (`160px`) card skeletons while `/public/marketplace-summary` loads; hero CTAs & auth form remain immediately interactive. |
| **Empty / Insufficient Data** | `0` live shifts in DB -> switches gracefully to 3 **`Sample Shift Preview (Illustrative)`** cards with explicit `Illustrative Example` badge and zero fake live-count claims. |
| **Success / Confirmed** | Live DB shifts displayed with real city & open position totals (`"Live Open Shifts across {activeCitiesCount} Cities"`). Clicking a preview card scrolls/focuses Worker Sign-In (`/?role=WORKER`). |
| **Error / Outage / Recovery** | If `/public/marketplace-summary` fails/times out, degrades cleanly to `Sample Shift Preview (Illustrative)` cards without breaking homepage rendering or sign-in. |
| **Offline** | Homepage renders static structure + Offline banner above sign-in form. |
| **Permission Denied** | Already signed-in user clicking opposite role CTA (`WORKER` clicking `Post a Shift`) sees clear guidance (`"You're signed in as a Worker. Sign out to access Employer posting."`) rather than silent redirect loop. |
| **Disabled / Gated** | Demo login shortcuts completely hidden when `NEXT_PUBLIC_DEMO_MODE !== 'true'`. |

#### 3. Exact User-Facing Copy
- Hero Headline: `"Verified local shifts. Transparent payouts."`
- Subheadline: `"Connecting 18+ workers with verified hospitality, retail, event, and logistics businesses across India."`
- Primary CTAs: **`"Find Shifts"`** (Worker), **`"Post a Shift"`** (Employer)
- Live Preview Heading: **`"Live Open Shifts"`** (`"{openPositionsCount} open positions across {activeCitiesCount} active cities"`)
- Sample Fallback Heading & Badge: **`"Sample Shift Preview (Illustrative)"`** + card pill **`"Illustrative Example"`**
- Sample Footnote: `"Illustrative example rates and schedules. Sign in to see live shifts near you."`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Mobile CTA hierarchy places **`Find Shifts`** (primary solid Emerald `#16804D`) and **`Post a Shift`** (high-contrast secondary outline `#16804D` on `#FFFFFF`) stacked full-width (`min-h-[48px]`, `gap-3`) directly under the hero subheadline, followed by the Sign-In card, then Live/Sample Preview cards, then Trust Pillars & Footer. Top header trims secondary links into a clean menu/wrap so zero overflow occurs at `360px`.
- **`768px`:** Side-by-side CTAs (`flex-row gap-3`); 2-column preview cards; compact nav links visible.
- **`1440px`:** 12-column hero (`7 cols` headline + CTAs + trust summary / `5 cols` OTP Sign-In card), 3-column preview grid (`max-w-[1280px]`).

#### 5. Accessibility & Theme/Motion Specifications
- Single `<h1>` for Hero headline; landmark regions `<header>`, `<main>`, `<footer>`, `<nav aria-label="Primary">`, `<nav aria-label="Footer">`.
- Primary & secondary CTAs maintain `>= 4.5:1` contrast in both light and dark modes (`#16804D` / `#FFFFFF` and `#FFFFFF` / `#16804D` border).
- Clicking `Find Shifts` / `Post a Shift` moves focus smoothly (instant scroll if `prefers-reduced-motion: reduce`) to `#auth-phone` when signing in.

---

### `PS-11` · P0 Mobile · Store and account readiness

#### 1. Annotated User Flow
- **In-App Account Deletion (Android & iOS Worker Profile + Business Settings, Web `/worker` & `/business` Settings):**
  1. User opens **Profile / Account Settings** -> **Danger Zone / Account & Data** -> taps **`Delete Account`**.
  2. **Step 1 — Impact & Blocker Pre-Check + Reason Sheet:**
     - Explains permanently affected data (profile, saved preferences, active session revocation; financial/GST ledger records retained as required by Indian tax law).
     - Optional reason selector (`No longer looking for shifts` | `Privacy concerns` | `Created duplicate account` | `Other`).
     - User taps **`Continue to Confirm`**.
  3. **Step 2 — Explicit Confirmation Modal/Dialog:**
     - Requires explicit confirmation (`Delete My Account` button + optional typed `"DELETE"` or checkbox `"I understand my sessions will be signed out and my account scheduled for deletion"`).
     - Calls `POST /api/v1/auth/account-deletion` (`isSubmitting` spinner).
  4. **Outcome A (`SCHEDULED` / Idempotent Existing Request):**
     - Displays **Deletion Scheduled Receipt** with `referenceCode` (`PS-DEL-XXXXXX` in `JetBrains Mono`), `scheduledFor` date, and **`Done (Sign Out)`** button (all sessions revoked server-side).
  5. **Outcome B (`409` / `BLOCKED_PENDING_SETTLEMENT`):**
     - Displays clear blocker card listing why deletion is paused (active `IN_PROGRESS` shift, unsettled completed business shift, or `PENDING` payout transfer) with direct CTA **`View Pending Shifts / Payouts`**.
- **Public Google Play Account Deletion Web Route (`/delete-account`):**
  1. Accessible unauthenticated at `https://<web-domain>/delete-account` (linked from footer and Google Play Data Safety form).
  2. **Step 1:** Phone number entry -> **`Send Verification Code`** (`POST /public/account-deletion/otp`, respecting all `PS-01` channel/masked/cooldown/503 rules).
  3. **Step 2:** Enter 6-digit OTP + optional reason -> check confirmation box -> **`Request Account Deletion`** (`POST /public/account-deletion/submit`).
  4. **Step 3:** Displays **Completion Receipt** (`referenceCode`, status, deletion timeline) or **Pending Settlement Blocker** or **Error + Retry**.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Confirmation CTA shows `Submitting Deletion Request…` (`aria-busy="true"`), disabling back/cancel spam during active call. |
| **Empty / Insufficient Data** | Reason dropdown defaults to optional (`"Select a reason (optional)"`); phone/OTP validated inline before submit on `/delete-account`. |
| **Success / Confirmed** | Emerald/Info receipt card showing **`Account Deletion Scheduled`**, **`Reference ID: PS-DEL-XXXXXX`**, `Scheduled completion date`, and summary `"All active sessions have been signed out."` (Duplicate submit cleanly displays the existing active receipt & reference code). |
| **Error / Outage / Recovery** | **Pending Settlement (`409`):** `"Deletion Blocked — Pending Shift or Payout"` listing unsettled items + CTA to resolve/settle first. **OTP Errors (`PS-01`):** Wrong/expired/5-attempt lockout/503 provider unavailable copy. **Network/Server `5xx`:** `"We couldn't submit your deletion request. Your account has not been changed."` + **`Try Again`** button + `support@partshift.in` link. |
| **Offline** | `"You're offline. Connect to the internet to submit an account deletion request."` |
| **Permission Denied** | Invalid/expired OTP on `/delete-account` (`401`/`400`) keeps user on Step 2 with clear retry/resend controls. |
| **Disabled / Gated** | Final `Delete Account` button disabled until confirmation checkbox/input is satisfied (`aria-disabled="true"`). |

#### 3. Exact User-Facing Copy
- Entry Link / Button: **`"Delete Account"`** (subtext: `"Permanently delete your PartShift account and personal profile data"`)
- Step 2 Warning: `"This schedules permanent deletion of your PartShift profile and KYC documents and immediately signs you out of all devices. Completed payment & GST tax records are retained as required by law."`
- Pending Settlement Blocker (`409`): **`"Action Required Before Deletion"`** — `"You currently have an active shift or pending payout settlement. Please complete or settle all pending items before requesting account deletion."`
- Completion Receipt: **`"Account Deletion Request Received"`** — `"Reference Code: {referenceCode} · Scheduled for: {scheduledForDate}. All active sessions have been revoked."`
- Failure / Retry: **`"Request Failed"`** — `"We could not process your deletion request right now. Please try again or email support@partshift.in."` + **`"Retry Request"`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** `/delete-account` and mobile in-app deletion flows use single-column vertical cards (`16px` padding), confirmation checkbox with `min-h-[44px]`/`48.dp` touch target, and full-width destructive red (`#B91C1C` / `#FFFFFF` text) confirm button stacked above `Cancel`.
- **`768px` / `1440px`:** Centered `max-w-[520px]` clean utility card on `/delete-account` with PartShift header & `/support` link.

#### 5. Accessibility & Theme/Motion Specifications
- Destructive action button uses `#B91C1C` background with `#FFFFFF` text (`6.47:1` contrast — never light red `#EF4444` with white text which fails AA!).
- Confirmation modal uses `role="dialog"`, `aria-modal="true"`, `Escape` to dismiss, and focus restoration.
- `referenceCode` rendered in `JetBrains Mono` with accessible copy button (`aria-label="Copy reference code"`).

---

### `PS-12` · P1 · Student journeys

#### 1. Annotated User Flow
- **Primary Worker Navigation (Web `/worker`, Android `PartShiftApp.kt`, iOS `WorkerTabsView.swift`):**
  1. 4 primary destinations: **`Find Shifts`** | **`Applications`** *(Schedule & Check-In)* | **`Wallet`** | **`Profile`** *(KYC & Settings)*.
  2. **Find Shifts -> Shift Card Anatomy:**
     - Role Title (`title-md`), Business Name + **`Verified`** emerald badge (`business.kycStatus === 'VERIFIED'`), Pay Rate (`₹180/hr` or `₹1,500 fixed` in `tabular-nums`), Date & Time Range in `shift.timezone`, Distance (`1.4 km`), Remaining Spots (`3 of 5 spots left`), and **`View Details`** / **`Apply`** tap target.
  3. **Shift Details Screen / Drawer (Web slide-over/modal, Android/iOS bottom sheet or pushed screen):**
     - Header: Role, Verified Employer badge, Pay Rate + total estimated earnings (`₹1,440 for 8 hrs`), Spots left.
     - **18+ Eligibility / KYC Gate Banner (if `worker.kycStatus !== 'VERIFIED'`):** Prominent banner explaining exact status (`Verification Required`, `Under Review`, or `Action Needed — Verification Rejected`) with 1-tap **`Complete / Fix Verification`** routing directly to Profile/KYC.
     - Body Sections: **Duties & Expectations**, **Dress Code**, **Venue Address & Arrival / Geofence Guidance** (`"Check in within 100m of venue using QR or 4-digit OTP"`).
     - Footer Sticky Action Bar: One prominent primary **`Apply for Shift`** (or **`Book Instantly`**) CTA, plus secondary **`Report Listing`** link (`PS-17`) and **`Help with applications`** link.
  4. **Applications & Status Tracking (`Applications` tab):**
     - Displays visual 5-step horizontal/vertical timeline per application:
       `Applied` -> `Shortlisted` -> `Confirmed` -> `Checked In` -> `Settled` (with branch badges for `Standby`, `Selection Changed`, `Withdrawn`, `No-Show`).
     - Persists cleanly across full page/app reload.
  5. **Profile Hierarchy (`Profile` tab):**
     - Top summary: Name, Phone, Reliability Score (`0–100`), KYC Status Badge.
     - Prioritized editable fields: **College / Organization**, **Preferred City / Area**, **Skills**, **Weekly Availability** (`AM` / `PM` / `EVE` slot toggles), **UPI ID for Payouts**, **KYC Verification & Resubmission**, and **Account Settings / Delete Account**.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Shift Details sheet shows structured skeleton (title, pay badge, 3 description lines, venue block) before hydration. Profile fields show fixed-height form skeletons. |
| **Empty / Insufficient Data** | **Applications tab (0 apps):** `"You haven't applied to any shifts yet."` + **`Browse Open Shifts`** CTA. **Profile incomplete:** `"Add your college, preferred area, and skills to help employers shortlist you faster."` |
| **Success / Confirmed** | **Application Saved:** Timeline highlights `Applied` (or `Confirmed`) and survives reload. **Profile Saved:** `"Profile & availability updated."` (`aria-live="polite"`). |
| **Error / Outage / Recovery** | **Apply Failed (network/500):** Keeps Shift Details open, displays inline alert `"Could not submit your application. Please try again."` + `Retry`. **KYC Rejected:** Displays `reviewerNote` banner in Profile/KYC + **`Fix & Resubmit Verification`** pre-populated form resetting status to `PENDING_REVIEW` on submit. |
| **Offline** | Cached Applications timeline & Profile remain readable; Apply & Profile Save disabled with offline notice. |
| **Permission Denied** | Unverified or Rejected worker tapping `Apply` sees inline KYC gate banner (`403`) + direct CTA to Profile/KYC without losing their selected shift context. |
| **Disabled / Gated** | `Apply for Shift` disabled (or switches to `Complete Verification to Apply`) when `kycStatus !== 'VERIFIED'` or shift is `Shift Full`. |

#### 3. Exact User-Facing Copy
- Nav Tabs: **`"Find Shifts"`**, **`"Applications"`**, **`"Wallet"`**, **`"Profile"`**
- Card Verified Badge: **`"Verified Business"`**
- Shift Details Apply CTA: **`"Apply for Shift"`** (or **`"Book Instantly"`** when `instantBook === true`)
- Shift Details Secondary Link: **`"Report Listing"`**
- Eligibility Gate (when unverified): **`"18+ Verification Required to Apply"`** — `"Complete your ID & selfie verification in Profile before applying to shifts."` -> CTA **`"Go to Verification"`**
- Rejected KYC Recovery Banner: **`"Verification Rejected: {reviewerNote}"`** -> CTA **`"Fix & Resubmit Verification"`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Bottom tab bar (4 tabs with icon + 11–12px label, `48.dp`/`44pt` min target). Shift Details opens as full-screen sheet with sticky bottom Apply bar (`pb-safe`). Profile sections stack vertically (`College` -> `Area` -> `Skills` -> `Weekly Availability` grid wrapping `3` columns on `360px`).
- **`768px`:** Shift Details opens as centered `max-w-[600px]` modal or right-side `480px` drawer; Profile uses 2-column form layout.
- **`1440px`:** Persistent left sidebar + `Find Shifts` master-detail or drawer pattern (`max-w-[1280px]`).

#### 5. Accessibility & Theme/Motion Specifications
- Shift Details drawer/modal implements `role="dialog"`, `aria-modal="true"`, `Escape` close, and focus restoration to the clicked Shift Card.
- Application status timeline uses an ordered list (`<ol>`) with `aria-current="step"` on the active stage so screen readers announce exact progress.
- Mobile dark mode (`#101112` / `#1B1D1F`) and Web light/dark modes preserve `>= 4.5:1` contrast on all timeline & profile labels.

---

### `PS-13` · P1 · Employer venues and applicants

#### 1. Annotated User Flow
- **Employer Portal Hierarchy (Web `/business`, Mobile Business Manager):**
  1. **Post a Shift First:** Top hero/action bar places **`+ Post a Shift`** as the primary Emerald CTA (above secondary roster/venue tabs), accompanied by active Publication Gate status if unverified (`PS-05`).
  2. **Venue Creation Without Raw Coordinate Typing:**
     - Employer opens **Venues** -> **`Add Venue`**.
     - Enters Venue Name + **Address Search** input (`GET /shifts/geocode?q=...`) or selects City/Area or taps **`Use Current GPS`**.
     - Autocomplete/results list displays selectable landmarks/addresses. Selecting a result shows a **Confirmed Pin Preview Card**:
       - Resolved readable address (`addressLine`, `city`, `pincode`)
       - Geofence radius selector (`100m default`, `50m–500m`)
       - Read-only coordinate summary (`12.9716° N, 77.5946° E`) inside a collapsed **`Advanced coordinates`** disclosure (never required as primary text inputs).
     - Employer confirms pin and saves venue (`POST /businesses/me/venues`).
  3. **Per-Shift Applicant Queue & Decisions:**
     - Selecting any published shift expands its **Applicant Queue** with live capacity header (`{filledHeadcount} / {requiredHeadcount} Confirmed`).
     - Each Applicant Card shows: Name, **`Verified Worker`** badge, Reliability Score (`92/100`), Match Score (`88% match`), Skills/College, Current Status Pill (`Applied`, `Shortlisted`, `Confirmed`, `Standby`, `Rejected`), and clearly differentiated action controls (`Accept` primary emerald, `Shortlist` outline, `Standby` amber-outline, `Reject` destructive-outline, or `Release Spot` if currently `Confirmed`).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Geocode search shows `"Searching addresses…"` dropdown spinner (`min-h-[44px]` rows); applicant decision button shows per-row spinner while disabling only that applicant's action row (`isDecidingApplicantId`). |
| **Empty / Insufficient Data** | **No Venues:** `"No venues added yet. Search for your business address to create your first shift venue."` **No Geocode Matches:** `"No matching addresses found. Try adding your area or city name, or adjust pin coordinates under Advanced."` **No Applicants:** `"Waiting for applicants. Share or review shift details while nearby workers discover your post."` |
| **Success / Confirmed** | **Venue Saved:** `"Venue saved with {radius}m check-in geofence."` **Applicant Decided:** Row badge + capacity bar update atomically (`aria-live="polite"`). |
| **Error / Outage / Recovery** | **Geocode Offline / Unavailable:** Automatically falls back to City/Area selector + `"Address search is temporarily unavailable. Pick your city/area or use current GPS."` **Decision Error (`409` Capacity Full):** Inline row alert `"All spots are filled. Move applicant to Standby or release an existing Confirmed spot."` |
| **Offline** | `Post a Shift`, `Save Venue`, and Applicant Decision buttons disabled with offline recovery banner. |
| **Permission Denied** | `"Use Current GPS"` denied -> `"Location permission denied. Search for your address above instead."` |
| **Disabled / Gated** | Applicant decision controls gated once worker is `CHECKED_IN`+; `Accept` visually indicates when capacity is reached (`0 spots left`). |

#### 3. Exact User-Facing Copy
- Primary Top CTA: **`"Post a Shift"`**
- Address Search Label: **`"Search venue address or landmark"`** (placeholder: `"e.g., Indiranagar 100 Feet Road, Bengaluru"`)
- Pin Confirmation Header: **`"Confirmed Venue Location"`** (action: **`"Confirm Pin & Save Venue"`**)
- Secondary GPS Button: **`"Use Current GPS"`**
- Advanced Disclosure: **`"Edit exact coordinates (optional)"`**
- Applicant Decision Buttons: **`"Accept"`**, **`"Shortlist"`**, **`"Standby"`**, **`"Reject"`**, **`"Release Spot"`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** `Post a Shift` sits full-width at top of Employer portal (`min-h-[48px]`). Address search results render as full-width touch rows (`min-h-[48px]`). Applicant decision buttons stack in a clean `2×2` grid below applicant metadata.
- **`768px`:** Venue form uses 2 columns (Search/Pin left, Geofence & Summary right). Applicant actions align horizontally (`flex-wrap gap-2`).
- **`1440px`:** Persistent sidebar + `Post a Shift` button pinned in workspace header; Shift Roster & Applicant Queue split cleanly (`5 cols` shifts / `7 cols` applicant queue).

#### 5. Accessibility & Theme/Motion Specifications
- Address search uses `role="combobox"`, `aria-expanded`, `aria-controls="geocode-listbox"`, with `role="option"` items (`>= 44px` height) navigable via arrow keys and `Enter`.
- `Advanced coordinates` uses native `<details>`/`<summary>` or `aria-expanded` button.
- `Accept`, `Shortlist`, `Standby`, `Reject` buttons include applicant name in `aria-label` (e.g., `aria-label="Accept Priya Sharma for Evening Event Crew"`).

---

### `PS-14` · P1 · Loading, failures and notifications

#### 1. Annotated User Flow
- **Resilient Portal Hydration (`Promise.allSettled` Isolation):**
  1. On `/worker`, `/business`, `/admin`, and mobile dashboards, independent panels (`Feed`, `Applications`, `Wallet`, `Profile`, `Notifications`) load concurrently via `Promise.allSettled`.
  2. Only `401` triggers Session Expiry recovery (`PS-04`). If `Wallet` fails with `500`, `Find Shifts` and `Applications` remain 100% functional while `Wallet` displays an inline section error + **`Retry Wallet`**.
- **In-App Notification Center & Delivery Channel Guidance:**
  1. Header bell icon displays unread badge count (`badge-numeric`).
  2. Opening **Notifications** drawer/tab (`GET /api/v1/notifications`) lists chronological alerts (Selection Confirmed, Selection Changed, Moderation Approved/Rejected, Payout UTR Confirmed, T-2h Reminder) with **`Mark as read`** (`PATCH /api/v1/notifications/:id/read`).
  3. Notification Settings / Guidance Banner explicitly answers **"Where updates appear"**:
     - `"Important shift confirmations, check-in reminders, and payout alerts appear here in-app, via mobile push notifications (when enabled), and on WhatsApp (+91 ••••• •0001)."`
  4. **Push Permission Opt-In:**
     - Web: Non-intrusive banner `"Enable browser notifications for instant selection & payout alerts"` -> **`Enable Alerts`** (never auto-prompts on page load).
     - Android (`POST_NOTIFICATIONS` API 33+) & iOS (`UNUserNotificationCenter`): Prompts contextually after sign-in or first application, registering token via `POST /users/me/push-token` (or `/workers/me/push-token`) without crashing if Firebase/APNs is unavailable in local dev.
- **Double-Submit Prevention:**
  - All mutating CTAs (`Apply`, `Post Shift`, `Accept/Reject`, `Checkout`, `Report`, `Delete`) track `isSubmitting` state, disabling repeated clicks and showing clear progress label (`Applying…`, `Posting…`, `Saving…`).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Each independent section displays layout-stable skeleton placeholders matching exact final card dimensions (`PS-21`). In-progress action buttons show inline spinner + action verb (`Applying…`). |
| **Empty / Insufficient Data** | **Notification Center (0 items):** `"You're all caught up. Shift selections, reminders, and payout alerts will appear here."` |
| **Success / Confirmed** | Mark-as-read clears unread dot & decrements header badge immediately; push opt-in confirms `"Push alerts enabled for this device."` |
| **Error / Outage / Recovery** | **Section-Level Failure:** Compact card inside only the failed section: `"Couldn't load {SectionName} right now."` + **`Retry`** button. Sibling sections remain active. **Push Registration Failure:** Silent non-blocking fallback (`"In-app & WhatsApp alerts remain active; device push alerts could not be registered right now."`). |
| **Offline** | Global sticky banner at top of viewport (`navigator.onLine === false` / network listener): `"You're offline. Showing available data—actions will resume once you're back online."` + **`Retry Connection`**. |
| **Permission Denied** | **OS Push Permission Denied:** Subtle settings card `"Device push notifications are blocked in browser/device settings. You'll still receive updates in-app and via WhatsApp."` |
| **Disabled / Gated** | Mutating buttons enter `disabled` (`aria-busy="true"`) during active requests to prevent duplicate submissions. |

#### 3. Exact User-Facing Copy
- Where Updates Appear Guidance: **`"Where your updates appear"`** — `"Shift confirmations, moderation decisions, and payout receipts appear in your Notification Center, via device push alerts (if enabled), and on WhatsApp/SMS."`
- Section Error: **`"Unable to load {sectionName}."`** + CTA **`"Retry"`**
- Offline Banner: **`"No internet connection. Reconnect to load new shifts or submit actions."`** + CTA **`"Retry"`**
- In-Progress Buttons: **`"Applying…"`**, **`"Posting shift…"`**, **`"Confirming…"`**, **`"Submitting…"`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Notification Center opens as full-screen sheet/route; offline banner wraps cleanly with `Retry` button below or right-aligned (`min-h-[44px]`).
- **`768px` / `1440px`:** Notification Center opens as `400px` right-side drawer (`role="dialog"` on Web) with sticky header and `Mark all read` / individual `Mark read` controls.

#### 5. Accessibility & Theme/Motion Specifications
- Header bell button has `aria-label="Notifications, {unreadCount} unread"` and restores focus on drawer close.
- Offline banner uses `role="status"` + `aria-live="polite"`; section errors use `role="alert"` within the failed section.
- Skeleton pulse disabled under `prefers-reduced-motion`.

---

### `PS-15` · P1 · Admin review

#### 1. Annotated User Flow
- **Admin Operations Console (`/admin`, restricted to `ADMIN` role):**
  1. **Queue Priority Navigation:**
     - Default landing tab highlights **Priority Review Queue** with live unread counts:
       1. **`Pending KYC ({n})`** (Workers & Businesses)
       2. **`Flagged Shifts ({n})`** (Moderation queue)
       3. **`Listing Reports ({n})`** (`OPEN` reports from `PS-17`)
       4. Secondary tabs: `Disputes & Payouts`, `Cities & Surge`, `Config`.
  2. **KYC Queue & Accessible Evidence Viewer Modal:**
     - Reviewer clicks **`Inspect Documents`** on a `PENDING_REVIEW` worker or business row.
     - Opens **Evidence Viewer Modal** (`role="dialog"`, `aria-modal="true"`, `Escape` closes, focus moves into modal header and restores to `Inspect Documents` button on close).
     - Viewer fetches protected KYC media via authenticated `fetch(..., { credentials: 'include' })` -> Blob ObjectURL (never unauthenticated `<img src>`):
       - Displays ID Front + Selfie (or Business GST Certificate) side-by-side.
       - **Zoom Toolbar:** **`-`**, **`100%`**, **`150%`**, **`200%`**, **`+`**, **`Reset`** (`min-h-[44px]` keyboard-focusable buttons).
       - **Legacy / Missing Vault Fallback (`410`):** Shows `"Legacy document unavailable — requester must re-upload"` instead of broken image.
  3. **Approve vs. Reject Hierarchy & Rejection Reason Form:**
     - **Approve:** Primary Emerald button **`Approve Verification`**.
     - **Reject:** Secondary/Destructive outline button **`Reject with Reason`** -> expands/focuses structured Rejection Form:
       - Preset reason chips/radio (`Blurry or unreadable ID`, `Selfie mismatch / poor lighting`, `Underage (<18)`, `GSTIN / business mismatch`, `Incomplete document`)
       - Required editable **`Reviewer note (visible to user)`** (`<textarea>` pre-filled by preset, non-empty validation enforced on submit).
       - **`Confirm Rejection`** button (`#B91C1C` / `#FFFFFF`).
  4. **Decision History Timeline:**
     - Expandable/visible **`Decision History`** panel on each KYC item rendering `KycDecisionLog` entries (`Decision`, `Reason Code`, `Reviewer Note`, `Timestamp`).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Queue table shows 5 fixed-height row skeletons (`h-16`). Evidence Viewer shows `"Loading encrypted KYC documents…"` spinner inside fixed `min-h-[320px]` image frame. |
| **Empty / Insufficient Data** | **`Pending KYC (0)`:** `"All caught up—no pending worker or business verifications in queue."` **Decision History (0):** `"No prior review decisions recorded for this submission."` |
| **Success / Confirmed** | Approve/Reject updates queue count immediately, appends new entry to Decision History, and shows `"Decision saved & user notified."` (`aria-live="polite"`). |
| **Error / Outage / Recovery** | **Missing Rejection Note:** Inline validation error `"Please select or enter a clear rejection reason before rejecting."` **Image Fetch Error (`410` / `500`):** `"Could not load encrypted evidence (`LEGACY_REUPLOAD_REQUIRED` or transient vault error)."` + **`Retry Load`**. |
| **Offline** | Queue actions (`Approve`, `Reject`, `Resolve Report`) disabled with offline alert. |
| **Permission Denied** | Non-admin user visiting `/admin` sees `PS-02` Access Denied screen (never renders PII or KYC queue). |
| **Disabled / Gated** | `Confirm Rejection` disabled until `reviewerNote.trim().length > 0` (or shows inline validation on click). |

#### 3. Exact User-Facing Copy
- Priority Tabs: **`"Pending KYC ({count})"`**, **`"Flagged Shifts ({count})"`**, **`"Listing Reports ({count})"`**
- Viewer Controls: **`"Zoom Out"`**, **`"100%"`**, **`"150%"`**, **`"200%"`**, **`"Zoom In"`**, **`"Reset Zoom"`**, **`"Close Viewer"`**
- Approve / Reject Buttons: **`"Approve Verification"`**, **`"Reject with Reason"`**, **`"Confirm Rejection"`**
- Preset Rejection Reasons:
  - `"Blurry or unreadable ID document"`
  - `"Selfie mismatch or poor lighting"`
  - `"Applicant appears under 18 years old"`
  - `"GSTIN or business registration mismatch"`
- Missing Note Error: **`"A rejection reason is required so the user knows what to fix and resubmit."`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Small-screen Admin navigation replaces rigid horizontal tab overflow with a **wrapping pill strip (`flex-wrap gap-2`) + compact Queue Selector dropdown**, ensuring zero horizontal scroll (`overflow-x-hidden`). Queue rows render as stacked cards (`Applicant`, `Type`, `Submitted Time`, `Inspect Docs` full-width `min-h-[44px]`). Evidence Viewer fills `100vw × 100dvh` as a scrollable modal with stacked ID/Selfie frames and wrap-safe zoom toolbar.
- **`768px`:** 2-column wrapping tab bar; Evidence Viewer `max-w-[90vw]` with side-by-side ID/Selfie frames.
- **`1440px`:** Persistent `240px` Admin sidebar + `max-w-[1280px]` workspace; Evidence Viewer `max-w-[960px]` with side-by-side frames on left and Decision Form + History on right.

#### 5. Accessibility & Theme/Motion Specifications
- Evidence Viewer Modal: `role="dialog"`, `aria-modal="true"`, `aria-labelledby="evidence-viewer-title"`, `Escape` closes modal, Tab cycles strictly inside modal, closing restores focus to exact `Inspect Documents` button.
- Zoom buttons expose `aria-pressed` (for `100%`/`150%`/`200%`) and `aria-label`; zoomed image container is keyboard-scrollable (`tabIndex={0}`).
- Decision History rendered as semantic `<ol>` timeline.

---

### `PS-16` · P1 · Responsive accessibility

#### 1. Annotated User Flow
- **Cross-Platform Accessibility & Responsive Verification Journey:**
  1. **Web (`/` through `/admin`, `/support`, `/delete-account`):**
     - Keyboard-only user tabs cleanly through top nav, forms, modals, and drawers with high-visibility `2px` Emerald focus ring (`focus-visible:ring-2`).
     - Screen-reader user (NVDA / VoiceOver) hears explicit `<label htmlFor>` labels, hint + error descriptions (`aria-describedby`), polite status updates (`aria-live="polite"`), and urgent form errors (`role="alert"`).
     - Browser zoomed to **200%** at `360px`, `390px`, `768px`, and `1440px` exhibits **zero horizontal scroll** and **zero clipped button/card text**.
  2. **Android (Jetpack Compose) & iOS (SwiftUI):**
     - TalkBack / VoiceOver announces section headings (`.heading()` / `.isHeader`), icon-only buttons (`contentDescription` / `.accessibilityLabel`), and combined shift card summaries.
     - OS Font Size / Dynamic Type at **200% (`AX3` / `fontScale = 2.0f`)** reflows text vertically (`lineLimit(nil)`, `fixedSize(horizontal: false, vertical: true)`) with `imePadding()` keeping active inputs visible above the soft keyboard.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Loading regions announce `"Loading…"` via `aria-busy="true"` / `accessibilityLabel` without stealing focus. |
| **Empty / Insufficient Data** | Empty-state illustrations marked decorative (`aria-hidden="true"` / `contentDescription = null`), paired with clear heading & primary recovery action. |
| **Success / Confirmed** | Confirmation banners use `aria-live="polite"` (`role="status"`) and maintain `>= 4.5:1` contrast (`#002109` on `#C5FFC9`). |
| **Error / Outage / Recovery** | Every invalid field sets `aria-invalid="true"`, `aria-describedby="<field>-error"`, and renders error `<p id="<field>-error" role="alert">` in `#B91C1C` (light) / `#FCA5A5` (dark). Focus moves to first invalid input on form submit failure. |
| **Offline** | Offline alert uses `role="status"` (`aria-live="polite"`), high contrast `#2A1700` on `#FFDDB8`. |
| **Permission Denied** | Denial explanations clearly state what permission was denied and provide an accessible `44px`/`48dp` recovery button. |
| **Disabled / Gated** | Prefer `aria-disabled="true"` with tooltip/helper text explaining *why* an action is gated rather than silent unexplainable disabled controls. |

#### 3. Exact User-Facing Copy & Token Specifications
- Contrast Fix (`web/tailwind.config.ts`, `Theme.kt`, `PartShiftTheme.swift`):
  - **`light-on-surface-variant`: `#52525B`** (replaces `#71717A` which fails 4.5:1 on `#F7F8FA` at `4.46:1`; `#52525B` achieves **`6.57:1`** on `#F7F8FA` and **`7.02:1`** on `#FFFFFF`).
  - **Light inline error text:** `#B91C1C` (`5.9:1` on `#F7F8FA`).
  - **Dark `on-surface-variant`:** `#A1A1AA` (`7.3:1` on `#1B1D1F`).
- Focus Ring Class (Web): `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary focus-visible:ring-offset-2`
- Touch Target Minimums:
  - Web: `min-h-[44px]` (buttons, tabs, chips, nav links; checkboxes/radios wrapped in `44px` label hit area).
  - Android: `Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)`.
  - iOS: `.frame(minWidth: 44, minHeight: 44)` / `.contentShape(Rectangle())`.

#### 4. Responsive Layout Rules
- **`360px`:** Strict single-column stacking; max 1 primary CTA per row; zero fixed-width tables without `overflow-x-auto` wrapper on explicit data tables only (prefer stacked cards below `768px`).
- **`390px`:** `16px` page gutters; bottom sheet/modal padding `16px`.
- **`768px`:** 2-column grid for forms and cards; tab bars wrap gracefully (`flex-wrap`).
- **`1440px`:** `240px` sidebar + `max-w-[1280px]` workspace; line lengths capped at `65–75ch` on prose pages (`/privacy`, `/terms`, `/how-it-works`).

#### 5. Accessibility & Theme/Motion Specifications
- Verified at `360px`, `390px`, `768px`, `1440px` with `200%` text scaling enabled and software keyboard open.
- Zero `placeholder`-only inputs; every input has visible persistent `<label htmlFor>`.

---

### `PS-17` · P1 · Support and public information

#### 1. Annotated User Flow
- **Public Destinations (Web Routes + Mobile Web/In-App Views):**
  1. **`/how-it-works`:** 6-step Worker & Employer visual guide (Verify -> Discover/Post -> Apply/Select -> On-Site Check-In -> Settle via Razorpay -> Payout UTR) + direct role CTAs.
  2. **`/support`:** Searchable/grouped FAQ (OTP Sign-In, 18+ KYC, Applications & Standby, Check-In Geofence, GST & Payout UTR), approved contact info (`support@partshift.in`, hours), and **Interactive Contact Support Form** (`POST /api/v1/public/support` -> returns `SupportTicket.referenceCode` `PS-SUP-XXXXXX`).
  3. **`/privacy`:** Approved Privacy Policy detailing AES-256-GCM KYC encryption, private storage retention, and `/delete-account` rights.
  4. **`/terms`:** Approved Terms of Service detailing 18+ worker eligibility, verified employer rules, post-shift payment terms, and no-show/dispute policy.
- **Contextual Help Placement (Where Users Get Stuck):**
  - Sign-In (`/` & `/admin-login`): **`Need help signing in?`** -> `/support#auth-help` (or `/support#signin`)
  - Verification / KYC: **`Verification photo & GST tips`** -> `/support#kyc-help` (or `/support#kyc`)
  - Applications & Check-In: **`How selections & check-in work`** -> `/support#applications-help` (or `/support#applications`)
  - Persistent Footer (all public & portal shells): `/how-it-works`, `/support`, `/privacy`, `/terms`, `/delete-account`.
- **Report Listing Flow (Web, Android, iOS — Shift Details):**
  1. User taps **`Report Listing`** on Shift Details.
  2. Opens **Report Listing Modal/Sheet** (`role="dialog"`):
     - Reason Category radio/select: `Misleading pay or hours`, `Suspicious or unsafe venue`, `Duplicate or spam listing`, `Off-platform payment request`, `Other`.
     - Optional Details textarea (`max 500 chars`).
     - **`Submit Report`** (`POST /api/v1/shifts/:id/report`).
  3. Confirmation state displays receipt + **`Back to Shift`**; prevents duplicate open reports by same user on same shift cleanly.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | `Submit Report` / `Send Support Request` shows `Submitting…` (`aria-busy="true"`) preventing duplicate ticket creation. |
| **Empty / Insufficient Data** | Reason radio unselected -> inline validation `"Select a reason for reporting this listing."` Support form validates Contact (email/phone) + Message before submit. |
| **Success / Confirmed** | **Report Listing:** Emerald confirmation inside modal: `"Report Submitted — Our Trust & Safety team will review this listing."` + **`Done`** button. **Contact Support:** `"Support Request Received · Ticket {referenceCode}. We'll reply to {contact}."` |
| **Error / Outage / Recovery** | **Duplicate Open Report (`409`):** `"You've already reported this listing. Our Trust & Safety team is reviewing it."` **Network / `5xx`:** Preserves typed details + displays `"Could not submit your report. Please try again."` + **`Retry Submit`**. |
| **Offline** | `"You're offline. Reconnect to submit a report or support message."` Static `/privacy`, `/terms`, `/how-it-works` remain readable if cached. |
| **Permission Denied** | Unauthenticated click on `Report Listing` prompts sign-in with `?next=` preservation (`PS-04`). |
| **Disabled / Gated** | Submit button disabled during active request (`isSubmitting`). |

#### 3. Exact User-Facing Copy
- Contextual Help Links: **`"Need help signing in?"`**, **`"Verification help"`**, **`"Application & check-in help"`**
- Approved Support Contact: **`"support@partshift.in"`**
- Report Listing Trigger: **`"Report Listing"`**
- Report Listing Modal Title: **`"Report this shift listing"`**
- Report Reason Options: `"Misleading pay or shift hours"`, `"Unsafe or suspicious venue"`, `"Spam or duplicate listing"`, `"Asked for off-platform payment or deposit"`, `"Other concern"`
- Report Confirmation: **`"Thank you — report received"`** — `"Our Trust & Safety team has received your report and will review this listing."`
- Duplicate Report Copy: **`"You've already submitted an open report for this listing."`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** `/support`, `/privacy`, `/terms`, `/how-it-works` render single-column prose (`max-w-full`, `16px` margins) with always-visible expanded FAQ cards (with direct anchor IDs `#signin` / `#auth-help`, `#kyc` / `#kyc-help`, `#applications` / `#applications-help`, `#payouts` / `#payouts-help`); footer links wrap in a clean 2-column grid. Report Listing opens as bottom sheet / full-width modal.
- **`768px` / `1440px`:** `/support` uses 2-column layout (expanded FAQ cards left, Contact Support form right); `/privacy` and `/terms` cap prose width at `max-w-[72ch]` for optimal readability.

#### 5. Accessibility & Theme/Motion Specifications
- Expanded FAQ cards use semantic `<article>` containers with `<h2>` headings and `scroll-mt-24` anchor offsets on both primary and alias IDs (`#signin` / `#auth-help`, `#kyc` / `#kyc-help`, `#applications` / `#applications-help`, `#payouts` / `#payouts-help`) so contextual deep links jump cleanly beneath the sticky header.
- Report Listing modal obeys `role="dialog"`, `aria-modal="true"`, `Escape` close, and focus restoration to `Report Listing` link.
- Legal & Support links maintain `>= 44px` vertical tap padding on mobile footers.

---

### `PS-18` · P1 · API contract

**No UI/UX worklist deliverables (`—`).** *(`contracts/openapi.yaml` and `contracts/verify-contract.mjs` route/schema parity only.)*

---

### `PS-19` · P1 · Moderation and forecasts

#### 1. Annotated User Flow
- **Employer Shift Moderation States (Web `/business`, Mobile Employer):**
  1. Employer submits shift (`POST /shifts`).
  2. **Clean (`ALLOW` -> `OPEN`):** Displays **`Published`** (`"Visible to verified workers nearby."`).
  3. **Flagged (`FLAG_REVIEW` -> `MODERATION_PENDING`):** Displays **`Under Review`** (`"Your shift is pending Trust & Safety review and is hidden from discovery until approved."`). Shift never appears in `/shifts/feed` until Admin approves (`OPEN`).
  4. **AI Service Outage (`UNAVAILABLE_RETRY` -> `MODERATION_PENDING`):** Displays **`Moderation Check Delayed`** warning card:
     - Explains screening could not complete automatically and the post is **safely held out of discovery** (never silently auto-published unscreened).
     - Offers **`Retry Screening`** button (`POST /api/v1/shifts/:id/retry-moderation`).
     - If retry succeeds -> transitions live to `Published` (`OPEN`) or `Under Review` (`FLAG_REVIEW`). If still unavailable -> remains queued for manual Ops review.
- **City-Evidence-Gated Demand Forecasts (Web `/admin` & `/business`):**
  1. `GET /api/v1/admin/surge-forecast?city=<cityName>` checks `historicalShiftCount >= 10` for the selected city.
  2. **When `evidenceStatus === 'INSUFFICIENT_CITY_DATA'` (`historicalShiftCount < 10`):**
     - UI **never** renders synthetic multipliers (zero hardcoded `Fri 1.25x / Sat 1.62x / Sun 1.78x` cards).
     - Renders an honest **Insufficient City Data** empty/evidence card explaining exact progress (`"{historicalShiftCount} of 10 completed shifts recorded in {cityName}"`).
  3. **When `evidenceStatus === 'READY'` (`historicalShiftCount >= 10`):**
     - Displays city-scoped demand multipliers with explicit source badge (`"Based on {historicalShiftCount} historical shifts in {cityName}"`).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | `Retry Screening` button shows `Re-checking moderation…` (`aria-busy="true"`). Forecast panel shows fixed-height `h-32` skeleton while city evidence loads. |
| **Empty / Insufficient Data** | **Forecast (`INSUFFICIENT_CITY_DATA`):** Neutral card (`#F0F1F3` light / `#292C30` dark) with chart-off icon: `"Insufficient city-specific shift history for demand forecast"` + progress count (`"{historicalShiftCount}/10 completed shifts in {cityName}"`). |
| **Success / Confirmed** | **Published (`OPEN`):** Emerald pill `"Published"`. **Retry Recovered (`OPEN`):** Banner `"Screening passed — your shift is now Published."` **Evidence-Backed Forecast (`READY`):** Displays city name, sample count, and 7-day breakdown. |
| **Error / Outage / Recovery** | **Moderation Service Unavailable (`UNAVAILABLE_RETRY`):** Amber warning card `"Moderation Check Delayed"` with **`Retry Screening`** button and `"Or wait for manual Trust & Safety review"` note. **Retry Still Unavailable:** `"Automated screening is still unavailable. Your shift remains safely queued for manual Ops review."` |
| **Offline** | `Retry Screening` disabled with offline alert. |
| **Permission Denied** | Non-owner calling `retry-moderation` receives `403`. |
| **Disabled / Gated** | `Retry Screening` button only rendered when `shift.moderationStatus === 'UNAVAILABLE_RETRY'`. Forecast multipliers completely suppressed when `historicalShiftCount < 10`. |

#### 3. Exact User-Facing Copy *(verbatim alignment with `SPEC.md` Section 2.4)*
- `OPEN`: **`"Published"`** — `"Visible to verified workers nearby."`
- `MODERATION_PENDING` (`FLAGGED`): **`"Under Review"`** — `"Your shift is pending Trust & Safety review and is hidden from discovery until approved."`
- `MODERATION_PENDING` (`UNAVAILABLE_RETRY`): **`"Moderation Check Delayed"`** — `"Automated screening was unavailable. Retry screening or wait for manual Ops review."` + CTA **`"Retry Screening"`**
- `BLOCKED`: **`"Blocked"`** — `"{moderationReason}"`
- Forecast Insufficient Data: **`"Insufficient city-specific shift history for demand forecast"`** — `"At least 10 historical shifts in {cityName} are required before surge multipliers are shown ({historicalShiftCount} recorded so far)."`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Moderation status banner stacks badge + explanation + `Retry Screening` full-width button (`min-h-[44px]`). Forecast card stacks city selector above single-column evidence notice.
- **`768px` / `1440px`:** Inline status banner above shift card header; forecast evidence card sits in 2-column Admin analytics grid alongside city selector.

#### 5. Accessibility & Theme/Motion Specifications
- Moderation state transitions on `Retry Screening` announce via `aria-live="polite"`.
- Forecast suppression does not leave dead empty chart containers (`aria-hidden` placeholders removed); replaces chart with clean semantic text card.

---

### `PS-20` · P1 · Mobile employer coverage

#### 1. Annotated User Flow
- **Native Employer Coverage (Android `PartShiftApp.kt` & iOS `BusinessManagerView.swift`):**
  1. **Employer Navigation:** `Roster & Shifts` | `Post Shift` | `Applicants` | `Billing & Payouts` | `Venues & Settings`.
  2. **Post Shift & Applicant Queue on Mobile:**
     - Native **Post Shift** sheet uses business venues, date/time pickers, `shift.timezone`, headcount, pay rate, and `PS-06` Review Summary.
     - Native **Applicant Queue** lets managers `Shortlist`, `Accept`, `Standby`, `Reject`, or `Release Spot` with live `filledHeadcount / requiredHeadcount` sync (`PS-09`).
  3. **Production Checkout vs. Sandbox Checkout Distinction:**
     - `checkout-order` returns `order.mode`:
       - **`order.mode === 'live'`:** Opens Razorpay mobile SDK / hosted Razorpay Checkout URL -> captures real `razorpay_payment_id` + `razorpay_signature` -> verifies via `/verify-checkout` -> displays **`Funds Captured · Processing Transfer`** -> **`Confirmed Payout · UTR: <utr>`** (or **`Transfer Failed`** + **`Retry Transfer`**). Zero sandbox confirmation buttons!
       - **`order.mode === 'sandbox'` (Debug builds only):** Shows explicit amber **`Sandbox Test Mode`** badge before sandbox confirmation.
  4. **On-Site Attendance Kiosk & Worker Check-In (Retained Flows):**
     - **Employer Kiosk Sheet:** Requests rotating token (`GET /attendance/shifts/:shiftId/token`), displays large `JetBrains Mono` **4-digit OTP** + **QR Code**, and a live **`Expires in 58s`** countdown bar that auto-refreshes before reaching `0s` (with manual **`Refresh Code`** fallback on weak network).
     - **Worker Check-In (`CameraDialogs.kt` / `CameraSheets.swift`):** Checks Camera + Precise GPS permissions first (`PS-07`). Outside geofence shows exact distance error (`"You are 240m away. Move within 100m of {venueName} to check in."`).

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Kiosk QR/OTP sheet shows `200px × 200px` skeleton square + `h-10` OTP placeholder while fetching token. Checkout sheet shows `Preparing Razorpay Checkout…`. |
| **Empty / Insufficient Data** | `"No active shifts today. Post a shift or check upcoming dates."` |
| **Success / Confirmed** | **Kiosk Token Active:** High-contrast white card for QR scannability (even in dark mode!) + 4-digit OTP + emerald countdown bar (`Refreshes in 42s`). **Payout Confirmed:** `"Confirmed Payout · UTR: <utr>"` + Invoice # badge. |
| **Error / Outage / Recovery** | **Kiosk Token Expired / Network Stall:** QR dims with overlay `"Code expired — Tap to refresh"` + **`Refresh Code`** (`48.dp`/`44pt`). **Payment Failed:** `"Payment Failed — Retry Checkout"` with `failureReason`. **Stale / Outside Geofence GPS:** `"GPS reading is stale or outside the {radius}m check-in zone ({distance}m away). Refresh GPS and try again."` |
| **Offline** | Kiosk warns `"Offline — QR/OTP codes cannot refresh until connection returns."` Checkout & Applicant decisions disabled cleanly. |
| **Permission Denied** | **Camera Denied:** `"Camera permission is needed to scan the shift QR code. You can also enter the 4-digit check-in code below or enable Camera in Settings."` **Location Denied:** `"Precise location is required to verify you're at the venue."` + **`Open Settings`**. |
| **Disabled / Gated** | Sandbox/Quick Settle controls **removed** from release builds and when `order.mode === 'live'`. |

#### 3. Exact User-Facing Copy
- Sandbox Badge (debug + sandbox only): **`"Sandbox Test Mode — No real money charged"`**
- Live Checkout Button: **`"Pay ₹{amount} via Razorpay"`**
- Kiosk Token Countdown: **`"Code refreshes automatically in {seconds}s"`**
- Kiosk Expired Overlay: **`"Check-in code expired"`** -> CTA **`"Refresh Code"`**
- Camera Denied Fallback: **`"Camera access denied"`** — `"Enable camera in Settings to scan QR, or enter the 4-digit code shown by your manager."`
- Geofence Distance Error: **`"Outside check-in zone ({distanceMeters}m away)"`** — `"Move within {geofenceRadius}m of {venueName} and tap Check Location Again."`

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Kiosk QR card uses `max-w-[240px] aspect-square` on crisp white `#FFFFFF` backing pad (`p-4 rounded-2xl`) with 4-digit OTP directly beneath (`32sp JetBrains Mono`). Employer bottom bar stays `<= 5` items with `48.dp`/`44pt` targets.
- **`768px` (iPad / Foldable):** Split roster list (left) + live Kiosk / Applicant detail pane (right).
- **`1440px`:** Uses Web Business Portal (`PS-03`, `PS-06`, `PS-13`).

#### 5. Accessibility & Theme/Motion Specifications
- QR code container keeps white background (`#FFFFFF`) even in dark theme so optical scanners read reliably, with `contentDescription` / `accessibilityLabel="Shift check-in QR code"` and text alternative (`"4-digit check-in code: 4 8 2 9"`).
- Countdown timer updates visually without firing continuous TalkBack/VoiceOver announcements every second (only announces `"Check-in code refreshed"` on rotation and `"Code expired"` at `0s`).
- Respects `LocalReduceMotion` / `accessibilityReduceMotion` on countdown progress bar and sheet transitions.

---

### `PS-21` · P2 · Theme and motion

#### 1. Annotated User Flow
- **Persisted Theme Selection (Web, Android, iOS):**
  1. User toggles Theme (`System` | `Light` | `Dark`) in header/Profile Settings.
  2. **Web (`layout.tsx` + `ThemeToggle`):** Writes `localStorage['partshift-theme']`. On page load/reload, an inline pre-hydration `<script>` applies `.dark` class on `<html>` *before* first paint -> **zero flash of wrong theme (FOWT)**.
  3. **Android (`Theme.kt` + `SessionStore`):** Persists `SYSTEM` | `LIGHT` | `DARK` in `SharedPreferences` and passes resolved `darkTheme` to `PartShiftTheme(darkTheme = ...)`.
  4. **iOS (`PartShiftTheme.swift`):** Persists `@AppStorage("themeMode")` (`system` | `light` | `dark`), applies `.preferredColorScheme(...)`, and maps `StitchColors` via adaptive `Color(uiColor: UIColor { traits in ... })` so both dark (`#101112` / `#1B1D1F` / `#35B87F`) and light (`#F7F8FA` / `#FFFFFF` / `#16804D`) render natively.
- **Reduced Motion, Blur Restraint & Layout-Stable Skeletons:**
  1. **Reduced Motion:** CSS `@media (prefers-reduced-motion: reduce)` disables all keyframe animations (`animate-pulse`, `animate-spin` slowed/static, transitions `0ms`). Android checks `Settings.Global.ANIMATOR_DURATION_SCALE == 0f` / `LocalReduceMotion`; iOS checks `@Environment(\.accessibilityReduceMotion)`.
  2. **Blur Restraint:** `.liquid-glass-subtle` (`backdrop-filter: blur(18px)`) is restricted strictly to **sticky top headers, bottom navbars, and search/filter bars** — **never** applied to scrolling shift list cards or long tables. Under `prefers-reduced-motion: reduce`, blur drops to `backdrop-filter: none` with solid `95%` surface background.
  3. **Layout-Stable Skeletons:** Every async list/panel reserves exact final dimensions (`ShiftCardSkeleton`: `h-[144px]`; `KpiCardSkeleton`: `h-[96px]`; `ApplicantRowSkeleton`: `h-[84px]`) -> **CLS <= 0.02** on hydration.

#### 2. Screen States Matrix

| State | Visual & Behavioral Specification |
|---|---|
| **Loading / Skeleton** | Fixed-dimension neutral blocks (`#F0F1F3` light / `#292C30` dark, `rounded-xl`). Gentle shimmer/pulse when motion allowed; static muted fill when `prefers-reduced-motion: reduce`. |
| **Empty / Insufficient Data** | Theme toggle defaults cleanly to role-appropriate system default (`Light` on Business/Admin Web, `Dark` on Worker Mobile, or `System` OS setting) until overridden. |
| **Success / Confirmed** | Switching theme updates surfaces instantaneously (`150ms` cross-fade when motion enabled, `0ms` instant switch under reduced motion) and persists across reload/relaunch. |
| **Error / Outage / Recovery** | If `localStorage` is blocked (private browsing), ThemeToggle falls back gracefully to in-memory state without throwing or breaking page hydration. |
| **Offline** | Theme switching works 100% client-side offline. |
| **Permission Denied** | N/A |
| **Disabled / Gated** | Heavy backdrop blur disabled automatically on reduced-motion / low-power settings and strictly omitted from scrolling feed cards. |

#### 3. Exact User-Facing Copy
- Theme Selector Label: **`"Appearance"`**
- Options: **`"System"`**, **`"Light"`**, **`"Dark"`**
- Toggle Accessible Label: **`"Switch color theme, currently {System | Light | Dark}"`**

#### 4. Responsive Layout Rules
- **`360px` / `390px`:** Theme switcher sits in Profile / Settings as a 3-option segmented control (`System` | `Light` | `Dark`, each `min-h-[44px]`/`48.dp`) and as a compact `44px × 44px` icon button in the Web header.
- **`768px` / `1440px`:** Theme toggle sits in top header bar next to Notifications (`44px × 44px` button) and inside Profile/Account Settings.

#### 5. Accessibility & Theme/Motion Specifications
- **Light Surface Palette:** `background: #F7F8FA`, `surface: #FFFFFF`, `surface-elevated: #F0F1F3`, `outline: #E4E4E7`, `on-surface: #18181B`, `on-surface-variant: #52525B`, `primary: #16804D`, `on-primary: #FFFFFF`.
- **Dark Surface Palette:** `background: #101112`, `surface: #1B1D1F`, `surface-elevated: #292C30`, `outline: #303236`, `on-surface: #F5F5F5`, `on-surface-variant: #A1A1AA`, `primary: #35B87F`, `on-primary: #101112`.
- **Motion Tokens:**
  - `state-change`: `150ms ease-out` -> `0ms` under reduced motion
  - `surface-enter`: `250ms cubic-bezier(0.2, 0, 0, 1)` -> `0ms` opacity swap under reduced motion
  - `surface-exit`: `150ms cubic-bezier(0.3, 0, 1, 1)` -> `0ms` under reduced motion
  - `confirmation`: `300ms cubic-bezier(0.22, 1, 0.36, 1)` -> static icon + text under reduced motion
- **Skeleton Dimensions Table (Zero CLS):**

| Component | Mobile (`360px`/`390px`) | Desktop (`768px`/`1440px`) |
|---|---|---|
| Shift Discovery Card | `w-full min-h-[144px] rounded-xl` | `min-h-[156px] rounded-xl` |
| Portal KPI Card | `w-full h-[88px] rounded-xl` | `h-[96px] rounded-xl` |
| Applicant / Payout Row | `w-full min-h-[96px] rounded-xl` | `h-[76px] rounded-xl` |
| KYC Evidence Frame | `w-full h-[240px] rounded-xl` | `h-[320px] rounded-xl` |
