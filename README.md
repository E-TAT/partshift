# PartShift — On-Demand Shift Staffing Platform

PartShift connects **verified 18+ workers** (students, job seekers, gig workers) with **businesses** (catering, events, retail, hospitality, logistics) through a unified backend serving:

- **Unified Backend (`backend/`)**: NestJS + TypeScript + PostgreSQL/Prisma + Socket.IO + Double-Entry Ledger + Geofenced QR/OTP Attendance + Split Settlement Sandbox
- **AI & Trust Service (`ai-service/`)**: Python FastAPI (Smart Candidate Matching, Fake Job & Spam Detection, Demand Surge Prediction, Dynamic Reliability Scoring, Document OCR/Liveness Scoring)
- **Web Platform (`web/`)**: Next.js App Router (Business Dashboard + Admin Operations Console + Live Manager QR/OTP Kiosk)
- **Native Android App (`android/`)**: Kotlin + Jetpack Compose + Material 3 (Worker App + Business On-Site Manager Mode)
- **Native iOS App (`ios/`)**: Swift + SwiftUI (Worker App + Business On-Site Manager Mode)

## College presentation

Run `npm run start:college` from `backend` and `npm run dev` from `web` in separate terminals. See [the presentation checklist](docs/college-release.md). This uses a separate persistent SQLite database with no sample accounts. Keep the backend terminal private.

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` (or use defaults in local dev).
2. Start optional Docker services (`Postgres + PostGIS`, `Redis`, `MinIO`):
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```
   > Note: The backend is also configured to run cleanly in local development with SQLite/in-memory fallback if Docker/PostgreSQL is not started yet.
3. Start AI Service (`http://localhost:8000`):
   ```bash
   cd ai-service
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```
4. Start Unified Backend (`http://localhost:4000`):
   ```bash
   cd backend
   npm install
   npx prisma db push
   npm run start:dev
   ```
5. Start Website (`http://localhost:3000`):
   ```bash
   cd web
   npm install
   npm run dev
   ```
6. Open Android (`android/`) in Android Studio or build via Gradle, and iOS (`ios/`) in Xcode on macOS.
