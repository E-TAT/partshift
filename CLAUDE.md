# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Architecture Overview

PartShift is a multi-service platform designed to connect workers and businesses:

- **`backend/`**: NestJS-based unified API.
    - **Architecture**: Modular structure (`src/modules/*`) handling specific domains (Auth, Shifts, Attendance, Payments, Admin).
    - **Infrastructure**: Uses Prisma ORM with PostgreSQL.
    - **Real-time**: Leverages `Socket.IO` (`src/realtime/realtime.gateway.ts`) for live updates between platforms.
    - **Integrations**: `src/integrations/` contains service clients (e.g., `ai-client.service.ts`) for the Python AI service and adapter services for external payments/notifications.
- **`ai-service/`**: Python FastAPI service for intelligent features (candidate matching, spam detection, demand prediction).
- **`web/`**: Next.js (App Router) dashboard and console, serving as the interface for businesses and admins.
- **`android/`**: Native Kotlin/Jetpack Compose app (Worker/Manager interfaces).
- **`infra/`**: Docker Compose configuration for local development infrastructure (Postgres, Redis, MinIO).

## Development Commands

### Backend (`/backend`)
- **Start Development**: `npm run start:dev` (API runs on port 4000)
- **Database Management**:
  - `npx prisma db push` (Sync schema)
  - `npm run seed` (Seed initial data)
- **Testing**:
  - `npm run test` (Standard Jest)
  - `npm run test:e2e` (E2E tests using `./test/jest-e2e.json`)

### AI Service (`/ai-service`)
- **Start Development**: `uvicorn app.main:app --reload --port 8000`
- **Testing**: `pytest`

### Website (`/web`)
- **Start Development**: `npm run dev` (Site runs on port 3000)

## Important Notes for Development

- **Attendance Verification**: Uses a rotating HMAC-based mechanism (`backend/src/common/geo.util.ts`) to prevent proxy attendance. Changes here require care to avoid breaking live QR/OTP scans.
- **Payment & Ledger**: The `PaymentsController` manages complex settlement logic using a double-entry ledger system. All financial transactions should update both the `Payment` records and `LedgerEntry` accounts atomically within `Prisma` transactions.
- **Local Fallbacks**: The backend supports SQLite/in-memory modes for development if the infrastructure in `infra/` is not running.
- **Integrations**: When adding new features spanning the backend and AI service, always update the `AdaptersService` in the backend to maintain a centralized integration layer.
