# PARTSHIFT — Master Product Requirements & Developer Handover

**Version:** 2.0 (Final Audit & Cross-Platform Handover)  
**Target Stack:** React Native + Expo + TypeScript (Expo Router, React Native Reanimated) for iOS & Android; Responsive Web (Desktop, Tablet, Mobile).  
**Visual System:** Obsidian Green (`DESIGN.md`, `tailwind.config.js`, `components/*.html`), selective Liquid Glass (`liquid-glass-subtle`) on navigation/headers/filters, solid high-contrast surfaces for job cards, tables, and financial figures.

---

## 1. Platform & Role Coverage
Every role has complete, native-pattern journeys across all three platforms:
- **Worker** (Default: Dark Mode `#101112`): Native Android (M3), Native iOS (Apple HIG + Liquid Glass), Responsive Web (with explicit mobile-app handoff for geofenced QR/OTP attendance).
- **Business** (Default: Light Mode `#F7F8FA`): Native Android (M3), Native iOS (Apple HIG + Liquid Glass), Responsive Web.
- **Administrator** (Default: Light Mode `#F7F8FA`): Native Android (M3), Native iOS (Apple HIG + Liquid Glass), Responsive Web.
- **Public Website**: Responsive Web (Landing, For Workers/Businesses, How It Works & About, FAQ/Contact/Legal layouts).

---

## 2. Corrected Post-Shift Payment Model
PARTSHIFT does **not** require advance escrow funding at shift creation and does **not** operate a regulated wallet/escrow account:
1. Businesses post shifts **for free** (`Publish Shift`).
2. Workers apply or use Instant Book.
3. Businesses select workers where required.
4. Workers complete the shift (geofenced QR / 4-digit OTP).
5. Businesses approve attendance, paid hours, breaks, and overtime.
6. Businesses pay the completed shift invoice via supported payment-provider arrangement.
7. PARTSHIFT receives its platform success fee; worker wages settle to verified UPI IDs or bank accounts.
8. Both parties submit ratings and reviews.

### Distinct Financial States
- **Estimated Earnings** (advertised rate × scheduled hours)
- **Approved Wages** (verified hours + overtime − unpaid breaks)
- **Awaiting Employer Payment** (shift approved, invoice unpaid)
- **Payout Processing** (settlement initiated)
- **Settled Earnings** (credited to UPI/bank)
- **Failed Payout** (retry / update bank or UPI)
- **Disputed Payment** (payout on hold pending Admin review)

### Illustrative Invoice Calculation (Sample Only)
- **Gross Worker Wages:** `₹14,400.00`
- **Example Commission (8.5% · Illustrative):** `₹1,224.00`
- **Example GST on Commission (18% · SAC 998519):** `₹220.32`
- **Total Payable:** `₹15,844.32`

---

## 3. Unresolved Business Rules (Flagged for Product-Owner Approval)
1. **Payment Provider & Settlement Model:** Confirm exact payment-aggregator / split-settlement partner and SLA.
2. **Commission & Tax Rates:** Confirm final platform commission % (8.5% is illustrative) and GST SAC code.
3. **Instant Book Eligibility:** Confirm whether Instant Book is open to all 18+ KYC-verified workers or gated by reliability tier.
4. **Cancellation & Dispute Policies:** Confirm T-2h lock-in penalty, backup worker dispatch rules, and no-show strike thresholds.
5. **Venue Geofence Radius:** Uses venue-configured radius (100m is an illustrative default only).
6. **Additional Production States:** See `screens/production-states/ProductionStates.html` for 9 proposed edge/error state groups requiring PO sign-off.
