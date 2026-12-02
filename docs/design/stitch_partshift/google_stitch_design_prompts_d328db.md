
We are designing PartShift, an on-demand shift staffing platform connecting 18+ workers (students, unemployed individuals, job seekers, freelancers, and gig workers) with local businesses (hospitality, catering, events, retail, and logistics/warehouses).

There are 3 core surfaces in PartShift:
1. Worker Mobile App (Native iOS & Native Android)
2. Business Web Dashboard + Mobile On-Site Manager Mode (Website + iOS/Android)
3. Admin Panel & Operations Console (Website)

============================================================
END-TO-END SYSTEM WORKFLOW (HOW EVERYTHING CONNECTS)
============================================================
1. Onboarding & KYC:
   - Businesses register with phone OTP, company details/GSTIN, and set one or more venue locations with exact GPS pins and geofence boundaries.
   - Workers (18+ adults — no college ID required) register with phone OTP, upload government ID (Aadhaar or PAN), complete a live selfie liveness check to earn the "Verified Worker" badge, select work skills (catering service, event setup, billing, delivery, etc.), languages spoken, and weekly availability.
2. Shift Creation (Free for Businesses):
   - A business posts a shift with role details, required headcount, date, start/end time, hourly or fixed pay rate, dress code, instant-book option, and exact venue GPS pin.
   - Our AI & Trust Layer automatically screens new posts to block spam, off-platform phone numbers/solicitation, or below-minimum-wage listings.
3. Discovery & Matching:
   - Verified workers within the venue's radius see AI-ranked shifts in a live List and Map view and receive push/WhatsApp alerts. Workers apply with one tap (or auto-confirm if Instant Book is enabled).
4. Shortlisting & Confirmation:
   - The business reviews applicant profiles (Verified Worker badge, distance from venue, reliability score, past shift count, ratings, AI match %) and accepts the required headcount or puts extra applicants in a Standby Pool.
   - Accepted workers receive automated reminders (24 hours and 2 hours before start) and confirm their attendance lock-in (and mark "En Route" when heading to the venue).
5. On-Site Attendance & Execution:
   - At shift start, the worker checks in only when BOTH checks pass: GPS geofence (within ~100m of the venue, rejecting mock GPS) AND scanning a rotating 60-second QR code or entering a 4-digit OTP displayed on the on-site manager's screen.
   - During the shift, the business sees a live roster (En Route, Checked In, Running Late) and can tap "Request Backup" to immediately alert standby and nearby verified workers if someone cancels last-minute.
   - At shift end, the worker checks out via geofence + QR/OTP, and the business reviews logged hours, adjusts any overtime, and approves completion with one click.
6. Settlement, Split Payout & Two-Way Ratings:
   - The business pays the total shift invoice (worker wages + platform success fee + GST on fee) via UPI, cards, or net banking.
   - PartShift executes automated split settlement: deducting its platform fee and routing net wages directly to each worker's verified UPI ID or bank account, generating GST invoices and worker payout receipts.
   - Both the business and worker rate and review each other, updating the worker's Reliability Score and tier.

============================================================
SURFACE A: WORKER MOBILE APP (iOS & ANDROID)
============================================================
All features and screens needed for the Worker App:
1. Authentication & Universal 18+ KYC:
   - Phone number OTP login/signup.
   - Aadhaar or PAN upload + live selfie liveness check + 18+ age verification -> unlocks "Verified Worker" badge.
2. Worker Profile & Availability:
   - Current work status tag (Student, Active Job Seeker, Freelancer/Gig Worker).
   - Skill tags (Hospitality, Catering, Retail, Billing, Event Setup, Logistics/Delivery).
   - Languages spoken, short bio, and interactive weekly availability calendar (toggle available days and time slots).
3. Shift Feed & Smart Filters:
   - Toggle between Live List View and Interactive Map View of nearby shifts.
   - Smart filters: distance radius, pay rate, job category, duration, and Instant-Book availability.
   - Shift cards show role, business name, venue distance, pay rate, dress code, spots left, and AI match percentage.
4. Shift Details, One-Tap Apply & Shift Management:
   - Apply with one tap, track application statuses (Applied, Shortlisted, Confirmed, Standby, Rejected).
   - Manage upcoming accepted shifts with T-24h and T-2h reminders, "Confirm Lock-In", and "I'm En Route" status toggle.
5. Geofenced Check-In / Check-Out (Anti-Proxy):
   - Shows live GPS distance relative to the venue's 100m geofence boundary.
   - Camera QR code scanner + fallback 4-digit OTP entry to check in and check out using the manager's rotating token.
6. Wallet & Instant UPI Payouts:
   - Real-time earnings tracker (settled balance + pending shifts), completed shift payout history, downloadable payout receipts, and linked UPI ID / bank account setup & verification.
7. Reliability Score & Reviews:
   - Reliability Score (0–100) with tier badge (Standard, Silver, Gold — unlocking early access to high-paying shifts) driven by punctuality, completion rate, and business ratings.
   - Post-shift two-way star rating & review screen, plus ability to raise a support/attendance dispute.

============================================================
SURFACE B: BUSINESS WEB DASHBOARD + ON-SITE MANAGER MODE
============================================================
All features and screens needed for Businesses (full Web Dashboard + compact On-Site Manager mode on iOS/Android):
1. Business Profile & Multi-Venue Setup:
   - Company profile, GSTIN billing verification, Pro Tier indicator.
   - Multi-branch / multi-venue management with map pin picker and configurable geofence radius (e.g., 50m–300m).
2. Fast Shift Posting & Templates:
   - Create single or bulk shifts (e.g., "Need 15 catering staff for Sunday wedding") in under 2 minutes.
   - Save/load shift templates, one-click clone for recurring weekend surges, and real-time feedback if the AI Trust Layer flags spam or below-minimum-wage rates.
3. Applicant Review & Instant Shortlisting:
   - Review applicant cards showing Verified Worker badge, distance from venue, past shift count, reliability score, ratings, and AI match score.
   - Accept individually, move to Standby Pool, reject, or enable Instant-Book / auto-approve for top-rated workers.
4. Live Roster & Standby Pool:
   - Real-time roster showing who is Confirmed, En Route, Checked In, Running Late, or Checked Out.
   - One-tap "Request Backup" button to broadcast urgent replacement alerts to standby and nearby verified workers.
5. On-Site Attendance Approval & Manager Kiosk:
   - Live screen displaying the rotating 60-second QR code and 4-digit OTP for workers to scan/enter at the venue.
   - Overtime minute adjustment controls (with reason note) and single-click shift completion approval.
6. Invoicing & Automated Split Payments:
   - Shift billing breakdown (Gross Worker Wages + Platform Success Fee + 18% GST on fee).
   - Pay per completed shift via UPI, cards, or net banking, triggering split payouts and downloadable GST tax invoices.
   - Post-shift worker rating and option to raise an attendance/no-show dispute.
7. Employer Analytics (Pro Tier):
   - Insights dashboard showing Shift Fill Rate %, Average Time-to-Hire, Peak Staffing Spend, and Repeat Worker Retention %.

============================================================
SURFACE C: ADMIN PANEL & OPERATIONS CONSOLE (WEBSITE)
============================================================
All features and screens needed for internal PartShift Operations:
1. KYC Verification Queue:
   - Review queue for Worker (Aadhaar/PAN + live selfie) and Business (GST/incorporation) submissions.
   - Shows OCR-extracted fields, liveness & face-match confidence scores, masked ID numbers, side-by-side document/selfie images, and Approve / Request Re-upload / Reject actions.
2. Dispute & No-Show Resolution:
   - Queue for attendance discrepancies, late check-ins, and payment holds, with controls to adjust approved hours, release/hold payouts, and issue strikes or suspend/ban accounts.
3. Commission & Pricing Engine:
   - Configure platform fee percentages by city, category, or surge window, set minimum hourly wage floors, and manage zero-fee promotional trials for pilot businesses.
4. City & Category Management:
   - Enable or disable launch cities, local zones, and job categories (with default dress codes and minimum wage rules).
5. AI & Trust Monitoring:
   - Moderation queue for shifts flagged by the AI Fake Job & Spam Detector (Approve or Block).
   - 7-day Demand Surge Prediction view showing expected demand multipliers by day/festival/weekend and recommended standby worker buffer %.
```
