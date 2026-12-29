# PartShift college release | 1–7 January 2027

Reviewed 29 December 2026 against c7941775. Status is local verification only.

## Before the presentation

1. From the Desktop project run `npm run start:college` in `backend`, then `npm run dev` in `web`. Open http://localhost:3000/admin-login. This backend uses `backend/prisma/college.db` on loopback. It creates the file once and preserves later entries. The separate `dev.db` contains fixtures. Never seed the college database. Add an actual service city through the admin console before onboarding businesses.
2. The local demo uses +91 94000 68436 as one shared admin identity. Keep TESTING=false and NEXT_PUBLIC_DEMO_MODE=false. Request a fresh code in the admin portal and enter it from the private interactive backend terminal. Keep the terminal off screen. Each code is single-use. Separate sessions share permissions and audit identity. Use named accounts for individual revocation and accountability before launch.
3. For student and employer sign-in, check Coexistence eligibility before changing the existing WhatsApp Business app registration for +91 94000 68436, verify ownership and approve the authentication template. Set OTP_MODE=live, OTP_PROVIDER=whatsapp_cloud and supply the Meta phone number ID, token, template name and language securely. This disables local owner codes too. Verify an independent admin delivery route such as SMS before switching. Do not rely on WhatsApp sending to its own sender number. Test receipt, expiry, resend, lockout and reuse rejection. Do not send secrets in chat.
4. Keep RAZORPAY_MODE=test. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET from the test environment. Use a reachable HTTPS test webhook endpoint at /api/v1/webhooks/payment-gateway and test linked accounts for Route. The provider checkout path uses the same API contract for both key types. Check the Test Mode label. Verify success, cancellation, failure, duplicate webhook handling and ledger reconciliation. No real funds should move.
5. Rehearse on each device. A verified employer posts a shift, a student finds and applies, the employer selects them, both see attendance and the employer completes test checkout. Check receipts, notifications, denial of unauthorized access and account deletion. Record each failure. The automated suite uses simulated providers.
6. Check the website and app contact links. PartShift operates online only.

## Costs and activation

| Service | Before spending | Potential charge |
|---|---|---|
| WhatsApp Cloud | Register sender and template, check test recipients | Delivered authentication messages, possible provider charges |
| MSG91 | Optional fallback only | SMS credits and applicable registration |
| Razorpay | Test keys and simulated payments | Live transaction fees, taxes and applicable Route charges |
| Infrastructure | Local app, PostgreSQL/PostGIS, Redis and isolated test storage | Hosting, database, backups, encrypted document storage, bandwidth and domain renewals |
| Distribution | Local device testing where available | Google Play registration and Apple Developer membership if needed |
| Location services and monitoring | Check actual provider and quotas | Usage exceeding included allowances |

## Live release

Use a separate production database and private secrets. Generate the PostgreSQL client, deploy migrations, verify PostGIS and rehearse backup restoration. Do not copy test accounts or transactions. Set production OTP delivery and remove local owner configuration. Switch the release environment as a unit to RAZORPAY_MODE=live with activated matching keys, webhook secret and live linked accounts. Restart the backend and rebuild any client with baked-in public keys. Keep the previous test environment separate. Do not release until provider and device checks pass.

## Hiring journey verification — 29 December 2026

The Chrome production build and Android debug APK used the local NestJS API with isolated SQLite fixtures. A local inbox replaced external OTP delivery. The backend issued and consumed fresh one-time codes with shared test login disabled. Verified fixture accounts already had KYC and an employer venue. No real provider or customer data was used.

- Chrome used separate employer and worker browser sessions. A new unverified business could not publish. A verified business published one opening. The worker applied, the employer received the application, and the worker saw confirmation without reloading. A separate run checked persistence after reload.
- Android passed the opt-in HiringJourneyTest on a disposable Pixel 9 emulator. The clean run started with no shifts and cleared app storage, then switched roles using four OTP logins. It ended with one FILLED shift, one CONFIRMED application and one occupied spot. The test requires verified fixtures, a QA API on host port 4000 and a test-only OTP inbox on host port 4328. Keep this inbox out of regular app deployments.
- New shifts default to employer selection. Enable Instant Book only when automatic confirmation is wanted.
- A regression check verifies that confirmed applications include the employer ID required by mobile clients. The backend passed 17 unit and 24 end-to-end tests. Contract verification passed for 75 routes.
- iOS received model and booking changes. Native iOS execution remains unverified. Live OTP delivery, real onboarding documents and physical device behavior remain separate checks.
